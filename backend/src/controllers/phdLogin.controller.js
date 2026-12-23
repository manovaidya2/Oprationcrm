// Logins of the PhD team (Admin → PhD Settings): made, listed and managed here only — the regular Settings page neither
// lists nor creates them.
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const User = require('../models/User');
const { audit } = require('../utils/helpers');
const { PHD_ROLES, PHD_ROLE_LABELS } = require('../utils/phdRoles');

const fail = (status, message) => Object.assign(new Error(message), { status });
const str = (v, max = 120) => String(v ?? '').trim().slice(0, max);
const shape = u => ({ _id: u._id, name: u.name, email: u.email, role: u.role, isActive: u.isActive, createdAt: u.createdAt });

async function loadPhdLogin(id) {
  const user = mongoose.isValidObjectId(id) ? await User.findOne({ _id: id, role: { $in: PHD_ROLES } }) : null;
  if (!user) throw fail(404, 'PhD login not found');
  return user;
}
function checkPassword(password) {
  if (typeof password !== 'string' || password.length < 6) throw fail(400, 'Password must be at least 6 characters');
  return password;
}

// GET /api/phd/logins
exports.list = asyncHandler(async (_req, res) => {
  const users = await User.find({ role: { $in: PHD_ROLES } }).select('name email role isActive createdAt').sort('-createdAt').lean();
  res.json(users.map(shape));
});

// POST /api/phd/logins { name, email, password, role }
exports.create = asyncHandler(async (req, res) => {
  const name = str(req.body?.name);
  const email = str(req.body?.email, 160).toLowerCase();
  const role = req.body?.role || 'PhdCoordinator';
  if (!name) throw fail(400, 'Name required');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail(400, 'Enter a valid email');
  if (!PHD_ROLES.includes(role)) throw fail(400, 'Choose a PhD role');
  const password = checkPassword(req.body?.password);
  if (await User.exists({ email })) throw fail(409, 'Email already in use');
  const user = await User.create({ name, email, password, role, createdPassword: password, createdBy: req.user._id });
  await audit('phd_login_created', 'User', user._id, req.user, { role }, `${PHD_ROLE_LABELS[role] || role} login made for ${name}`);
  res.status(201).json(shape(user));
});

// PATCH /api/phd/logins/:id/password { password }
exports.resetPassword = asyncHandler(async (req, res) => {
  const user = await loadPhdLogin(req.params.id);
  user.password = checkPassword(req.body?.password);
  user.createdPassword = user.password;
  await user.save();
  await audit('phd_login_password_reset', 'User', user._id, req.user, {}, `Password reset for ${user.name} (${PHD_ROLE_LABELS[user.role] || user.role})`);
  res.json({ ok: true });
});

// PATCH /api/phd/logins/:id/toggle — switch the login on / off
exports.toggle = asyncHandler(async (req, res) => {
  const user = await loadPhdLogin(req.params.id);
  user.isActive = !user.isActive;
  await user.save();
  await audit('phd_login_toggled', 'User', user._id, req.user, { isActive: user.isActive }, `${user.name} (${PHD_ROLE_LABELS[user.role] || user.role}) switched ${user.isActive ? 'on' : 'off'}`);
  res.json(shape(user));
});

// DELETE /api/phd/logins/:id
exports.remove = asyncHandler(async (req, res) => {
  const user = await loadPhdLogin(req.params.id);
  await User.deleteOne({ _id: user._id });
  await audit('phd_login_deleted', 'User', user._id, req.user, { name: user.name, email: user.email }, `${user.name} (${PHD_ROLE_LABELS[user.role] || user.role}) login deleted`);
  res.status(204).end();
});
