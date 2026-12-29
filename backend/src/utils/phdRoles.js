// Logins of the PhD team. They are made only in Admin → PhD Settings (never in the regular Settings), and they work only
// in the PhD flow: nothing of the regular admissions is open to them (middleware/auth.js).
//  - PhdCoordinator: checks the PhD admissions of every centre, sends them on, and makes the timelines;
//                    asks for Shodhganga and the periodic report of a student, with their payment (utils/phdReports.js)
//  - PhdAccountant:  checks what the coordinator sent on (details and every payment), then approves it for the
//                    university, holds it, sends it back or cancels it
//  - PhdInventory:   keeps the PhD Inventory: ticks the demands and deliverables and sends the letters to the accountant to verify
//  - PhdTf (TF Panel): gets the Research Work requests the accountant sends after verifying their payment (never the money)
//    fills the topics and the guide, marks the meeting, and gets the student's demands made: it sends one request to the
//    Research Work Coordinator and approves the works of it, does the rest itself (also with the publishers), and uploads the final PDFs
//  - PhdResearchCoordinator: gets one request for a student from the TF Panel, with the topics, the guide, the meeting and the
//    note (never the money); makes the synopsis, thesis, plagiarism report and AI report in 3 days, and sends each for the final approval
//  - PhdDispatch: has its login and an empty panel; no PhD data is open to it until its work is decided (then:
//    requireRole in routes/index.js, phdNav.controller.js for its counts)
const PHD_ROLE_LABELS = {
  PhdCoordinator: 'PhD Coordinator', PhdAccountant: 'PhD Accountant',
  PhdInventory: 'PhD Inventory', PhdDispatch: 'PhD Dispatch', PhdResearchCoordinator: 'Research Work Coordinator', PhdTf: 'TF Panel',
};
const PHD_ROLES = Object.keys(PHD_ROLE_LABELS);

module.exports = { PHD_ROLES, PHD_ROLE_LABELS };
