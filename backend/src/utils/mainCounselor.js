// The one main counselor, chosen by Admin in Settings. They work on every centre (Counselor.centers holds them all,
// so every "counselor of the centre" check lets them in) and every centre's students are filed under them
// (Center.assignedCounselor). Other counselors are added to the centres they work on.
const Center     = require('../models/Center');
const Counselor  = require('../models/Counselor');
const Student    = require('../models/Student');
const StudentDoc = require('../models/StudentDocument');
const User       = require('../models/User');
const { notify, audit } = require('./helpers');

// the main counselor's login (with counselorId), or null when Admin has not chosen one
async function currentMain() {
  return User.findOne({ role: 'Counselor', isMainCounselor: true, isActive: true, counselorId: { $ne: null } })
    .select('name counselorId').lean();
}

// a new centre: the main counselor works on it and its students are filed under them
async function giveCentreToMain(centerId) {
  const main = await currentMain();
  if (!main) return null;
  await Counselor.updateOne({ _id: main.counselorId }, { $addToSet: { centers: centerId } });
  await Center.updateOne({ _id: centerId }, { assignedCounselor: main.counselorId, heldByAdmin: false });
  return main;
}

function fail(message, status = 400) { const e = new Error(message); e.status = status; return e; }

// Admin makes a counselor login the main counselor:
//  - they get every centre, and every centre's students and documents are filed under them
//  - the previous main counselor gets back the centres they had before (other counselors keep theirs)
async function makeMainCounselor(userId, actor) {
  const user = await User.findById(userId).select('name role isActive counselorId isMainCounselor').lean();
  if (!user) throw fail('User not found', 404);
  if (user.role !== 'Counselor' || !user.counselorId) throw fail('Only a Counselor login can be the main counselor');
  if (user.isActive === false) throw fail(`${user.name}'s login is switched off`);
  if (user.isMainCounselor) throw fail(`${user.name} is already the main counselor`);
  const profile = await Counselor.findById(user.counselorId).select('centers centresBeforeMain').lean();
  if (!profile) throw fail('Counselor profile not found', 404);

  const previous = await User.findOne({ role: 'Counselor', isMainCounselor: true }).select('name counselorId').lean();
  const allCentres = await Center.find({}).distinct('_id');

  // the new main counselor: every centre (remember their own ones for later)
  await Counselor.updateOne({ _id: profile._id }, {
    $set: { centers: allCentres, ...(profile.centresBeforeMain ? {} : { centresBeforeMain: profile.centers || [] }) },
  });
  await Center.updateMany({}, { $set: { assignedCounselor: profile._id, heldByAdmin: false } }, { timestamps: false });
  const students = await Student.updateMany({ center: { $ne: null }, counselor: { $ne: profile._id } }, { $set: { counselor: profile._id } }, { timestamps: false });
  const docs = await StudentDoc.updateMany({ center: { $ne: null }, counselor: { $ne: profile._id } }, { $set: { counselor: profile._id } }, { timestamps: false });

  // the previous one: back to the centres they had before
  let previousKept = null;
  if (previous && previous.counselorId) {
    const prevProfile = await Counselor.findById(previous.counselorId).select('centresBeforeMain').lean();
    if (prevProfile?.centresBeforeMain) {
      const existing = await Center.find({ _id: { $in: prevProfile.centresBeforeMain } }).distinct('_id');
      await Counselor.updateOne({ _id: prevProfile._id }, { $set: { centers: existing }, $unset: { centresBeforeMain: 1 } });
      previousKept = existing.length;
    }
  }
  await User.updateMany({ isMainCounselor: true }, { $set: { isMainCounselor: false } });
  await User.updateOne({ _id: user._id }, { $set: { isMainCounselor: true } });

  await notify(user._id, { message: `${actor?.name || 'Admin'} made you the main counselor — you now work on every centre (${allCentres.length}) and all their students.`, type: 'general', role: 'Counselor' });
  if (previous && String(previous._id) !== String(user._id)) {
    await notify(previous._id, {
      message: `${user.name} is now the main counselor.${previousKept != null ? ` You keep your own ${previousKept} centre(s).` : ''}`,
      type: 'general', role: 'Counselor',
    });
  }
  await audit('main_counselor_set', 'User', user._id, actor, {
    from: previous?.name || null, centres: allCentres.length, students: students.modifiedCount, documents: docs.modifiedCount,
  }, `${user.name} made the main counselor${previous ? ` (was ${previous.name})` : ''}`);
  return { name: user.name, centres: allCentres.length, studentsMoved: students.modifiedCount, documentsMoved: docs.modifiedCount, previous: previous?.name || null, previousKept };
}

module.exports = { currentMain, giveCentreToMain, makeMainCounselor };
