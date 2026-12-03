// Inventory Monitoring / Dispatch Monitoring (the Monitoring login, and Admin; one page per team) —
//  - what is pending with them now, by stage, and how long each one has waited (late after a few days);
//  - what they did: per day and per person, from the activity log (actions by the team's logins);
//  - how long the steps take (from each document's history);
//  - how many requests were pending with each team at the end of each day;
//  - a reminder sent to the team (or one person), which reaches their bell.
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const StudentDoc = require('../models/StudentDocument');
const InventoryDocument = require('../models/InventoryDocument');
const AuditLog = require('../models/AuditLog');
const User = require('../models/User');
const { notify, audit } = require('../utils/helpers');
const { sectionOf } = require('../utils/docSection');
const { itemsToCheckAlone, pendingSummary } = require('./newInventory.controller');

const DAY = 86400000;
const IST = 5.5 * 3600000;
const TEAMS = ['Inventory', 'Dispatch'];
const fail = (status, message) => Object.assign(new Error(message), { status });
const dayKey = d => new Date(new Date(d).getTime() + IST).toISOString().slice(0, 10);   // the date in India
const dayStart = key => new Date(`${key}T00:00:00+05:30`);

// ── pending work ──
// each stage: the team that works it, and after how many days a document waiting there is late
const STAGES = [
  { key: 'ask',     team: 'Inventory', label: 'To request from the university', late: 2 },
  { key: 'waiting', team: 'Inventory', label: "Waiting for the university's courier", late: 15, followUp: true },
  { key: 'check',   team: 'Inventory', label: 'Correction check', late: 2 },
  { key: 'scan',    team: 'Inventory', label: 'Upload scan', late: 2 },
  { key: 'ready',   team: 'Dispatch',  label: 'Ready to dispatch', late: 2 },
  { key: 'confirm', team: 'Dispatch',  label: 'Couriered - the centre to confirm', late: 7, followUp: true },
];
const STAGE = Object.fromEntries(STAGES.map(s => [s.key, s]));
const AGES = [
  { key: 'd0',  label: '0-2 days',     max: 2 },
  { key: 'd3',  label: '3-7 days',     max: 7 },
  { key: 'd8',  label: '8-15 days',    max: 15 },
  { key: 'd16', label: 'Over 15 days', max: Infinity },
];
const ageOf = days => AGES.find(a => days <= a.max).key;
const PENDING_STATUSES = ['With_Inventory', 'Sent_To_University', 'University_Dispatched', 'Dispatch_Received', 'Payment_Verified', 'Dispatched'];

const lastAt = (d, status) => [...(d.statusHistory || [])].reverse().find(h => h.status === status)?.at;
const isUrgent = d => !!d.urgent || (d.statusHistory || []).some(h => h.status === 'Urgent_Requested');
const deskOf = d => (d.origin === 'Counselor' ? 'Marksheet request (counselor)' : d.origin === 'Inventory' ? 'Old inventory request' : 'Centre request');

async function pendingWork(now) {
  // the same documents as the Inventory Desk, the counselors' marksheet requests and Dispatch
  const docs = await StudentDoc.find({
    status: { $in: PENDING_STATUSES },
    $or: [
      { origin: { $nin: ['Inventory', 'Added'] } },
      { origin: 'Inventory', status: { $in: ['Sent_To_University', 'University_Dispatched'] } },
    ],
  }).select('name status origin section requestType urgent statusHistory.status statusHistory.at student center inventoryItem inventoryCheckPending correctionCheckedAt correctionOpen createdAt updatedAt')
    .populate('student', 'name enrollmentNumber').populate('center', 'name').lean();
  // answered from a New Inventory document not checked yet: it waits for that check (as on the Inventory Desk)
  const heldIds = docs.filter(d => d.status === 'Dispatch_Received' && d.inventoryItem && !d.correctionCheckedAt && !d.inventoryCheckPending).map(d => d.inventoryItem);
  const unchecked = new Set(heldIds.length
    ? (await InventoryDocument.find({ _id: { $in: heldIds }, correctionCheckedAt: null }).select('_id').lean()).map(i => String(i._id)) : []);
  const needsCheck = d => !d.correctionCheckedAt && (!d.inventoryItem || d.inventoryCheckPending || unchecked.has(String(d.inventoryItem)));
  const stageOf = d => {
    switch (d.status) {
      case 'With_Inventory': return 'ask';
      case 'Sent_To_University':
      case 'University_Dispatched': return 'waiting';
      case 'Dispatch_Received': return needsCheck(d) ? 'check' : 'scan';
      case 'Payment_Verified': return 'ready';
      case 'Dispatched': return 'confirm';
      default: return '';
    }
  };
  const row = (base, stageKey, since) => {
    const days = Math.max(0, Math.floor((now - new Date(since || now)) / DAY));
    return { ...base, stage: stageKey, team: STAGE[stageKey].team, since, days, late: days > STAGE[stageKey].late };
  };
  const items = docs.map(d => {
    const stageKey = stageOf(d);
    if (!stageKey) return null;
    return row({
      id: String(d._id), kind: 'doc', name: d.name, section: sectionOf(d.section, d.name),
      copy: d.origin === 'Counselor' ? '' : (d.requestType === 'Hard Copy' ? 'Hard copy' : 'Soft copy'),
      urgent: isUrgent(d), desk: deskOf(d), correction: !!d.correctionOpen,
      student: d.student ? { _id: d.student._id, name: d.student.name, enrollmentNumber: d.student.enrollmentNumber || '' } : null,
      centre: d.center?.name || '',
    }, stageKey, lastAt(d, d.status) || d.updatedAt || d.createdAt);
  }).filter(Boolean);
  // marksheets added straight to the New Inventory, waiting for the correction check
  (await itemsToCheckAlone(true)).forEach(i => items.push(row({
    id: String(i._id), kind: 'inv', name: i.name, section: i.section, copy: '', urgent: false, desk: 'New Inventory', correction: false,
    student: i.student ? { _id: i.student._id, name: i.student.name, enrollmentNumber: i.student.enrollmentNumber || '' } : null,
    centre: i.center?.name || '',
  }, 'check', i.receivedAt || i.createdAt)));
  // most needing attention first: urgent, late, then the longest waiting
  items.sort((a, b) => (Number(b.urgent) - Number(a.urgent)) || (Number(b.late) - Number(a.late)) || (b.days - a.days));

  const stages = STAGES.map(s => {
    const list = items.filter(i => i.stage === s.key);
    const ages = Object.fromEntries(AGES.map(a => [a.key, 0]));
    list.forEach(i => { ages[ageOf(i.days)] += 1; });
    return {
      ...s, count: list.length, urgent: list.filter(i => i.urgent).length, lateCount: list.filter(i => i.late).length,
      oldestDays: list.reduce((m, i) => Math.max(m, i.days), 0), ages,
    };
  });
  return { stages, items };
}

// ── work done (the activity log) ──
// each action of the teams' logins, in a few kinds (a bulk request from the Marksheet Record counts its documents)
const KINDS = {
  requested:  'Requested from university',
  received:   'Received from university',
  checked:    'Correction checked',
  correction: 'Sent for correction',
  scanned:    'Scan uploaded',
  added:      'Added to New Inventory',
  dispatched: 'Dispatched to centre',
  delivered:  'Centre receipt marked',
  other:      'Other updates',
};
const TEAM_KINDS = {
  Inventory: ['requested', 'received', 'checked', 'correction', 'scanned', 'added', 'other'],
  Dispatch:  ['dispatched', 'delivered', 'other'],
};
const ACTION_KIND = {
  doc_requested_from_university: 'requested', marksheet_record_requested: 'requested',
  dispatch_received: 'received',
  doc_correction_checked: 'checked', new_inventory_correction_checked: 'checked',
  doc_sent_for_correction: 'correction',
  scan_uploaded: 'scanned',
  new_inventory_added: 'added',
  doc_dispatched: 'dispatched',
  doc_delivered: 'delivered',
};
function kindOf(a) {
  if (a.action === 'doc_delivered' && a.details?.via === 'new_inventory') return null;   // counted by its New Inventory entry
  if (a.action === 'new_inventory_centre_state') return a.details?.state === 'sent' ? 'dispatched' : a.details?.state === 'received' ? 'delivered' : 'other';
  return ACTION_KIND[a.action] || 'other';
}
const countOf = a => (a.action === 'marksheet_record_requested' ? Math.max(1, Number(a.details?.count) || 1) : 1);
const zeroKinds = team => Object.fromEntries(TEAM_KINDS[team].map(k => [k, 0]));

async function workDone(keys, from, todayKey) {
  const people = await User.find({ role: { $in: TEAMS } }).select('name role isActive').sort({ name: 1 }).lean();
  const ids = people.map(p => p._id);
  const logs = ids.length ? await AuditLog.find({ performedBy: { $in: ids }, at: { $gte: from } }).select('action performedBy at details').lean() : [];
  const daily = keys.map(day => ({ day, Inventory: zeroKinds('Inventory'), Dispatch: zeroKinds('Dispatch') }));
  const dayIdx = new Map(keys.map((k, i) => [k, i]));
  const person = new Map(people.map(p => [String(p._id), {
    _id: p._id, name: p.name, team: p.role, isActive: p.isActive !== false,
    today: 0, total: 0, kinds: zeroKinds(p.role), days: new Set(), lastAt: null,
  }]));
  logs.forEach(a => {
    const p = person.get(String(a.performedBy));
    const kind = kindOf(a);
    if (!p || !kind) return;
    const k = TEAM_KINDS[p.team].includes(kind) ? kind : 'other';
    const n = countOf(a);
    const day = dayKey(a.at);
    const i = dayIdx.get(day);
    if (i !== undefined) daily[i][p.team][k] += n;
    p.kinds[k] += n; p.total += n; p.days.add(day);
    if (day === todayKey) p.today += n;
    if (!p.lastAt || a.at > p.lastAt) p.lastAt = a.at;
  });
  // when each person last did anything (even before the period)
  const quiet = [...person.values()].filter(p => !p.lastAt).map(p => p._id);
  if (quiet.length) {
    const last = await AuditLog.aggregate([
      { $match: { performedBy: { $in: quiet.map(id => new mongoose.Types.ObjectId(String(id))) } } },
      { $group: { _id: '$performedBy', at: { $max: '$at' } } },
    ]);
    last.forEach(l => { const p = person.get(String(l._id)); if (p) p.lastAt = l.at; });
  }
  const list = [...person.values()]
    .filter(p => p.isActive || p.total > 0)
    .map(({ days, ...p }) => ({ ...p, activeDays: days.size, perDay: days.size ? Math.round((p.total / days.size) * 10) / 10 : 0 }))
    .sort((a, b) => TEAMS.indexOf(a.team) - TEAMS.indexOf(b.team) || b.total - a.total || a.name.localeCompare(b.name));
  const sum = obj => Object.values(obj).reduce((s, n) => s + n, 0);
  const totals = Object.fromEntries(TEAMS.map(team => {
    const kinds = zeroKinds(team);
    daily.forEach(d => TEAM_KINDS[team].forEach(k => { kinds[k] += d[team][k]; }));
    const todayRow = daily.find(d => d.day === todayKey);
    return [team, { total: sum(kinds), today: todayRow ? sum(todayRow[team]) : 0, kinds }];
  }));
  return { daily, people: list, totals };
}

// ── how long the steps take ── (from each document's history: the step's end inside the period)
const STEPS = [
  { key: 'ask',      team: 'Inventory', label: 'Requested from the university', from: 'With_Inventory', to: 'Sent_To_University' },
  { key: 'check',    team: 'Inventory', label: 'Received to correction checked', from: 'Dispatch_Received', to: 'Correction_Checked' },
  { key: 'scan',     team: 'Inventory', label: 'Received to scan uploaded', from: 'Dispatch_Received', to: 'Scanned' },
  { key: 'dispatch', team: 'Dispatch',  label: 'Ready to dispatched', from: 'Payment_Verified', to: 'Dispatched' },
];
async function stepTimes(from) {
  const docs = await StudentDoc.find({ statusHistory: { $elemMatch: { status: { $in: STEPS.map(s => s.to) }, at: { $gte: from } } } })
    .select('statusHistory.status statusHistory.at').lean();
  const took = Object.fromEntries(STEPS.map(s => [s.key, []]));
  docs.forEach(d => {
    const h = (d.statusHistory || []).filter(e => e.at).sort((a, b) => new Date(a.at) - new Date(b.at));
    h.forEach((e, i) => {
      if (new Date(e.at) < from) return;
      STEPS.filter(s => s.to === e.status).forEach(s => {
        for (let j = i - 1; j >= 0; j -= 1) {
          if (h[j].status === s.to) break;   // the step was already done once after it began
          if (h[j].status === s.from) { took[s.key].push((new Date(e.at) - new Date(h[j].at)) / DAY); break; }
        }
      });
    });
  });
  const round = n => Math.round(n * 10) / 10;
  return STEPS.map(({ from: f, to, ...s }) => {
    const t = took[s.key].sort((a, b) => a - b);
    const mid = t.length ? (t.length % 2 ? t[(t.length - 1) / 2] : (t[t.length / 2 - 1] + t[t.length / 2]) / 2) : null;
    return { ...s, count: t.length, medianDays: mid === null ? null : round(mid), avgDays: t.length ? round(t.reduce((a, b) => a + b, 0) / t.length) : null, slowestDays: t.length ? round(t[t.length - 1]) : null };
  });
}

// ── pending at the end of each day ── (requests only: their status at that time, from their history)
const BACKLOG = { Inventory: ['With_Inventory', 'Dispatch_Received'], Dispatch: ['Payment_Verified'] };
const STATUS_SET = new Set(StudentDoc.schema.path('status').enumValues);
async function backlogTrend(keys, from, now) {
  const tracked = [...BACKLOG.Inventory, ...BACKLOG.Dispatch];
  const docs = await StudentDoc.find({
    origin: { $nin: ['Inventory', 'Added'] },
    $or: [{ status: { $in: tracked } }, { updatedAt: { $gte: from } }],
  }).select('statusHistory.status statusHistory.at createdAt').lean();
  const ends = keys.map((k, i) => (i === keys.length - 1 ? now : new Date(dayStart(k).getTime() + DAY - 1)));
  const out = keys.map(day => ({ day, Inventory: 0, Dispatch: 0 }));
  docs.forEach(d => {
    const h = (d.statusHistory || []).filter(e => e.at && STATUS_SET.has(e.status)).sort((a, b) => new Date(a.at) - new Date(b.at));
    let j = -1;
    ends.forEach((end, i) => {
      while (j + 1 < h.length && new Date(h[j + 1].at) <= end) j += 1;
      const status = j >= 0 ? h[j].status : (new Date(d.createdAt) <= end ? 'Requested' : '');
      if (BACKLOG.Inventory.includes(status)) out[i].Inventory += 1;
      else if (BACKLOG.Dispatch.includes(status)) out[i].Dispatch += 1;
    });
  });
  return out;
}

// GET /api/monitoring/overview?team=Inventory|Dispatch&days=7|30|90 — one team (its own page), or both without a team
exports.overview = asyncHandler(async (req, res) => {
  const days = [7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const team = TEAMS.includes(req.query.team) ? req.query.team : '';
  const pick = list => (team ? list.filter(x => x.team === team) : list);
  const now = new Date();
  const todayKey = dayKey(now);
  const keys = Array.from({ length: days }, (_, i) => dayKey(dayStart(todayKey).getTime() - (days - 1 - i) * DAY));   // oldest first
  const from = dayStart(keys[0]);
  const [pending, work, steps, trend, oldMarksheets, reminders] = await Promise.all([
    pendingWork(now),
    workDone(keys, from, todayKey),
    stepTimes(from),
    backlogTrend(keys, from, now),
    team === 'Dispatch' ? null : pendingSummary(),   // the Inventory Pending List: the Inventory team's
    AuditLog.find({ action: 'monitoring_reminder', ...(team ? { 'details.team': team } : {}) })
      .sort({ at: -1 }).limit(10).populate('performedBy', 'name').select('at details performedBy').lean(),
  ]);
  res.json({
    team, days, from, now, today: todayKey,
    stages: pick(pending.stages), items: pick(pending.items), ages: AGES,
    kinds: KINDS, teamKinds: TEAM_KINDS,
    daily: work.daily, people: pick(work.people), totals: work.totals,
    steps: pick(steps), trend, oldMarksheets,
    reminders: reminders.map(r => ({ at: r.at, by: r.performedBy?.name || '', team: r.details?.team, to: r.details?.toName || '', sent: r.details?.sent || 0, message: r.details?.message || '' })),
  });
});

// POST /api/monitoring/remind { team, userId?, message } — a reminder to the whole team, or one person in it
exports.remind = asyncHandler(async (req, res) => {
  const team = String(req.body.team || '');
  if (!TEAMS.includes(team)) throw fail(400, 'Choose the Inventory or the Dispatch team');
  const message = String(req.body.message || '').trim();
  if (!message) throw fail(400, 'Write the reminder');
  if (message.length > 500) throw fail(400, 'Keep the reminder within 500 characters');
  const filter = { role: team, isActive: true };
  if (req.body.userId) {
    if (!mongoose.isValidObjectId(req.body.userId)) throw fail(400, 'Not a person in this team');
    filter._id = req.body.userId;
  }
  const users = await User.find(filter).select('_id name').lean();
  if (!users.length) throw fail(400, req.body.userId ? 'Not an active person in this team' : `No active login in the ${team} team`);
  await notify(users.map(u => u._id), { message: `Reminder from ${req.user.name || 'Monitoring'}: ${message}`, type: 'general', role: team });
  const toName = req.body.userId ? users[0].name : `${team} team`;
  await audit('monitoring_reminder', 'User', req.user._id, req.user, { team, userId: req.body.userId || null, toName, sent: users.length, message },
    `Reminder to ${toName}: ${message.slice(0, 120)}`);
  res.json({ sent: users.length, to: toName });
});
