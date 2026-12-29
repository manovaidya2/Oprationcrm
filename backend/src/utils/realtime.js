const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const User = require('../models/User');

// Live updates (socket.io). A logged-in browser joins its own room (user:<id>) and its role's room (role:<role>).
// The server sends two things:
//  - 'notification'  to the users a notification was written for (the bell / toast update at once)
//  - 'changed' { topic } to the roles that show that data, after any request that changed it — no data is sent,
//    the page refetches through the API (which keeps its own permissions)
let io = null;

// which pages show what: the topic of a changed API path, and the roles whose pages listen for it
const TOPICS = [
  // a payment query raised / updated / closed, or a centre bill made on Centre Billing
  { topic: 'payment-queries', test: p => p.startsWith('/api/payment-queries') || /^\/api\/centre-billing\/[^/]+\/bills$/.test(p), roles: ['Admin', 'Accountant', 'Counselor', 'ViewerCounselor'] },
  // (/api/payments/… only: /api/payments-bulk is a POST that just reads — announcing it made every open page reload,
  //  ask for it again, and so on without end)
  { topic: 'payments', test: p => /^\/api\/(payments(\/|$)|bank-reconciliation\/verify)/.test(p), roles: ['Admin', 'Counselor', 'ViewerCounselor', 'Center', 'AdmissionMarker', 'Accountant'] },
  // an admission changed: submitted, approved, changes requested, edited… (centre panel, counselor pages)
  { topic: 'students', test: p => /^\/api\/(students|admission-cancel-list|admission-university-cancel)(\/|$)/.test(p), roles: ['Admin', 'Counselor', 'ViewerCounselor', 'Center', 'AdmissionMarker', 'Accountant', 'University'] },
  { topic: 'documents', test: p => /^\/api\/(documents|new-inventory|marksheet-requests|marksheet-record|document-inventory|bank-reconciliation\/verify)/.test(p), roles: ['Admin', 'Inventory', 'Dispatch', 'Counselor', 'University', 'Monitoring', 'Accountant'] },
  // a PhD admission changed (its own flow): the centre panel's PhD section
  { topic: 'phd', test: p => p.startsWith('/api/phd/'), roles: ['Admin', 'Center', 'Counselor', 'AdmissionMarker', 'University', ...require('./phdRoles').PHD_ROLES] },
];

function initRealtime(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: process.env.CLIENT_ORIGIN?.split(',') || '*', credentials: true },
  });
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) throw new Error('Not authenticated');
      const payload = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(payload.sub).select('role isActive').lean();
      if (!user || !user.isActive) throw new Error('User not found or inactive');
      socket.data.userId = String(user._id);
      socket.data.role = user.role;
      next();
    } catch (e) {
      next(new Error(e.message || 'Not authenticated'));
    }
  });
  io.on('connection', socket => {
    socket.join(`user:${socket.data.userId}`);
    socket.join(`role:${socket.data.role}`);
  });
  return io;
}

// a notification was written for these users
function emitNotification(userIds) {
  if (!io) return;
  [...new Set((userIds || []).filter(Boolean).map(String))].forEach(id => io.to(`user:${id}`).emit('notification'));
}

// after a successful request that changed something: tell the roles whose pages show it
function announceChange(path) {
  if (!io) return;
  // which student it was about (/api/students/:id/…, /api/payments/:studentId/…), so a page showing other students can skip it
  const studentId = (path.match(/^\/api\/(?:students|payments)\/([a-f\d]{24})(?:\/|$)/i) || [])[1];
  TOPICS.filter(t => t.test(path)).forEach(t => io.to(t.roles.map(r => `role:${r}`)).emit('changed', { topic: t.topic, ...(studentId ? { studentId } : {}) }));
}

// Express middleware: every successful POST / PUT / PATCH / DELETE under /api announces its change when it finishes
const ONLY_READS = /^\/api\/(payments-bulk|centre-billing\/[^/]+\/preview|phd\/enrollment-alerts\/seen|phd\/item-requests\/seen)(\/|$)/;   // POSTs that change nothing a page shows
function announceChanges(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || ONLY_READS.test(req.originalUrl.split('?')[0])) return next();
  res.on('finish', () => {
    if (res.statusCode < 400) announceChange(req.originalUrl.split('?')[0]);
  });
  next();
}

module.exports = { initRealtime, emitNotification, announceChange, announceChanges, TOPICS };
