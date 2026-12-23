const asyncHandler = require('express-async-handler');
const User       = require('../models/User');
const Counselor  = require('../models/Counselor');
const Center     = require('../models/Center');
const University = require('../models/University');
const { signToken } = require('../utils/token');
const { audit } = require('../utils/helpers');
const { removeCounselorProfile } = require('../utils/counselorRemoval');

function sanitize(u) {
  return {
    id: u._id, name: u.name, email: u.email, role: u.role,
    counselorId: u.counselorId, centerId: u.centerId,
    universityId: u.universityId,
    avatarColor: u.avatarColor,
    avatarSeed: u.avatarSeed,
  };
}

// POST /api/auth/login  — public
exports.login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email, isActive: true }).select('+password');
  if (!user || require('../utils/removedRoles').includes(user.role) || !(await user.comparePassword(password))) {
    const e = new Error('Invalid credentials'); e.status = 401; throw e;
  }
  // University logins are blocked while their university is inactive
  if (user.role === 'University' && user.universityId) {
    const uni = await University.findById(user.universityId).select('isActive').lean();
    if (uni && uni.isActive === false) {
      const e = new Error('This university is inactive. Contact admin.'); e.status = 401; throw e;
    }
  }
  res.json({ token: signToken(user), user: sanitize(user) });
});

// GET /api/auth/me
exports.me = asyncHandler(async (req, res) => {
  res.json({ user: sanitize(req.user) });
});

// POST /api/auth/users  — Admin or Counselor creates accounts
exports.createUser = asyncHandler(async (req, res) => {
  const { name, email, password, role, avatarColor, centerId, centerIds, universityId, phone } = req.body;

  // Counselor-type users can only create Center accounts.
  if (['Counselor', 'ViewerCounselor'].includes(req.user.role) && role !== 'Center') {
    const e = new Error('Counselors can only create Center accounts'); e.status = 403; throw e;
  }
  // the Accountant manages centres (any centre) but makes only centre logins
  if (req.user.role === 'Accountant' && role !== 'Center') {
    const e = new Error('The Accountant can only create Center logins'); e.status = 403; throw e;
  }

  const exists = await User.findOne({ email });
  if (exists) { const e = new Error('Email already in use'); e.status = 409; throw e; }

  let counselorId;
  let resolvedCenterId;
  let resolvedUniversityId;

  if (['Counselor', 'ViewerCounselor'].includes(role)) {
    const c = await Counselor.create({
      name,
      email,
      phone: phone || '',
      avatarColor: avatarColor || '#6366f1',
      centers: role === 'ViewerCounselor' ? (centerIds || []) : [],
    });
    counselorId = c._id;
  }

  if (role === 'Center') {
    if (!centerId) { const e = new Error('centerId required for Center role'); e.status = 400; throw e; }
    const center = await Center.findById(centerId);
    if (!center) { const e = new Error('Center not found'); e.status = 404; throw e; }
    if (['Counselor', 'ViewerCounselor'].includes(req.user.role)) {
      const counselor = await Counselor.findById(req.user.counselorId).select('centers').lean();
      const canCreateForCenter = (counselor?.centers || []).some(id => String(id) === String(center._id));
      if (!canCreateForCenter) {
        const e = new Error('You can create login only for your assigned centers'); e.status = 403; throw e;
      }
    }
    resolvedCenterId = center._id;
  }

  if (role === 'University') {
    if (!universityId) { const e = new Error('universityId required for University role'); e.status = 400; throw e; }
    const uni = await University.findById(universityId);
    if (!uni) { const e = new Error('University not found'); e.status = 404; throw e; }
    resolvedUniversityId = uni._id;
  }

  const user = await User.create({
    name, email, password, role,
    counselorId, centerId: resolvedCenterId,
    universityId: resolvedUniversityId,
    avatarColor: avatarColor || '#6366f1',
    createdPassword: password,
    createdBy: req.user._id,
  });

  res.status(201).json({ user: sanitize(user) });
});

// GET /api/auth/users  — Admin + Counselor
exports.listUsers = asyncHandler(async (req, res) => {
  // the Viewer Counselor chooses a centre's Admission Marker: names only (no email, password or centres)
  if (req.user.role === 'ViewerCounselor' && req.query.role === 'AdmissionMarker') {
    return res.json(await User.find({ role: 'AdmissionMarker', isActive: true }).select('name role isActive teamGroup').populate('teamGroup', 'name').sort('name'));
  }
  const filter = {};
  // Counselor-type users only see active Center users for their assigned centers; Admin sees all.
  if (['Counselor', 'ViewerCounselor'].includes(req.user.role)) {
    const counselor = await Counselor.findById(req.user.counselorId).select('centers').lean();
    filter.role = 'Center';
    filter.isActive = true;
    filter.centerId = { $in: counselor?.centers || [] };
  } else if (req.user.role === 'Accountant') {
    // the Centres page: centre logins (with their saved password), viewer counselors, admission markers — nothing else
    const role = req.query.role || 'Center';
    if (!['Center', 'ViewerCounselor', 'AdmissionMarker'].includes(role)) {
      const e = new Error('Forbidden'); e.status = 403; throw e;
    }
    filter.role = role;
  } else if (req.query.role) {
    filter.role = req.query.role;
  }

  const showPasswords = req.user.role !== 'Accountant' || filter.role === 'Center';
  // PhD-team logins are listed and managed in PhD Settings only
  const users = await User.find({ $and: [filter, { role: { $nin: [...require('../utils/removedRoles'), ...require('../utils/phdRoles').PHD_ROLES] } }] }).select(showPasswords ? '-password +createdPassword' : '-password')
    .populate({ path: 'counselorId', populate: { path: 'centers', select: 'name city' } })
    .populate('centerId universityId')
    .populate('teamGroup', 'name')
    .sort('-createdAt');
  res.json(users);
});

// PATCH /api/auth/users/:id/password  — Admin only
exports.resetPassword = asyncHandler(async (req, res) => {
  const { password } = req.body;
  if (!password || password.length < 6) { const e = new Error('Password min 6 chars'); e.status = 400; throw e; }
  const user = await User.findById(req.params.id);
  if (!user) { const e = new Error('User not found'); e.status = 404; throw e; }
  if (req.user.role === 'Accountant' && user.role !== 'Center') {
    const e = new Error('The Accountant can reset only Center logins'); e.status = 403; throw e;
  }
  if (['Counselor', 'ViewerCounselor'].includes(req.user.role)) {
    if (user.role !== 'Center') {
      const e = new Error('Counselors can reset only Center logins'); e.status = 403; throw e;
    }
    const counselor = await Counselor.findById(req.user.counselorId).select('centers').lean();
    const canReset = (counselor?.centers || []).some(id => String(id) === String(user.centerId));
    if (!canReset) {
      const e = new Error('You can reset login only for your assigned centers'); e.status = 403; throw e;
    }
  }
  user.password = password;
  user.createdPassword = password;
  await user.save();
  res.json({ ok: true });
});

// PATCH /api/auth/me/password  — Any logged-in user (change own password)
exports.changeOwnPassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!newPassword || newPassword.length < 6) {
    const e = new Error('New password must be at least 6 characters'); e.status = 400; throw e;
  }
  const user = await User.findById(req.user._id || req.user.id).select('+password');
  if (!user) { const e = new Error('User not found'); e.status = 404; throw e; }
  if (!(await user.comparePassword(currentPassword))) {
    const e = new Error('Current password is incorrect'); e.status = 401; throw e;
  }
  user.password = newPassword;
  if (user.role === 'Center') user.createdPassword = newPassword;
  await user.save();
  res.json({ ok: true, message: 'Password changed successfully' });
});

exports.updateAvatar = asyncHandler(async (req, res) => {
  const { avatarSeed } = req.body;
  if (req.user.role === 'Center') {
    const e = new Error('Center users cannot change avatars'); e.status = 403; throw e;
  }
  if (!avatarSeed || !/^[a-z0-9-]{2,40}$/i.test(avatarSeed)) {
    const e = new Error('Invalid avatar selected'); e.status = 400; throw e;
  }
  const user = await User.findById(req.user._id || req.user.id);
  if (!user) { const e = new Error('User not found'); e.status = 404; throw e; }
  user.avatarSeed = avatarSeed;
  await user.save();
  res.json({ user: sanitize(user) });
});

// PATCH /api/auth/users/:id/toggle  — Admin only — activate/deactivate
exports.toggleUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) { const e = new Error('User not found'); e.status = 404; throw e; }
  if (String(user._id) === String(req.user._id)) { const e = new Error('Cannot deactivate yourself'); e.status = 400; throw e; }
  user.isActive = !user.isActive;
  await user.save();
  // Keep the counselor profile in step with its login
  if (['Counselor', 'ViewerCounselor'].includes(user.role) && user.counselorId) {
    await Counselor.updateOne({ _id: user.counselorId }, { isActive: user.isActive });
  }
  res.json({ ok: true, isActive: user.isActive });
});

// DELETE /api/auth/users/:id  — Admin only
exports.deleteUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) { const e = new Error('User not found'); e.status = 404; throw e; }
  if (String(user._id) === String(req.user._id)) { const e = new Error('Cannot delete yourself'); e.status = 400; throw e; }
  if (['Counselor', 'ViewerCounselor'].includes(user.role) && user.counselorId) {
    // Counselor: delete profile + login; their main centres go to Admin
    const { centresToAdmin } = await removeCounselorProfile(user.counselorId);
    await audit('counselor_deleted', 'User', user._id, req.user, { counselorId: user.counselorId, centresToAdmin },
      `${user.name} (${user.role}) deleted${centresToAdmin ? `; ${centresToAdmin} centre(s) moved to Admin` : ''}`);
  }
  // an Admission Marker's centres are left without one until Admin assigns another
  if (user.role === 'AdmissionMarker') await Center.updateMany({ admissionMarker: user._id }, { $unset: { admissionMarker: 1 } });
  await User.findByIdAndDelete(req.params.id);
  res.status(204).end();
});
