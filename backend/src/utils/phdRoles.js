// Logins of the PhD team. They are made only in Admin → PhD Settings (never in the regular Settings), and they work only
// in the PhD flow: nothing of the regular admissions is open to them (middleware/auth.js).
//  - PhdCoordinator: checks the PhD admissions of every centre, sends them on, makes the timelines and keeps the PhD Inventory
//  - PhdAccountant:  checks what the coordinator sent on (details and every payment), then approves it for the
//                    university, holds it, sends it back or cancels it
const PHD_ROLES = ['PhdCoordinator', 'PhdAccountant'];
const PHD_ROLE_LABELS = { PhdCoordinator: 'PhD Coordinator', PhdAccountant: 'PhD Accountant' };

module.exports = { PHD_ROLES, PHD_ROLE_LABELS };
