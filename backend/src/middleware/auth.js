const jwt  = require('jsonwebtoken');
const User = require('../models/User');
const University = require('../models/University');
const REMOVED_ROLES = require('../utils/removedRoles');

// A login's record is kept for a few seconds (a page sends many requests at once). Any change made through the
// logins / counselors / universities / centres routes empties it, so a switched-off login stops at once on this server.
const KEEP_MS = 10 * 1000;
const known = new Map();   // user id -> { user, universityOff, at }
const CHANGES_LOGINS = /^\/api\/(auth|counselors|universities|centers|team-groups|phd\/logins)(\/|$)/;
// PhD-team logins work only in the PhD flow: of everything else they get their own login, notifications and menu counts
const { PHD_ROLES } = require('../utils/phdRoles');
const PHD_TEAM_PATHS = /^\/api\/(auth\/me|phd|notifications|nav-counts)(\/|\?|$)/;
// Admin can do the work of any PhD login: a request of the PhD flow says as which one (frontend lib/phdAs.js). The request then
// runs as that login does (the same rules, the same answers); who did it stays the Admin (_id, name), adminAs marks it
const PHD_FLOW = /^\/api\/phd(\/|\?|$)/;
function forgetLogins() { known.clear(); }

async function whoIs(id) {
  const hit = known.get(id);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit;
  const user = await User.findById(id).lean();
  let universityOff = false;
  // Inactive university => all of its logins stop working immediately (existing sessions too)
  if (user && user.role === 'University' && user.universityId) {
    const uni = await University.findById(user.universityId).select('isActive').lean();
    universityOff = !!uni && uni.isActive === false;
  }
  const entry = { user, universityOff, at: Date.now() };
  if (user) { if (known.size > 5000) known.clear(); known.set(id, entry); }
  return entry;
}

async function protect(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token  = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) { const e = new Error('Not authenticated'); e.status = 401; throw e; }

    const payload = jwt.verify(token, process.env.JWT_SECRET);
    // before the change (this request reads fresh) and once it is saved (the next ones do)
    if (req.method !== 'GET' && CHANGES_LOGINS.test(req.originalUrl || '')) { forgetLogins(); res.on('finish', forgetLogins); }
    const { user: found, universityOff } = await whoIs(String(payload.sub));
    if (!found || !found.isActive || REMOVED_ROLES.includes(found.role)) { const e = new Error('User not found or inactive'); e.status = 401; throw e; }
    if (universityOff) { const e = new Error('University is inactive'); e.status = 401; throw e; }
    if (PHD_ROLES.includes(found.role) && !PHD_TEAM_PATHS.test(req.originalUrl || '')) { const e = new Error('Forbidden'); e.status = 403; throw e; }
    req.user = { ...found };   // a copy: a request may not change what the next one reads
    const as = req.headers['x-phd-as'];
    if (as && found.role === 'Admin' && PHD_ROLES.includes(as) && PHD_FLOW.test(req.originalUrl || '')) { req.user.role = as; req.user.adminAs = true; }
    next();
  } catch (e) {
    if (!e.status) e.status = 401;
    next(e);
  }
}

function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) { const e = new Error('Not authenticated'); e.status = 401; return next(e); }
    if (!roles.includes(req.user.role)) { const e = new Error('Forbidden'); e.status = 403; return next(e); }
    next();
  };
}

module.exports = { protect, requireRole, forgetLogins };
