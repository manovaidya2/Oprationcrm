// Team groups (Admin → Settings): a named team of counselors, one Viewer Counselor and one Admission Marker.
// When one of them adds a centre, the others are assigned to it automatically (utils/teamGroups.js).
const asyncHandler = require('express-async-handler');
const mongoose     = require('mongoose');
const TeamGroup    = require('../models/TeamGroup');
const User         = require('../models/User');
const { audit }    = require('../utils/helpers');
const { GROUP_ROLES, ONE_PER_GROUP } = require('../utils/teamGroups');

const cleanName = v => String(v || '').replace(/\s+/g, ' ').trim();

async function groupsWithMembers(filter = {}) {
  const groups = await TeamGroup.find(filter).sort('name').lean();
  const members = await User.find({ teamGroup: { $in: groups.map(g => g._id) } })
    .select('name role isActive teamGroup counselorId').sort('name').lean();
  const order = r => GROUP_ROLES.indexOf(r);
  return groups.map(g => ({
    _id: g._id, name: g.name, createdAt: g.createdAt,
    members: members.filter(m => String(m.teamGroup) === String(g._id))
      .sort((a, b) => order(a.role) - order(b.role) || a.name.localeCompare(b.name))
      .map(({ _id, name, role, isActive, counselorId }) => ({ _id, name, role, isActive, counselorId: counselorId || null })),
  }));
}

async function loadGroup(id) {
  const group = mongoose.isValidObjectId(id) ? await TeamGroup.findById(id) : null;
  if (!group) { const e = new Error('Team group not found'); e.status = 404; throw e; }
  return group;
}

async function assertFreeName(name, exceptId) {
  if (!name) { const e = new Error('Group name required'); e.status = 400; throw e; }
  if (name.length > 60) { const e = new Error('Group name is too long (60 letters max)'); e.status = 400; throw e; }
  const clash = await TeamGroup.findOne({ nameKey: name.toLowerCase(), ...(exceptId ? { _id: { $ne: exceptId } } : {}) }).select('name').lean();
  if (clash) { const e = new Error(`A group named "${clash.name}" already exists`); e.status = 409; throw e; }
}

// GET /api/team-groups
exports.list = asyncHandler(async (_req, res) => {
  res.json(await groupsWithMembers());
});

// POST /api/team-groups  { name }
exports.create = asyncHandler(async (req, res) => {
  const name = cleanName(req.body.name);
  await assertFreeName(name);
  const group = await TeamGroup.create({ name, nameKey: name.toLowerCase(), createdBy: req.user._id });
  await audit('team_group_created', 'TeamGroup', group._id, req.user, { name }, `Team group ${name} created`);
  res.status(201).json((await groupsWithMembers({ _id: group._id }))[0]);
});

// PATCH /api/team-groups/:id  { name }
exports.rename = asyncHandler(async (req, res) => {
  const group = await loadGroup(req.params.id);
  const name = cleanName(req.body.name);
  if (name === group.name) { const e = new Error('Nothing changed'); e.status = 400; throw e; }
  await assertFreeName(name, group._id);
  const was = group.name;
  group.name = name; group.nameKey = name.toLowerCase();
  await group.save();
  await audit('team_group_renamed', 'TeamGroup', group._id, req.user, { from: was, to: name }, `Team group ${was} renamed to ${name}`);
  res.json((await groupsWithMembers({ _id: group._id }))[0]);
});

// DELETE /api/team-groups/:id — its members simply leave it; centres already assigned stay as they are
exports.remove = asyncHandler(async (req, res) => {
  const group = await loadGroup(req.params.id);
  const { modifiedCount } = await User.updateMany({ teamGroup: group._id }, { $unset: { teamGroup: 1 } });
  await TeamGroup.deleteOne({ _id: group._id });
  await audit('team_group_deleted', 'TeamGroup', group._id, req.user, { name: group.name, members: modifiedCount }, `Team group ${group.name} deleted`);
  res.json({ ok: true, membersLeft: modifiedCount });
});

// PUT /api/auth/users/:id/team-group  { groupId } — put a login in a group ('' / null takes them out)
exports.setUserGroup = asyncHandler(async (req, res) => {
  const user = mongoose.isValidObjectId(req.params.id) ? await User.findById(req.params.id).select('name role teamGroup').lean() : null;
  if (!user) { const e = new Error('User not found'); e.status = 404; throw e; }
  if (!GROUP_ROLES.includes(user.role)) {
    const e = new Error('Only Counselor, Viewer Counselor and Admission Marker logins can be in a team group'); e.status = 400; throw e;
  }
  const groupId = String(req.body.groupId || '');
  const group = groupId ? await loadGroup(groupId) : null;
  if (String(user.teamGroup || '') === String(group?._id || '')) { const e = new Error('Nothing changed'); e.status = 400; throw e; }

  // one Viewer Counselor and one Admission Marker per group
  if (group && ONE_PER_GROUP[user.role]) {
    const other = await User.findOne({ teamGroup: group._id, role: user.role, _id: { $ne: user._id } }).select('name').lean();
    if (other) {
      const e = new Error(`${group.name} already has ${ONE_PER_GROUP[user.role]} (${other.name}). Take them out of the group first.`); e.status = 409; throw e;
    }
  }

  const before = user.teamGroup ? await TeamGroup.findById(user.teamGroup).select('name').lean() : null;
  await User.updateOne({ _id: user._id }, group ? { $set: { teamGroup: group._id } } : { $unset: { teamGroup: 1 } });
  await audit('team_group_member', 'User', user._id, req.user, { from: before?.name || null, to: group?.name || null },
    group ? `${user.name} added to team group ${group.name}${before ? ` (was ${before.name})` : ''}` : `${user.name} taken out of team group ${before?.name || ''}`);
  res.json({ ok: true, userId: user._id, teamGroup: group ? { _id: group._id, name: group.name } : null });
});
