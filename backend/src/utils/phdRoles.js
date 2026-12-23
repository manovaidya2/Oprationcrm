// Logins of the PhD team. They are made only in Admin → PhD Settings (never in the regular Settings), and they work only
// in the PhD flow: nothing of the regular admissions is open to them (middleware/auth.js).
//  - PhdCoordinator: sees the PhD admissions of every centre
const PHD_ROLES = ['PhdCoordinator'];
const PHD_ROLE_LABELS = { PhdCoordinator: 'PhD Coordinator' };

module.exports = { PHD_ROLES, PHD_ROLE_LABELS };
