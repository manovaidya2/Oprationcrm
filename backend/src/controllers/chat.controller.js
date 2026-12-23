const asyncHandler = require('express-async-handler');
const Conversation = require('../models/Conversation');
const ChatMessage = require('../models/ChatMessage');
const User = require('../models/User');
const Center = require('../models/Center');
const Counselor = require('../models/Counselor');
const Student = require('../models/Student');
const mongoose = require('mongoose');
const StudentBill = require('../models/StudentBill');
const CentreBill = require('../models/CentreBill');
const { notify, audit, notifyCounselors, centreCounselorUserIds, adminUserIds } = require('../utils/helpers');
const { saveChatFile } = require('../utils/chatFiles');
const { studentScope, myCentres } = require('./marksheetRequest.controller');

// Team chat shows names only — never e-mail addresses (they are not sent to the browser at all)

// Roles that cannot be added to a team chat (centres use help tickets). University logins have no
// chat at all: every /chat route refuses them.
const NO_TEAM_CHAT_ROLES = ['Center', 'University', ...require('../utils/removedRoles'), ...require('../utils/phdRoles').PHD_ROLES];
exports.blockUniversity = (req, _res, next) => {
  if (req.user?.role === 'University') { const e = new Error('Team chat is not available for university logins'); e.status = 403; return next(e); }
  next();
};

// Centres this counselor works on — a centre's help tickets are shared by all of its counselors
async function counselorCentreIds(req) {
  if (req.user.role !== 'Counselor' || !req.user.counselorId) return [];
  const me = await Counselor.findById(req.user.counselorId).select('centers').lean();
  return (me?.centers || []).map(String);
}

function userId(req) {
  return String(req.user._id || req.user.id);
}

function isParticipant(conversation, id) {
  return (conversation.participants || []).some(p => String(p._id || p) === String(id));
}

async function canAccessConversation(req, conversation) {
  if (req.user.role === 'Admin') return true;
  if (isParticipant(conversation, userId(req))) return true;
  if (conversation.kind === 'ticket') {
    if (req.user.role === 'Center' && String(conversation.ticket?.center) === String(req.user.centerId)) return true;
    if (req.user.role === 'Counselor') {
      if (String(conversation.ticket?.assignedTo?._id || conversation.ticket?.assignedTo) === userId(req)) return true;
      const centres = await counselorCentreIds(req);
      if (centres.includes(String(conversation.ticket?.center?._id || conversation.ticket?.center))) return true;
    }
  }
  return false;
}

async function populateConversation(query) {
  return query
    .populate('participants', 'name role avatarColor avatarSeed centerId counselorId universityId')
    .populate('createdBy', 'name role')
    .populate('ticket.center', 'name organisationName city')
    .populate('ticket.student', 'name phone courseName enrollmentNumber applicationStatus')
    .populate('ticket.assignedTo', 'name role avatarSeed')
    .populate('ticket.resolvedBy', 'name role avatarSeed')
    .populate('ticket.closedBy', 'name role avatarSeed');
}

// what a message is, in one line (the chat list and notifications)
function previewOf(message) {
  if (message.body) return message.body;
  if (message.bill) return `Bill ${message.bill.billNo}${message.bill.title ? ` — ${message.bill.title}` : ''}`;
  const a = message.attachments || [];
  if (!a.length) return '';
  const what = a[0].kind === 'image' ? 'Photo' : a[0].kind === 'audio' ? 'Audio' : `PDF: ${a[0].name}`;
  return a.length > 1 ? `${what} +${a.length - 1} more` : what;
}

async function notifyConversation(conversation, sender, message) {
  const text = previewOf(message);
  const ids = (conversation.participants || [])
    .map(p => String(p._id || p))
    .filter(id => id && id !== String(sender._id || sender.id));
  const label = conversation.kind === 'ticket'
    ? `Ticket: ${conversation.ticket?.subject || conversation.title}`
    : conversation.title || 'Team chat';
  if (ids.length) {
    await notify(ids, {
      message: `${sender.name || sender.role}: ${text.slice(0, 90)}${text.length > 90 ? '...' : ''}`,
      type: conversation.kind === 'ticket' ? 'ticket_message' : 'chat_message',
      role: '',
    });
  }
  if (conversation.kind === 'ticket' && sender.role === 'Center') {
    // The assigned counselor plus every other counselor on the centre who is not already in the chat
    const centreCounselors = (await centreCounselorUserIds({ centerId: conversation.ticket?.center })).map(String);
    let targets = [...new Set([
      String(conversation.ticket?.assignedTo || ''),
      ...centreCounselors.filter(id => !ids.includes(id)),
    ])].filter(Boolean);
    // No counselor on the centre (it is with Admin): the admins hear about the reply
    if (!targets.length && !centreCounselors.length) targets = (await adminUserIds()).map(String).filter(id => !ids.includes(id));
    if (targets.length) {
      await notify(targets, {
        message: `New help reply in ${label}`,
        type: 'ticket_message',
        role: 'Counselor',
      });
    }
  }
}

exports.users = asyncHandler(async (req, res) => {
  if (req.user.role === 'Center') {
    return res.json([]);
  }
  const users = await User.find({
    isActive: true,
    role: { $nin: NO_TEAM_CHAT_ROLES },
    _id: { $ne: req.user._id },
  })
    .select('name role avatarColor avatarSeed counselorId universityId')
    .populate('counselorId universityId', 'name')
    .sort('role name')
    .lean();
  res.json(users);
});

exports.list = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.kind) filter.kind = req.query.kind;

  if (req.user.role === 'Admin') {
    // Admin can review all internal conversations and help tickets.
  } else if (req.user.role === 'Center') {
    filter.kind = 'ticket';
    filter['ticket.center'] = req.user.centerId;
  } else if (req.user.role === 'Counselor') {
    // Own conversations + help tickets of every centre this counselor works on
    const centres = await counselorCentreIds(req);
    filter.$or = [{ participants: req.user._id }, { kind: 'ticket', 'ticket.center': { $in: centres } }];
  } else {
    filter.participants = req.user._id;
  }

  const conversations = await populateConversation(
    Conversation.find(filter).sort('-lastMessageAt -updatedAt')
  );
  const unreadRows = await ChatMessage.aggregate([
    { $match: {
      conversation: { $in: conversations.map(c => c._id) },
      sender: { $ne: req.user._id },
      readBy: { $ne: req.user._id },
    } },
    { $group: { _id: '$conversation', count: { $sum: 1 } } },
  ]);
  const unreadMap = new Map(unreadRows.map(row => [String(row._id), row.count]));
  res.json(conversations.map(c => ({
    ...c.toObject(),
    unreadCount: unreadMap.get(String(c._id)) || 0,
  })));
});

exports.createInternal = asyncHandler(async (req, res) => {
  if (req.user.role === 'Center') {
    const e = new Error('Centers can use Help tickets, not internal team chat'); e.status = 403; throw e;
  }
  const ids = Array.from(new Set([...(req.body.participantIds || []), String(req.user._id)]));
  if (ids.length < 2) {
    const e = new Error('Select at least one team member'); e.status = 400; throw e;
  }
  const users = await User.find({ _id: { $in: ids }, isActive: true, role: { $nin: NO_TEAM_CHAT_ROLES } }).select('_id name role');
  if (users.length !== ids.length) {
    const e = new Error('Invalid team member selected'); e.status = 400; throw e;
  }
  const isGroup = ids.length > 2;
  const title = (req.body.title || '').trim();
  if (isGroup && !title) {
    const e = new Error('Group name required'); e.status = 400; throw e;
  }
  let conversation = await Conversation.create({
    kind: 'internal',
    title: isGroup ? title : '',
    participants: users.map(u => u._id),
    createdBy: req.user._id,
  });
  conversation = await populateConversation(Conversation.findById(conversation._id));
  await audit('chat_created', 'Conversation', conversation._id, req.user, { kind: 'internal' }, `Internal chat created`);
  res.status(201).json(conversation);
});

exports.removeInternal = asyncHandler(async (req, res) => {
  const conversation = await Conversation.findById(req.params.id);
  if (!conversation) { const e = new Error('Conversation not found'); e.status = 404; throw e; }
  if (conversation.kind !== 'internal') {
    const e = new Error('Help tickets cannot be deleted from team chat'); e.status = 400; throw e;
  }
  const isCreator = String(conversation.createdBy) === userId(req);
  if (req.user.role !== 'Admin' && !isCreator) {
    const e = new Error('Only the group creator or Admin can delete this chat'); e.status = 403; throw e;
  }

  await ChatMessage.deleteMany({ conversation: conversation._id });
  await Conversation.deleteOne({ _id: conversation._id });
  await audit('chat_deleted', 'Conversation', conversation._id, req.user, { kind: 'internal' }, 'Internal chat deleted');
  res.status(204).end();
});

exports.createTicket = asyncHandler(async (req, res) => {
  if (req.user.role !== 'Center') {
    const e = new Error('Only centers can raise help tickets'); e.status = 403; throw e;
  }
  const subject = (req.body.subject || '').trim();
  const body = (req.body.message || '').trim();
  if (!subject || !body) {
    const e = new Error('Subject and message are required'); e.status = 400; throw e;
  }

  const center = await Center.findById(req.user.centerId).select('name assignedCounselor heldByAdmin').lean();
  if (!center) { const e = new Error('Center not found'); e.status = 404; throw e; }

  let student = null;
  if (req.body.studentId) {
    student = await Student.findOne({ _id: req.body.studentId, center: center._id })
      .select('name enrollmentNumber courseName')
      .lean();
    if (!student) {
      const e = new Error('Selected student was not found for this center'); e.status = 400; throw e;
    }
  }

  // A centre held by Admin (its counselor was deleted) raises tickets to Admin, who sees every ticket
  let counselorId = center.assignedCounselor;
  if (!counselorId && !center.heldByAdmin) {
    const counselor = await Counselor.findOne({ centers: center._id, isActive: true }).select('_id').lean();
    counselorId = counselor?._id;
  }
  let counselorUser = null;
  if (counselorId) {
    counselorUser = await User.findOne({ role: 'Counselor', counselorId, isActive: true }).select('_id name role').lean();
    if (!counselorUser) {
      const e = new Error('Assigned counselor login not found'); e.status = 400; throw e;
    }
  } else if (!center.heldByAdmin) {
    const e = new Error('No counselor assigned to this center'); e.status = 400; throw e;
  }

  let conversation = await Conversation.create({
    kind: 'ticket',
    title: subject,
    participants: [req.user._id, counselorUser?._id].filter(Boolean),
    createdBy: req.user._id,
    ticket: {
      subject,
      priority: req.body.priority || 'Normal',
      status: 'Open',
      center: center._id,
      student: student?._id,
      assignedTo: counselorUser?._id,
    },
    lastMessagePreview: body.slice(0, 120),
    lastMessageAt: new Date(),
  });

  await ChatMessage.create({
    conversation: conversation._id,
    sender: req.user._id,
    body,
    readBy: [req.user._id],
  });

  await notifyCounselors({ counselorId, centerId: center._id }, {
    message: `New help ticket from ${center.name}${student ? ` for ${student.name}` : ''}: ${subject}`,
    type: 'help_ticket',
  });
  await audit('ticket_created', 'Conversation', conversation._id, req.user, { subject, studentId: student?._id }, `Help ticket created`);
  conversation = await populateConversation(Conversation.findById(conversation._id));
  res.status(201).json(conversation);
});

exports.messages = asyncHandler(async (req, res) => {
  const conversation = await Conversation.findById(req.params.id);
  if (!conversation) { const e = new Error('Conversation not found'); e.status = 404; throw e; }
  if (!(await canAccessConversation(req, conversation))) {
    const e = new Error('Forbidden'); e.status = 403; throw e;
  }
  const messages = await ChatMessage.find({ conversation: conversation._id })
    .populate('sender', 'name role avatarColor avatarSeed')
    .sort('createdAt')
    .lean();
  await ChatMessage.updateMany(
    { conversation: conversation._id, readBy: { $ne: req.user._id } },
    { $addToSet: { readBy: req.user._id } }
  );
  res.json(messages);
});

// ── Bills shared in the chat ──
// which bills this login may share: Admin / Accountant all; a counselor their students' and their centres'; a Viewer
// Counselor their centres'. Others share none (they can still open a bill shared in their chat).
async function billFilters(user) {
  if (['Admin', 'Accountant'].includes(user.role)) return { student: {}, centre: {} };
  if (user.role === 'Counselor') {
    const ids = await Student.distinct('_id', await studentScope(user));
    return { student: { student: { $in: ids } }, centre: { center: { $in: await myCentres(user) } } };
  }
  if (user.role === 'ViewerCounselor') {
    const centres = await myCentres(user);
    return { student: { center: { $in: centres } }, centre: { center: { $in: centres } } };
  }
  return null;
}
const escRe = v => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const studentBillCard = b => ({
  kind: 'student', ref: b._id, billNo: b.billNo, title: b.studentInfo?.name || 'Student', grandDue: b.grandDue, createdAt: b.createdAt,
  sub: [b.studentInfo?.enrollmentNumber, [b.studentInfo?.courseName, b.studentInfo?.courseYear].filter(Boolean).join(' '), b.centerInfo?.name].filter(Boolean).join(' · '),
});
const centreBillCard = b => ({
  kind: 'centre', ref: b._id, billNo: b.billNo, title: b.centerInfo?.name || 'Centre', grandDue: b.grandDue, createdAt: b.createdAt,
  sub: `Centre bill · ${b.studentCount} student${b.studentCount === 1 ? '' : 's'}`,
});

// GET /chat/bills?search= — the bills this login can attach in a chat (newest first)
exports.bills = asyncHandler(async (req, res) => {
  const f = await billFilters(req.user);
  if (!f) return res.json([]);
  const q = String(req.query.search || '').trim().slice(0, 60);
  const re = q ? new RegExp(escRe(q), 'i') : null;
  const [sb, cb] = await Promise.all([
    StudentBill.find({ ...f.student, ...(re ? { $or: [{ billNo: re }, { 'studentInfo.name': re }, { 'studentInfo.enrollmentNumber': re }, { 'centerInfo.name': re }] } : {}) })
      .select('billNo studentInfo centerInfo grandDue createdAt').sort('-createdAt').limit(25).lean(),
    CentreBill.find({ ...f.centre, ...(re ? { $or: [{ billNo: re }, { 'centerInfo.name': re }] } : {}) })
      .select('billNo centerInfo studentCount grandDue createdAt').sort('-createdAt').limit(25).lean(),
  ]);
  res.json([...sb.map(studentBillCard), ...cb.map(centreBillCard)].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 30));
});

// GET /chat/messages/:id/bill — the whole bill shared in a message, for anyone in that chat
exports.messageBill = asyncHandler(async (req, res) => {
  const message = mongoose.isValidObjectId(req.params.id) ? await ChatMessage.findById(req.params.id).lean() : null;
  if (!message?.bill?.ref) { const e = new Error('Bill not found'); e.status = 404; throw e; }
  const conversation = await Conversation.findById(message.conversation);
  if (!conversation || !(await canAccessConversation(req, conversation))) { const e = new Error('Forbidden'); e.status = 403; throw e; }
  const Model = message.bill.kind === 'centre' ? CentreBill : StudentBill;
  const bill = await Model.findById(message.bill.ref).populate('createdBy', 'name role').lean();
  if (!bill) { const e = new Error('The bill is no longer there'); e.status = 404; throw e; }
  res.json({ ...bill, kind: message.bill.kind });
});

// POST /chat/conversations/:id/messages — text, and/or up to 5 files (multipart "files"; "meta" = JSON list of
// { originalSize, width, height, duration } in the same order), and/or a bill ({ billKind, billId })
exports.sendMessage = asyncHandler(async (req, res) => {
  const body = (req.body.body || '').trim();
  const files = req.files || [];
  let bill = null;
  if (req.body.billId) {
    const f = await billFilters(req.user);
    const kind = req.body.billKind === 'centre' ? 'centre' : 'student';
    const found = f && mongoose.isValidObjectId(req.body.billId)
      ? await (kind === 'centre' ? CentreBill : StudentBill).findOne({ _id: req.body.billId, ...(kind === 'centre' ? f.centre : f.student) }).lean()
      : null;
    if (!found) { const e = new Error('That bill cannot be shared from this login'); e.status = 403; throw e; }
    bill = kind === 'centre' ? centreBillCard(found) : studentBillCard(found);
  }
  if (!body && !files.length && !bill) { const e = new Error('Message required'); e.status = 400; throw e; }

  let conversation = await Conversation.findById(req.params.id);
  if (!conversation) { const e = new Error('Conversation not found'); e.status = 404; throw e; }
  if (!(await canAccessConversation(req, conversation))) {
    const e = new Error('Forbidden'); e.status = 403; throw e;
  }
  if (conversation.ticket?.status === 'Closed') {
    const e = new Error('Ticket is closed'); e.status = 400; throw e;
  }
  if (conversation.kind === 'ticket' && conversation.ticket?.status === 'Open' && req.user.role === 'Center') {
    const e = new Error('Counselor must accept this ticket before chat starts'); e.status = 400; throw e;
  }

  let meta = [];
  try { meta = JSON.parse(req.body.meta || '[]'); } catch { meta = []; }
  const attachments = files.map((file, i) => saveChatFile(file, Array.isArray(meta) ? meta[i] || {} : {}));
  const message = await ChatMessage.create({
    conversation: conversation._id,
    sender: req.user._id,
    body,
    attachments,
    ...(bill ? { bill } : {}),
    readBy: [req.user._id],
  });
  if (req.user.role === 'Counselor' && !isParticipant(conversation, userId(req))) conversation.participants.addToSet(req.user._id);
  conversation.lastMessageAt = new Date();
  conversation.lastMessagePreview = previewOf(message).slice(0, 120);
  await conversation.save();

  const saved = await Conversation.findById(conversation._id).populate('participants', '_id role').lean();
  // a university member of an older chat cannot open it any more, so is not notified
  await notifyConversation({ ...saved, participants: saved.participants.filter(p => p.role !== 'University') }, req.user, message);

  const out = await ChatMessage.findById(message._id).populate('sender', 'name role avatarColor avatarSeed');
  res.status(201).json(out);
});

exports.updateTicketStatus = asyncHandler(async (req, res) => {
  const status = req.body.status;
  const note = String(req.body.note || '').trim();
  const reason = String(req.body.reason || note || '').trim();
  if (!['Open', 'In_Progress', 'Resolved', 'Closed'].includes(status)) {
    const e = new Error('Invalid ticket status'); e.status = 400; throw e;
  }
  const conversation = await Conversation.findById(req.params.id);
  if (!conversation || conversation.kind !== 'ticket') {
    const e = new Error('Ticket not found'); e.status = 404; throw e;
  }
  if (!(await canAccessConversation(req, conversation))) {
    const e = new Error('Forbidden'); e.status = 403; throw e;
  }
  if (req.user.role === 'Center' && !['Closed'].includes(status)) {
    const e = new Error('Center can only close tickets'); e.status = 403; throw e;
  }

  const wasResolved = conversation.ticket.status === 'Resolved';
  let systemText = status === 'In_Progress' ? `Ticket accepted by ${req.user.name || 'counselor'}` : `Ticket marked ${status.replace(/_/g, ' ')}`;
  // A centre counselor who acts on the ticket joins it, so later replies reach them too
  if (req.user.role === 'Counselor' && !isParticipant(conversation, userId(req))) conversation.participants.addToSet(req.user._id);

  conversation.ticket.status = status;
  if (status === 'In_Progress' && !conversation.ticket.acceptedAt) conversation.ticket.acceptedAt = new Date();
  if (status === 'Resolved') {
    if (!note) {
      const e = new Error('Resolution details are required'); e.status = 400; throw e;
    }
    conversation.ticket.resolutionNote = note;
    conversation.ticket.resolvedAt = new Date();
    conversation.ticket.resolvedBy = req.user._id;
    conversation.ticket.closedWithoutResolution = false;
    systemText = `Ticket resolved: ${note}`;
  }
  if (status === 'Closed') {
    const closingResolvedTicket = wasResolved || Boolean(conversation.ticket.resolvedAt);
    if (!closingResolvedTicket && !reason) {
      const e = new Error('Close reason is required when ticket is not resolved'); e.status = 400; throw e;
    }
    conversation.ticket.closedAt = new Date();
    conversation.ticket.closedBy = req.user._id;
    conversation.ticket.closedWithoutResolution = !closingResolvedTicket;
    if (closingResolvedTicket) {
      if (note) conversation.ticket.closeNote = note;
      systemText = note ? `Ticket closed: ${note}` : 'Ticket closed after resolution';
    } else {
      conversation.ticket.closeReason = reason;
      systemText = `Ticket closed without resolution: ${reason}`;
    }
  }
  conversation.lastMessageAt = new Date();
  await conversation.save();

  await ChatMessage.create({
    conversation: conversation._id,
    sender: req.user._id,
    body: systemText,
    readBy: [req.user._id],
  });
  await audit('ticket_status_changed', 'Conversation', conversation._id, req.user, { status, note, reason }, systemText);
  res.json(await populateConversation(Conversation.findById(conversation._id)));
});
