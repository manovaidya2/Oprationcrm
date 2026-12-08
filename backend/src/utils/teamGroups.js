// Admission Marker centre scope, and team groups (Admin → Settings).
const Center    = require('../models/Center');
const Counselor = require('../models/Counselor');
const User      = require('../models/User');
const TeamGroup = require('../models/TeamGroup');
const { notify, audit } = require('./helpers');

// Roles that can be in a team group. A group has any number of counselors, but at most one Viewer Counselor and
// one Admission Marker — so a new centre always knows who its viewer and its marker are.
const GROUP_ROLES = ['Counselor', 'ViewerCounselor', 'AdmissionMarker'];
const ONE_PER_GROUP = { ViewerCounselor: 'a Viewer Counselor', AdmissionMarker: 'an Admission Marker' };

// ── Admission Marker: works only on the centres assigned to them ──
async function markerCentreIds(userId) {
  return Center.find({ admissionMarker: userId }).distinct('_id');
}

async function markerHasCentre(userId, centerId) {
  if (!userId || !centerId) return false;
  return Boolean(await Center.exists({ _id: centerId?._id || centerId, admissionMarker: userId }));
}

function notYourCentre() {
  const e = new Error('This centre is not assigned to you. Ask Admin to assign it.'); e.status = 403; return e;
}

// ── New centre: the creator's team group gets it ──
// The group is the creator's own; for a creator without one (e.g. Admin) it is the group of the counselor named for the
// centre. The main counselor (Settings) is on every centre already.
//  - the group's counselors work on it (the creator is already on it)
//  - Viewer Counselor and Admission Marker: the group's (the creator keeps their own place)
// Returns what was assigned, or null when there is no group.
// keepMarker: whoever added the centre chose its Admission Marker, so the group's marker does not replace it
async function assignTeamToNewCentre(center, creator, ownCounselorId, { keepMarker = false } = {}) {
  let groupId = creator?.teamGroup || null;
  if (!groupId && ownCounselorId) {
    groupId = (await User.findOne({ counselorId: ownCounselorId, role: 'Counselor', isActive: true }).select('teamGroup').lean())?.teamGroup || null;
  }
  if (!groupId) return null;
  const group = await TeamGroup.findById(groupId).select('name').lean();
  if (!group) return null;

  const members = await User.find({ teamGroup: group._id, isActive: true, role: { $in: GROUP_ROLES } })
    .select('name role counselorId').lean();
  // the creator keeps their own place: a Viewer Counselor / Admission Marker who adds a centre is its viewer / marker,
  // even when the group came from the counselor they named
  const creatorRole = creator?.role;
  const done = { group: group.name, counselors: [], counselorIds: [], viewer: null, marker: null };
  const told = [];   // [userId, what they became]
  const where = `"${center.name}"${center.city ? ` (${center.city})` : ''}`;

  for (const c of members.filter(m => m.role === 'Counselor' && m.counselorId)) {
    const r = await Counselor.updateOne({ _id: c.counselorId, centers: { $ne: center._id } }, { $addToSet: { centers: center._id } });
    if (!r.modifiedCount) continue;   // already on it (the creator, the named counselor, the main counselor)
    done.counselors.push(c.name); done.counselorIds.push(c.counselorId);
    told.push([c._id, 'counselor']);
  }

  const viewer = members.find(m => m.role === 'ViewerCounselor' && m.counselorId);
  if (viewer && creatorRole !== 'ViewerCounselor') {
    await Counselor.updateOne({ _id: viewer.counselorId }, { $addToSet: { centers: center._id } });
    done.viewer = viewer.name;
    told.push([viewer._id, 'Viewer Counselor']);
  }

  const marker = members.find(m => m.role === 'AdmissionMarker');
  if (marker && creatorRole !== 'AdmissionMarker' && !keepMarker) {
    await Center.updateOne({ _id: center._id }, { admissionMarker: marker._id });
    done.marker = marker.name;
    told.push([marker._id, 'Admission Marker']);
  }

  for (const [userId, what] of told) {
    await notify(userId, { message: `New centre ${where} added by ${creator?.name || 'Admin'} — you are its ${what} (team group ${group.name}).`, type: 'general' });
  }
  if (done.counselors.length || done.viewer || done.marker) {
    await audit('center_team_assigned', 'Center', center._id, creator, { group: group.name, counselors: done.counselors, viewer: done.viewer, marker: done.marker },
      `Team group ${group.name} assigned to ${center.name}`);
  }
  return done;
}

module.exports = { GROUP_ROLES, ONE_PER_GROUP, markerCentreIds, markerHasCentre, notYourCentre, assignTeamToNewCentre };
