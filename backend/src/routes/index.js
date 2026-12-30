// ============================================================
// routes/index.js  — All routes wired together
// ============================================================
const router  = require('express').Router();
const { z }   = require('zod');
const val     = require('../middleware/validate');
const { protect, requireRole } = require('../middleware/auth');
const upload  = require('../middleware/upload');

const authC   = require('../controllers/auth.controller');
const studentC= require('../controllers/student.controller');
const addedDocsC = require('../controllers/addedDocs.controller');
const payC    = require('../controllers/payment.controller');
const docC    = require('../controllers/document.controller');
const misc    = require('../controllers/misc.controller');
const accRecC = require('../controllers/accountantRecord.controller');
const bankRecC = require('../controllers/bankReconciliation.controller');
const expenseC = require('../controllers/expenses.controller');
const uniC    = require('../controllers/university.controller');
const payAccC = require('../controllers/paymentaccount.controller');
const chatC   = require('../controllers/chat.controller');
const { chatUpload, MAX_FILES: CHAT_MAX_FILES } = require('../utils/chatFiles');
// chat files: a clear message when a file is too big or there are too many
const chatFiles = (req, res, next) => chatUpload.array('files', CHAT_MAX_FILES)(req, res, err => {
  if (!err) return next();
  if (err.code === 'LIMIT_FILE_SIZE') return next(Object.assign(new Error('A file is too big — at most 25 MB'), { status: 400 }));
  if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') return next(Object.assign(new Error(`At most ${CHAT_MAX_FILES} files at a time`), { status: 400 }));
  return next(Object.assign(err, { status: err.status || 400 }));
});
const accountLedgerC = require('../controllers/accountLedger.controller');
const newInvC = require('../controllers/newInventory.controller');
const marksheetReqC = require('../controllers/marksheetRequest.controller');
const payQueryC = require('../controllers/paymentQuery.controller');
const teamGroupC = require('../controllers/teamGroup.controller');
const navCountsC = require('../controllers/navCounts.controller');
const studentBillC = require('../controllers/studentBill.controller');
const centreBillC = require('../controllers/centreBill.controller');
const marksheetRecordC = require('../controllers/marksheetRecord.controller');
const monitoringC = require('../controllers/monitoring.controller');

// The Inventory Pending List keeps its rows a few seconds; any change made through the CRM drops them, so the next read is fresh
router.use((req, res, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) res.on('finish', () => { if (res.statusCode < 400) newInvC.markPendingStale(); });
  next();
});

// ── Validation schemas ───────────────────────────────────────
const loginSchema     = z.object({ email: z.string().email(), password: z.string().min(1) });
const userCreateSchema= z.object({
  name: z.string().min(1), email: z.string().email(), password: z.string().min(6),
  role: z.enum(['Admin','Counselor','ViewerCounselor','Center','Accountant','University','Dispatch','Inventory','Payment','AdmissionMarker','Monitoring']),
  centerId:     z.string().optional(),
  centerIds:    z.array(z.string()).optional(),
  universityId: z.string().optional(),
  avatarColor:  z.string().optional(),
  phone:        z.string().optional(),
});
const pwdSchema           = z.object({ password: z.string().min(6) });
const changePwdSchema     = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(6) });
const avatarSchema        = z.object({ avatarSeed: z.string().min(2).max(40) });

// ── AUTH ─────────────────────────────────────────────────────
router.post('/auth/login',               val(loginSchema), authC.login);
router.get ('/auth/me',                  protect, authC.me);
router.get ('/auth/users',               protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), authC.listUsers);
router.post('/auth/users',               protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), val(userCreateSchema), authC.createUser);
router.patch('/auth/users/:id/password', protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), val(pwdSchema), authC.resetPassword);
router.patch('/auth/me/password',        protect, val(changePwdSchema), authC.changeOwnPassword);
router.patch('/auth/me/avatar',          protect, val(avatarSchema), authC.updateAvatar);
router.patch('/auth/users/:id/toggle',   protect, requireRole('Admin'), authC.toggleUser);
router.delete('/auth/users/:id',         protect, requireRole('Admin'), authC.deleteUser);
router.put  ('/auth/users/:id/team-group', protect, requireRole('Admin'), teamGroupC.setUserGroup);
router.put  ('/auth/users/:id/main-counselor', protect, requireRole('Admin'), misc.makeMainCounselor);

// ── TEAM GROUPS (Admin → Settings): a new centre goes to the creator's whole team ──
router.get   ('/team-groups',     protect, requireRole('Admin','Accountant'), teamGroupC.list);
router.post  ('/team-groups',     protect, requireRole('Admin'), teamGroupC.create);
router.patch ('/team-groups/:id', protect, requireRole('Admin'), teamGroupC.rename);
router.delete('/team-groups/:id', protect, requireRole('Admin'), teamGroupC.remove);
// CHAT + HELP TICKETS
router.get   ('/chat/users',                         protect, chatC.blockUniversity, chatC.users);
router.get   ('/chat/conversations',                 protect, chatC.blockUniversity, chatC.list);
router.post  ('/chat/conversations',                 protect, chatC.blockUniversity, chatC.createInternal);
router.delete('/chat/conversations/:id',             protect, chatC.blockUniversity, chatC.removeInternal);
router.post  ('/chat/tickets',                       protect, chatC.blockUniversity, requireRole('Center'), chatC.createTicket);
router.get   ('/chat/conversations/:id/messages',    protect, chatC.blockUniversity, chatC.messages);
router.post  ('/chat/conversations/:id/messages',    protect, chatC.blockUniversity, chatFiles, chatC.sendMessage);   // text, photos / audio / PDF, a bill
router.get   ('/chat/bills',                         protect, chatC.blockUniversity, chatC.bills);         // bills this login can attach
router.get   ('/chat/messages/:id/bill',             protect, chatC.blockUniversity, chatC.messageBill);   // a bill shared in a chat
router.patch ('/chat/tickets/:id/status',            protect, chatC.blockUniversity, chatC.updateTicketStatus);

// ── UNIVERSITIES ──────────────────────────────────────────────
router.get   ('/universities',          protect, uniC.list);
router.get   ('/universities/:id',      protect, uniC.get);
router.get   ('/universities/:id/stats',protect, uniC.stats);
router.post  ('/universities',          protect, requireRole('Admin'), uniC.create);
router.put   ('/universities/:id',      protect, requireRole('Admin'), uniC.update);
router.delete('/universities/:id',      protect, requireRole('Admin'), uniC.remove);

// ── CENTERS ──────────────────────────────────────────────────
router.get   ('/centers',          protect, misc.listCenters);
router.get   ('/centers/:id',      protect, misc.getCenter);
router.post  ('/centers',          protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor','AdmissionMarker'), upload.array('verificationDocs', 10), misc.createCenter);
router.put   ('/centers/:id',      protect, requireRole('Admin','Accountant','Counselor'), misc.updateCenter);
router.delete('/centers/:id',      protect, requireRole('Admin','Accountant'), misc.deleteCenter);
router.get   ('/centers/:id/students',     protect, misc.getCenterStudents);
router.post  ('/centers/:id/viewer-counselor', protect, requireRole('Admin','Accountant'), misc.assignViewerCounselor);
router.put   ('/centers/:id/admission-marker', protect, requireRole('Admin','Accountant','ViewerCounselor'), misc.assignAdmissionMarker);
// Several counselors per centre (main counselor = Center.assignedCounselor)
router.get   ('/centers/:id/counselors',              protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), misc.getCenterCounselors);
router.post  ('/centers/:id/counselors',              protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), misc.addCenterCounselor);
router.delete('/centers/:id/counselors/:counselorId', protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), misc.removeCenterCounselor);
router.post  ('/centers/:id/docs',         protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), upload.single('file'), misc.uploadCenterDoc);
router.delete('/centers/:id/docs/:docId',  protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), misc.deleteCenterDoc);
// Allowed universities per center
router.get   ('/centers/:id/universities', protect, misc.getCenterUniversities);
router.put   ('/centers/:id/universities', protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), misc.setCenterUniversities);
router.get   ('/centers/:id/payment-accounts', protect, misc.getCenterPaymentAccounts);
router.put   ('/centers/:id/payment-accounts', protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), misc.setCenterPaymentAccounts);

// ── COUNSELORS ───────────────────────────────────────────────
router.get   ('/counselors',             protect, misc.listCounselors);
router.get   ('/counselors/:id',         protect, misc.getCounselor);
router.post  ('/counselors',             protect, requireRole('Admin'), misc.createCounselor);
router.put   ('/counselors/:id',         protect, requireRole('Admin'), misc.updateCounselor);
router.delete('/counselors/:id',         protect, requireRole('Admin'), misc.deleteCounselor);
router.post  ('/counselors/:id/centers', protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), misc.addCenterToCounselor);

// ── STUDENTS ─────────────────────────────────────────────────
router.get   ('/students',     protect, studentC.list);
// Unpaid submitted admissions coloured by days since submission (centre panel + counselor timeline page)
router.get   ('/admission-timeline', protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor','Center','AdmissionMarker'), studentC.admissionTimeline);
// Who cancelled / restored admissions (History tab on the Admission Timeline page)
router.get   ('/admission-timeline/history', protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), studentC.admissionHistory);
router.post  ('/students/existing-admission', protect, requireRole('Admin'), upload.any(), studentC.createExistingAdmission);
router.get   ('/students/:id', protect, studentC.get);
router.get   ('/students/:id/added-docs',                 protect, requireRole('Admin','Counselor','ViewerCounselor','Dispatch','Inventory','Center','AdmissionMarker'), addedDocsC.list);
router.post  ('/students/:id/added-docs/:docId/file',       protect, requireRole('Admin','Counselor','ViewerCounselor','Dispatch','Inventory'), upload.single('file'), addedDocsC.uploadFile);
router.patch ('/students/:id/added-docs/:docId/visibility', protect, requireRole('Admin','Counselor','ViewerCounselor','Dispatch','Inventory'), addedDocsC.setVisibility);
router.post  ('/students/:id/added-docs',                 protect, requireRole('Admin','Counselor','ViewerCounselor','Dispatch','Inventory'), addedDocsC.add);
router.patch ('/students/:id/added-docs/:docId',          protect, requireRole('Admin','Counselor','ViewerCounselor','Dispatch','Inventory'), addedDocsC.update);
router.delete('/students/:id/added-docs/:docId',          protect, requireRole('Admin','Counselor','ViewerCounselor','Dispatch','Inventory'), addedDocsC.remove);
router.delete('/students/:id/added-docs/:docId/payments/:payId', protect, requireRole('Admin'), addedDocsC.removePayment);
router.post  ('/students/:id/added-docs/:docId/payments', protect, requireRole('Admin','Counselor','ViewerCounselor','Dispatch','Inventory'), upload.single('paymentScreenshot'), addedDocsC.addPayment);
router.post  ('/students',     protect, requireRole('Admin','Counselor','ViewerCounselor','Center','AdmissionMarker'), upload.array('submissionFiles', 10), studentC.create);
router.put   ('/students/:id', protect, requireRole('Admin','Counselor','ViewerCounselor','Center','AdmissionMarker'), upload.any(), studentC.update);
router.delete('/students/:id', protect, requireRole('Admin','Center','Counselor','ViewerCounselor'), studentC.remove);

// Application flow
router.post('/students/:id/submit',            protect, requireRole('Admin','Center','Counselor','ViewerCounselor','AdmissionMarker'), upload.array('submissionFiles', 10), studentC.submit);
router.post('/students/:id/approve',           protect, requireRole('Admin','Counselor'), studentC.counselorApprove);
router.post('/students/:id/reject',            protect, requireRole('Admin','Counselor','Accountant'), studentC.reject);
router.post('/students/:id/request-changes',   protect, requireRole('Admin','Counselor'), studentC.requestChanges);
router.post('/students/:id/accountant-action', protect, requireRole('Admin','Accountant'), studentC.accountantAction);
router.post('/students/:id/enrollment',        protect, requireRole('Admin','University'), studentC.assignEnrollment);
router.post('/students/:id/enrollment-check',  protect, requireRole('Admin','Center','Counselor','ViewerCounselor'), studentC.checkEnrollmentNumber);
router.post('/students/:id/university-reject', protect, requireRole('Admin','University'), studentC.universityReject);
router.post('/students/:id/accountant-forward-to-counselor', protect, requireRole('Admin','Accountant'), studentC.accountantForwardToCounselor);
router.post('/students/:id/cancel',                          protect, requireRole('Admin'),               studentC.cancelApplication);
// Cancel list (Admission Timeline): a counselor lists old unpaid admissions past day 50, Admin cancels them
router.post('/admission-cancel-list',          protect, requireRole('Admin','Counselor'), studentC.addToCancelList);
router.post('/admission-cancel-list/remove',   protect, requireRole('Admin','Counselor'), studentC.removeFromCancelList);
router.post('/admission-cancel-list/cancel',   protect, requireRole('Admin'),             studentC.cancelFromList);
// Restore an admission auto-cancelled for late payment, recording the payment that came in
router.post('/students/:id/restore',                         protect, requireRole('Admin','Counselor','Accountant'), upload.single('paymentScreenshot'), studentC.restoreAdmission);
// Confirm a cancelled admission was also cancelled at the university (permanent — no restore after this)
// cancelled at the university: only the Accountant (and Admin), after the wait, from "Cancel These Admissions"
router.post('/students/:id/university-cancelled',            protect, requireRole('Admin','Accountant'), studentC.confirmUniversityCancel);
router.get ('/admission-university-cancel',                  protect, requireRole('Admin','Accountant'), studentC.universityCancelList);
router.post('/admission-university-cancel',                  protect, requireRole('Admin','Accountant'), studentC.markUniversityCancelled);
// Undo it when the university starts the admission again (then it can be restored with its payment)
router.post('/students/:id/university-cancelled/undo',       protect, requireRole('Admin','Counselor','Accountant'), studentC.undoUniversityCancel);
router.post('/students/:id/transfer-center',                 protect, requireRole('Admin'),               studentC.transferCenter);
router.post('/students/:id/amount-settle',                   protect, requireRole('Admin','Accountant'),  studentC.amountSettle);
router.post('/students/:id/request-settlement',             protect, requireRole('Admin','Center','Counselor','ViewerCounselor'),            studentC.requestSettlement);
router.post('/students/:id/forward-settlement',             protect, requireRole('Admin','Counselor'),         studentC.forwardSettlement);
router.post('/students/:id/counselor-reforward',    protect, requireRole('Admin','Counselor'), studentC.counselorReforward);
router.post('/students/:id/counselor-send-to-center', protect, requireRole('Admin','Counselor'), studentC.counselorSendToCenter);

// ── PAYMENTS ─────────────────────────────────────────────────
router.get   ('/accountant/fee-payments',                       protect, requireRole('Admin','Accountant'), payC.accountantFeePayments);
router.use('/documents', docC.hideScanFromCentre);   // a centre login never gets the scanned file
router.get   ('/payments/:studentId',                          protect, payC.get);
router.post  ('/payments-bulk',                                protect, requireRole('Admin','Counselor','ViewerCounselor','Center','Accountant','AdmissionMarker'), payC.bulkGet);
router.put   ('/payments/:studentId',                          protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor','Center','AdmissionMarker'), payC.upsertFee);
router.post  ('/payments/:studentId/transactions',             protect, requireRole('Admin','Counselor','ViewerCounselor','Center','Accountant','AdmissionMarker'), upload.single('paymentScreenshot'), payC.addTransaction);
router.patch ('/payments/:studentId/transactions/:txId',       protect, requireRole('Admin','Counselor','ViewerCounselor','Center','Accountant','AdmissionMarker'), upload.single('paymentScreenshot'), payC.updateTransaction);
router.patch ('/payments/:studentId/transactions/:txId/counsel-verify',  protect, requireRole('Admin','Counselor'), payC.counselorForwardFeePayment);
router.patch ('/payments/:studentId/transactions/:txId/counsel-reject',  protect, requireRole('Admin','Counselor'), payC.counselorRejectFeePayment);
router.patch ('/payments/:studentId/transactions/:txId/resend',          protect, requireRole('Admin','Center','Counselor','ViewerCounselor','AdmissionMarker'),    upload.single('paymentScreenshot'), payC.resendTransaction);
router.patch ('/payments/:studentId/transactions/:txId/account-verify',  protect, requireRole('Admin','Accountant'), payC.accountantVerifyFeePayment);
router.delete('/payments/:studentId/transactions/:txId',                 protect, requireRole('Admin','Counselor','Center'), payC.deleteTransaction);
router.get   ('/payments-rejected',                                      protect, requireRole('Admin'), payC.getRejectedPayments);
router.get   ('/document-inventory',                    protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor','Dispatch','Inventory'), docC.inventoryList);
router.post  ('/document-inventory/:studentId/docs',    protect, requireRole('Admin','Accountant','Counselor','Inventory'), docC.inventoryAddDoc);
router.patch ('/document-inventory/docs/:id/receive',   protect, requireRole('Admin','Inventory'), docC.inventoryReceiveDoc);
router.patch ('/document-inventory/docs/:id/request',   protect, requireRole('Admin','Accountant','Counselor','Inventory'), docC.inventoryRequestDoc);
router.patch ('/document-inventory/docs/:id/urgent',    protect, requireRole('Admin','Accountant','Counselor','Inventory'), docC.inventoryUrgentRequestDoc);
router.patch ('/document-inventory/docs/:id/dispatched', protect, requireRole('Admin','Dispatch'), docC.inventoryMarkDispatchedDoc);
router.patch ('/document-inventory/docs/:id/delivered',  protect, requireRole('Admin','Dispatch'), docC.inventoryMarkDeliveredDoc);

// New Inventory: documents physically held per student (the Document Inventory above is unchanged).
// The Inventory team keeps it; Dispatch and the others can only look.
router.get  ('/new-inventory/students',           protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor','Dispatch','Inventory'), newInvC.students);
router.get  ('/new-inventory/students/:id',       protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor','Dispatch','Inventory'), newInvC.student);
router.post ('/new-inventory/students/:id/items', protect, requireRole('Admin','Accountant','Counselor','Inventory'), newInvC.addItem);
router.patch('/new-inventory/items/:itemId/centre', protect, requireRole('Admin','Inventory'), newInvC.setCentreState);
router.patch('/new-inventory/items/:itemId/details', protect, requireRole('Admin','Accountant','Counselor','Inventory'), newInvC.updateDetails);   // packet number / received date
router.get  ('/new-inventory/pending',           protect, requireRole('Admin','Inventory'), newInvC.pendingList);   // Inventory Pending List
router.post ('/new-inventory/pending/:id/not-needed', protect, requireRole('Admin','Inventory'), newInvC.setNotNeeded);
router.get  ('/new-inventory/check-pending',      protect, requireRole('Admin','Inventory'), newInvC.checkPending);
router.post ('/new-inventory/correction-checked', protect, requireRole('Admin','Inventory'), newInvC.correctionChecked);
router.post ('/new-inventory/send-for-correction', protect, requireRole('Admin','Inventory'), newInvC.sendForCorrection);
// ── DOCUMENTS ────────────────────────────────────────────────
router.get   ('/documents',                       protect, docC.list);
// the centres' corrections: the counselor's Docs for Correction / the accountant's Corrections (before /documents/:id)
router.get   ('/documents/centre-corrections',    protect, requireRole('Admin','Counselor','ViewerCounselor','Accountant'), docC.centreCorrections);
// University Corrections: everything sent back to the university for correction (before /documents/:id)
router.get   ('/documents/university-corrections', protect, requireRole('Admin','Inventory'), docC.universityCorrections);
router.get   ('/documents/:id',                   protect, docC.get);
router.post  ('/documents/other-batch',           protect, requireRole('Center','Counselor','ViewerCounselor','AdmissionMarker'), upload.any(), docC.createOtherBatch);
router.post  ('/documents',                       protect, requireRole('Admin','Center','Counselor','ViewerCounselor','AdmissionMarker'), upload.fields([{ name: 'file', maxCount: 1 }, { name: 'paymentScreenshot', maxCount: 1 }]), docC.create);
router.patch ('/documents/:id',                   protect, requireRole('Admin','Counselor','ViewerCounselor','Center'), upload.single('file'), docC.update);
router.delete('/documents/:id',                   protect, requireRole('Admin','Counselor'), docC.remove);

// Document flow
router.patch('/documents/:id/urgent',             protect, requireRole('Admin','Counselor'), docC.setUrgent);
router.patch('/documents/:id/forward',            protect, requireRole('Admin','Counselor'), docC.forward);
router.patch('/documents/:id/request-changes',    protect, requireRole('Admin','Counselor','Accountant'), docC.requestChanges);
router.patch('/documents/:id/accountant-action',  protect, requireRole('Admin','Accountant'), docC.accountantAction);
// documents from the university: the Inventory team receives, checks, scans, closes / reopens them
router.patch('/documents/:id/dispatch-receive',     protect, requireRole('Admin','Inventory'), docC.dispatchReceive);
router.post ('/documents/dispatch-receive',         protect, requireRole('Admin','Inventory'), docC.dispatchReceiveMany);
router.post ('/documents/close',                    protect, requireRole('Admin','Inventory'), docC.closeRequests);
router.post ('/documents/reopen',                   protect, requireRole('Admin','Inventory'), docC.reopenRequests);
// Dispatch couriers what is ready to the centre and can mark it received there
router.post ('/documents/centre-received',          protect, requireRole('Admin','Dispatch'), docC.centreReceivedMany);
router.post ('/documents/correction-checked',       protect, requireRole('Admin','Inventory'), docC.correctionChecked);
router.post ('/documents/request-from-university',  protect, requireRole('Admin','Inventory'), docC.requestFromUniversity);
router.post ('/documents/send-for-correction',      protect, requireRole('Admin','Inventory'), docC.sendForCorrection);
router.patch('/documents/:id/upload-scan',          protect, requireRole('Admin','Inventory'), upload.single('file'), docC.uploadScan);
router.patch('/documents/:id/accountant-forward-scan', protect, requireRole('Admin','Accountant'), docC.accountantForwardScan);
router.patch('/documents/:id/scan-sent',            protect, requireRole('Admin','Counselor'), docC.counselorForwardToCenter);   // scanned copy sent to the coordinator
router.patch('/documents/:id/forward-to-center',    protect, requireRole('Admin','Counselor'), docC.counselorForwardToCenter);   // the old name
router.patch('/documents/:id/request-dispatch',      protect, requireRole('Admin','Center','Counselor','ViewerCounselor'), docC.requestDispatch);
router.patch('/documents/:id/forward-payment',       protect, requireRole('Admin','Counselor'), docC.counselorForwardPayment);
router.patch('/documents/:id/university-dispatch',  protect, requireRole('Admin','University'), docC.universityDispatch);
router.post ('/documents/:id/payments',             protect, requireRole('Admin','Center','Counselor','ViewerCounselor'), upload.single('paymentScreenshot'), docC.addPayment);
router.patch('/documents/:id/payments/:payId',      protect, requireRole('Admin','Center','Counselor','ViewerCounselor'), docC.updatePayment);
router.patch('/documents/:id/verify-payment',       protect, requireRole('Admin','Accountant'), docC.verifyPayment);
router.post ('/documents/dispatch-to-center',       protect, requireRole('Admin','Dispatch'), docC.dispatchManyToCenter);   // several of one centre, one courier
router.patch('/documents/:id/dispatch-to-center',   protect, requireRole('Admin','Dispatch'), docC.dispatchToCenter);
router.patch('/documents/:id/dispatch-delete',     protect, requireRole('Admin','Dispatch'), docC.dispatchDelete);
router.patch('/documents/:id/confirm-delivery', protect, requireRole('Admin','Center','Counselor','ViewerCounselor'), docC.centerConfirmDelivery);
// the centre needs a correction in a couriered document: centre -> counselor -> accountant -> university
router.post ('/documents/:id/centre-correction',         protect, requireRole('Admin','Center','Counselor','ViewerCounselor'), docC.centreCorrectionRequest);
router.patch('/documents/:id/correction-forward',        protect, requireRole('Admin','Counselor'), docC.correctionForward);
router.patch('/documents/:id/correction-to-university',  protect, requireRole('Admin','Accountant'), docC.correctionToUniversity);

// ── Counselors' marksheet requests straight to the Inventory team ──
router.get  ('/marksheet-requests/students', protect, requireRole('Admin','Counselor'), marksheetReqC.students);
router.get  ('/marksheet-requests',          protect, requireRole('Admin','Counselor','Inventory'), marksheetReqC.list);
// Request Marksheet Record: every student's marksheets as a sheet; tick missing ones and request them from the university
router.get  ('/marksheet-record',            protect, requireRole('Admin','Inventory'), marksheetRecordC.list);
router.post ('/marksheet-record/request',    protect, requireRole('Admin','Inventory'), marksheetRecordC.request);
router.post ('/marksheet-requests',          protect, requireRole('Admin','Counselor'), marksheetReqC.create);

// ── Payment queries: counselor -> the centre's Viewer Counselors (course fee not in) ──
router.get  ('/payment-queries',            protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), payQueryC.list);
router.post ('/payment-queries',            protect, requireRole('Admin','Accountant','Counselor'), payQueryC.create);
router.post ('/payment-queries/:id/updates', protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), payQueryC.addUpdate);
router.post ('/payment-queries/:id/close',  protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), payQueryC.close);
router.post ('/payment-queries/:id/bill',   protect, requireRole('Admin','Accountant','Counselor'), payQueryC.attachBill);
router.post ('/payment-queries/:id/requery', protect, requireRole('Admin','Accountant','Counselor'), payQueryC.requery);
router.post ('/payment-queries/:id/eta',     protect, requireRole('Admin','ViewerCounselor'), payQueryC.setEta);   // the Viewer Counselor's expected settle date   // ask again: the Viewer Counselor's Re-query tab
// a student's billing from the Admission Timeline: what is due, bills (sent with payment queries)
router.get  ('/student-billing/:studentId',       protect, requireRole('Admin','Counselor'), studentBillC.statement);
router.post ('/student-billing/:studentId/bills', protect, requireRole('Admin','Counselor'), studentBillC.createBill);
router.get  ('/student-bills/:id',                protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), studentBillC.getBill);
// Centre Billing: a bill to a centre for many of its students (sent with a centre payment query)
router.get  ('/centre-billing/:centerId/bills',   protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), centreBillC.list);
router.post ('/centre-billing/:centerId/preview', protect, requireRole('Admin','Accountant','Counselor'), centreBillC.preview);
router.post ('/centre-billing/:centerId/bills',   protect, requireRole('Admin','Accountant','Counselor'), centreBillC.createBill);
router.get  ('/centre-bills/:id',                 protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), centreBillC.getBill);

// what is open on each work page of this login (sidebar badges)
router.get  ('/nav-counts',                 protect, navCountsC.counts);
// Team Monitoring: the Inventory and Dispatch teams — pending work, work done, time taken; a reminder to the team
router.get  ('/monitoring/overview',        protect, requireRole('Admin','Monitoring'), monitoringC.overview);
router.post ('/monitoring/remind',          protect, requireRole('Admin','Monitoring'), monitoringC.remind);

// ── NOTIFICATIONS ─────────────────────────────────────────────
router.get   ('/notifications',          protect, misc.listNotifications);
router.get   ('/accountant/history',       protect, requireRole('Admin','Accountant'), misc.accountantHistory);
router.get   ('/accountant/students-queue',protect, requireRole('Admin','Accountant'), studentC.accountantStudentsQueue);
// the Accountant's record pages, by the day the accountant acted (today / all / a chosen day)
router.get   ('/accountant/sent-admissions', protect, requireRole('Admin','Accountant'), accRecC.admissions);
router.get   ('/accountant/payment-record',  protect, requireRole('Admin','Accountant'), accRecC.payments);
// Bank Reconciliation: the banks, and inside each the payments received there (verified / not verified)
router.get   ('/bank-reconciliation/accounts', protect, requireRole('Admin','Accountant'), bankRecC.accounts);
router.get   ('/bank-reconciliation/payments', protect, requireRole('Admin','Accountant'), bankRecC.payments);
router.post  ('/bank-reconciliation/verify',   protect, requireRole('Admin','Accountant'), bankRecC.verify);
router.get   ('/bank-reconciliation/balance',  protect, requireRole('Admin','Accountant'), bankRecC.balance);
// Expenses page: money paid out, entered by hand (Admin and Accountant only)
router.get   ('/expenses/meta', protect, requireRole('Admin','Accountant'), expenseC.meta);
// the expense heads, made by the accountant (not a list in the code)
router.get   ('/expenses/heads',     protect, requireRole('Admin','Accountant'), expenseC.heads);
router.post  ('/expenses/heads',     protect, requireRole('Admin','Accountant'), expenseC.addHead);
router.patch ('/expenses/heads/:id', protect, requireRole('Admin','Accountant'), expenseC.renameHead);
router.delete('/expenses/heads/:id', protect, requireRole('Admin','Accountant'), expenseC.removeHead);
router.get   ('/expenses',      protect, requireRole('Admin','Accountant'), expenseC.list);
router.post  ('/expenses',      protect, requireRole('Admin','Accountant'), expenseC.create);
router.patch ('/expenses/:id',  protect, requireRole('Admin','Accountant'), expenseC.update);
router.delete('/expenses/:id',  protect, requireRole('Admin','Accountant'), expenseC.remove);
router.get   ('/accountant/docs-queue',    protect, requireRole('Admin','Accountant'), docC.accountantDocsQueue);
router.patch('/notifications/read-all', protect, misc.markRead);
router.patch('/notifications/:id/read', protect, misc.markOneRead);

// ── PAYMENT ACCOUNTS ──────────────────────────────────────────
router.get   ('/payment-accounts',          protect, payAccC.list);
router.get   ('/payment-accounts/all',      protect, requireRole('Admin'), payAccC.listAll);
router.post  ('/payment-accounts',          protect, requireRole('Admin'), payAccC.create);
router.put   ('/payment-accounts/:id',      protect, requireRole('Admin'), payAccC.update);
router.delete('/payment-accounts/:id',      protect, requireRole('Admin'), payAccC.remove);

// ── DASHBOARD ─────────────────────────────────────────────────
router.get('/dashboard/stats', protect, misc.dashboardStats);
router.get('/dashboard/account-transactions', protect, requireRole('Admin'), misc.accountTransactions);   // one account's payments (its window on the Dashboard)

router.get('/account-ledger',                   protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), accountLedgerC.students);
router.get('/account-ledger/centers',           protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), accountLedgerC.centers);
router.get('/account-ledger/centers/:centerId', protect, requireRole('Admin','Accountant','Counselor','ViewerCounselor'), accountLedgerC.centerStudents);
router.get('/account-ledger/centers/:centerId/settlements', protect, requireRole('Admin','Accountant'), accountLedgerC.centerSettlements);
router.post('/account-ledger/centers/:centerId/settlements', protect, requireRole('Admin','Accountant'), accountLedgerC.createCenterSettlement);
router.patch('/account-ledger/centers/:centerId/settlements/:settlementId', protect, requireRole('Admin','Accountant'), accountLedgerC.updateCenterSettlement);
router.post('/account-ledger/centers/:centerId/settlements/:settlementId/reverse', protect, requireRole('Admin','Accountant'), accountLedgerC.reverseCenterSettlement);

// ── PAYMENT DESK (role: Payment) — bulk fee settlement ────────
router.use('/payment-desk', require('./paymentDesk.routes'));

// ── PhD ADMISSIONS — a separate flow (its own collection, PhdScholar). The centre's side: the centre, and the logins
//    that can open the centre's panel ──
// PhD Inventory is answered without the documents the PhD Accountant has not verified yet (utils/phdChecks.js), and the PhD Coordinator
// with its own work and what was verified for it only (utils/phdItemRequests.js)
router.use('/phd', require('../utils/phdChecks').phdVerifiedAnswers, require('../utils/phdItemRequests').phdCoordinatorAnswers);
const phdC = require('../controllers/phd.controller');
// what waits on each PhD page of this login (the badges in the sidebar)
router.get   ('/phd/nav-counts',                  protect, require('../controllers/phdNav.controller').counts);
const PHD_CENTRE = ['Admin','Center','Counselor','AdmissionMarker'];
router.get   ('/phd/scholars/count',              protect, requireRole(...PHD_CENTRE), phdC.count);
router.get   ('/phd/scholars',                    protect, requireRole(...PHD_CENTRE), phdC.list);
router.get   ('/phd/scholars/:id',                protect, requireRole(...PHD_CENTRE, 'PhdCoordinator', 'PhdAccountant'), phdC.get);
// the PhD team's side: the PhD admissions of every centre
router.get   ('/phd/admissions',                  protect, requireRole('Admin', 'PhdCoordinator'), phdC.listAll);
router.post  ('/phd/scholars',                    protect, requireRole(...PHD_CENTRE), upload.any(), phdC.create);
router.put   ('/phd/scholars/:id',                protect, requireRole(...PHD_CENTRE), upload.any(), phdC.update);
router.post  ('/phd/scholars/:id/submit',         protect, requireRole(...PHD_CENTRE), phdC.submit);
router.delete('/phd/scholars/:id',                protect, requireRole(...PHD_CENTRE), phdC.remove);
router.post  ('/phd/scholars/:id/payments',       protect, requireRole(...PHD_CENTRE), upload.single('paymentScreenshot'), phdC.addPayment);
router.delete('/phd/scholars/:id/payments/:payId', protect, requireRole(...PHD_CENTRE), phdC.removePayment);
router.post  ('/phd/scholars/:id/phd-work',       protect, requireRole(...PHD_CENTRE), upload.any(), phdC.applyPhdWork);
router.post  ('/phd/scholars/:id/phd-work/resend', protect, requireRole(...PHD_CENTRE), upload.any(), phdC.resendPhdWork);
// PhD banks (Admin → PhD Settings): PhD payments are paid into these, apart from the regular payment accounts
const phdBankC = require('../controllers/phdBank.controller');
router.get   ('/phd/banks',     protect, requireRole(...PHD_CENTRE, 'PhdCoordinator'), phdBankC.list);   // for whoever enters a PhD payment
router.get   ('/phd/banks/all', protect, requireRole('Admin'), phdBankC.listAll);
router.post  ('/phd/banks',     protect, requireRole('Admin'), phdBankC.create);
router.put   ('/phd/banks/:id', protect, requireRole('Admin'), phdBankC.update);
router.delete('/phd/banks/:id', protect, requireRole('Admin'), phdBankC.remove);
// The PhD Coordinator's work: check a submitted admission (back to the centre, or on to the PhD Accountant), then its timeline.
// Admin only looks: the two lists are open to Admin, the actions are the coordinator's.
const phdCoordC = require('../controllers/phdCoordinator.controller');
router.post  ('/phd/scholars/:id/send-back',          protect, requireRole('PhdCoordinator'), phdCoordC.sendBack);
router.post  ('/phd/scholars/:id/send-to-accountant', protect, requireRole('PhdCoordinator'), phdCoordC.sendToAccountant);
router.post  ('/phd/scholars/:id/payments/:payId/send', protect, requireRole('PhdCoordinator'), phdCoordC.sendPayment);   // a centre's payment: on to the accountant
router.put   ('/phd/scholars/:id/faculty',            protect, requireRole('PhdCoordinator'), phdCoordC.saveFaculty);
router.put   ('/phd/scholars/:id/timeline',           protect, requireRole('PhdCoordinator'), phdCoordC.saveTimeline);
router.put   ('/phd/scholars/:id/work-timeline',      protect, requireRole('PhdCoordinator'), phdCoordC.saveWorkTimeline);
// the Research Work request: sent on to the PhD Accountant, sent back to the centre, or corrected by the coordinator
router.post  ('/phd/scholars/:id/phd-work/forward',   protect, requireRole('PhdCoordinator'), phdCoordC.forwardWork);
router.post  ('/phd/scholars/:id/phd-work/send-back', protect, requireRole('PhdCoordinator'), phdCoordC.sendBackWork);
router.put   ('/phd/scholars/:id/phd-work',           protect, requireRole('PhdCoordinator'), phdCoordC.editWork);
router.get   ('/phd/timeline',                        protect, requireRole('Admin', 'PhdCoordinator'), phdCoordC.timeline);
router.get   ('/phd/work-requests',                   protect, requireRole('Admin', 'PhdCoordinator', 'PhdAccountant'), phdCoordC.workRequests);
router.get   ('/phd/enrollment-alerts',                protect, requireRole('PhdCoordinator'), phdCoordC.enrollmentAlerts);
router.post  ('/phd/enrollment-alerts/seen',           protect, requireRole('PhdCoordinator'), phdCoordC.enrollmentAlertsSeen);
router.get   ('/phd/students',                        protect, requireRole('Admin', 'PhdCoordinator', 'PhdAccountant'), phdCoordC.students);
// PhD Inventory: the demands and deliverables of every PhD student. The PhD Inventory login keeps them; Admin and the PhD Accountant look
const phdInvC = require('../controllers/phdInventory.controller');
router.get   ('/phd/inventory',                       protect, requireRole('Admin', 'PhdInventory', 'PhdAccountant'), phdInvC.list);
router.post  ('/phd/scholars/:id/items/:list',         protect, requireRole('PhdInventory'), phdInvC.add);
router.patch ('/phd/scholars/:id/items/:list/:itemId', protect, requireRole('PhdInventory'), phdInvC.tick);
router.delete('/phd/scholars/:id/items/:list/:itemId', protect, requireRole('PhdInventory'), phdInvC.remove);
// a document made here is sent for verification by PhD Inventory and verified by the accountant
router.post('/phd/scholars/:id/deliverables/:key/request', protect, requireRole('PhdInventory'), phdInvC.requestCheck);
router.post('/phd/scholars/:id/deliverables/:key/verify',  protect, requireRole('PhdAccountant'), val(z.object({ hash: z.string().length(40) }).strict()), phdInvC.verifyCheck);
const courseDate = z.string().date();
router.patch('/phd/scholars/:id/course-certificate', protect, requireRole('PhdAccountant'), val(z.object({
  savedAt: z.string().datetime().nullable(), date: courseDate.optional(),
  name: z.string().trim().min(1).max(200).optional(), scholarName: z.string().trim().min(1).max(200).optional(),
  faculty: z.string().trim().min(1).max(200).optional(), subject: z.string().trim().min(1).max(200).optional(),
  session: z.string().trim().min(1).max(40).optional(), registrationDate: z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/).optional(),
}).strict()), phdInvC.editCourseCertificate);
router.get('/phd/scholars/:id/course-certificate/verified', protect, requireRole('PhdAccountant', 'PhdInventory', 'PhdCoordinator', 'Admin'), phdInvC.verifiedCourseCertificate);
const courseText = z.string().trim().min(1).max(200);
router.post('/phd/scholars/:id/course-marks/verify', protect, requireRole('PhdAccountant'),
  val(z.object({ savedAt: z.string().datetime() }).strict()), phdInvC.verifyCourseMarks);
router.get('/phd/scholars/:id/course-marks/verified', protect, requireRole('PhdAccountant', 'PhdInventory', 'PhdCoordinator', 'Admin'), phdInvC.verifiedCourseMarks);
router.put('/phd/scholars/:id/course-marks', protect, requireRole('PhdAccountant'), val(z.object({
  sample: z.literal(false).optional(),
  verifiedAt: z.string().datetime().nullable().optional(),
  savedAt: z.string().datetime().nullable(),
  name: courseText, childOf: z.string().trim().max(200), faculty: courseText, subject: courseText,
  enrollmentNumber: courseText.regex(/\d{4}$/), start: courseDate, end: courseDate, issued: courseDate,
  result: z.enum(['Pass', 'Fail']),
  scores: z.array(z.object({
    code: z.string().trim().min(1).max(20).optional(),
    title: courseText.optional(),
    credits: z.number().positive().max(100).optional(),
    external: z.number().min(0).max(70), internal: z.number().min(0).max(30),
    grade: z.string().trim().min(1).max(5),
  }).strict()).length(4),
}).strict()), phdInvC.saveCourseMarks);
// the Guide / Supervisor Allotment Letter: the PhD Accountant's corrections (the supervisor's name may stay empty)
router.patch('/phd/scholars/:id/guide-allotment', protect, requireRole('PhdAccountant'), val(z.object({
  savedAt: z.string().datetime().nullable(), date: courseDate.optional(), name: courseText.optional(), faculty: courseText.optional(),
  supervisorName: z.string().trim().max(200).optional(), designation: courseText.optional(), department: courseText.optional(),
}).strict()), phdInvC.editGuideAllotment);
// the Synopsis Letter: PhD Inventory writes the topic of research, the PhD Accountant corrects the letter
const researchTopic = z.string().trim().min(1).max(300);
router.put('/phd/scholars/:id/research-topic', protect, requireRole('PhdInventory'), val(z.object({ topic: researchTopic }).strict()), phdInvC.saveResearchTopic);
router.patch('/phd/scholars/:id/synopsis-letter', protect, requireRole('PhdAccountant'), val(z.object({
  savedAt: z.string().datetime().nullable(), date: courseDate.optional(), name: courseText.optional(), department: courseText.optional(),
  topic: researchTopic.optional(), supervisorName: z.string().trim().max(200).optional(),
}).strict()), phdInvC.editSynopsisLetter);
router.get('/phd/scholars/:id/research-letters/:key', protect, requireRole('PhdAccountant', 'PhdInventory', 'PhdCoordinator', 'Admin'), phdInvC.openResearchLetter);
const finalLetterFields = {
  savedAt: z.string().datetime().nullable(), date: courseDate.optional(), name: courseText.optional(),
  topic: z.string().trim().max(300).optional(), subject: z.string().trim().max(200).optional(),
};
router.patch('/phd/scholars/:id/viva-letter', protect, requireRole('PhdAccountant'), val(z.object({
  ...finalLetterFields, fatherName: z.string().trim().max(200).optional(),
  supervisorName: z.string().trim().max(200).optional(), faculty: z.string().trim().max(200).optional(),
}).strict()), phdInvC.editViva);
router.patch('/phd/scholars/:id/notification-letter', protect, requireRole('PhdAccountant'), val(z.object({
  ...finalLetterFields, awardDate: courseDate.or(z.literal('')).optional(),
}).strict()), phdInvC.editNotification);
router.patch('/phd/scholars/:id/thesis-letter', protect, requireRole('PhdAccountant'), val(z.object({
  savedAt: z.string().datetime().nullable(), date: courseDate.optional(), name: courseText.optional(),
  fatherName: z.string().trim().max(200).optional(), topic: z.string().trim().max(300).optional(),
  subject: courseText.optional(),
}).strict()), phdInvC.editThesis);
router.patch('/phd/scholars/:id/pre-thesis-letter', protect, requireRole('PhdAccountant'), val(z.object({
  savedAt: z.string().datetime().nullable(), date: courseDate.optional(), name: courseText.optional(),
  fatherName: z.string().trim().max(200).optional(), topic: z.string().trim().max(300).optional(),
}).strict()), phdInvC.editPreThesis);
router.patch('/phd/scholars/:id/rdc-letter', protect, requireRole('PhdAccountant'), val(z.object({
  savedAt: z.string().datetime().nullable(), date: courseDate.optional(), meeting: courseDate.optional(),
  name: courseText.optional(), fatherName: z.string().trim().max(200).optional(),
  faculty: courseText.optional(), subject: courseText.optional(),
  topic: z.string().trim().max(300).optional(), supervisorName: z.string().trim().max(200).optional(),
}).strict()), phdInvC.editRdcLetter);
const letterFields = {
  savedAt: z.string().datetime().nullable(),
  name: z.string().trim().min(1).max(200).optional(),
  childOf: z.string().trim().max(200).optional(),
  subject: z.string().trim().min(1).max(200).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
};
router.patch('/phd/scholars/:id/registration-letter', protect, requireRole('PhdAccountant'), val(z.object({
  ...letterFields, sourceSavedAt: z.string().datetime().nullable(), offerSavedAt: z.string().datetime().nullable(),
  faculty: z.string().trim().min(1).max(120).optional(), mode: z.enum(['Full-Time', 'Part-Time']).optional(),
}).strict()), phdInvC.editRegistration);
router.patch('/phd/scholars/:id/admission-offer', protect, requireRole('PhdAccountant'), val(z.object({
  ...letterFields, sourceSavedAt: z.string().datetime().nullable(), address: z.string().trim().max(1000).optional(),
}).strict()), phdInvC.editAdmissionOffer);
router.patch('/phd/scholars/:id/entrance-result', protect, requireRole('PhdAccountant'), val(z.object({
  ...letterFields, marks: z.number().min(0).max(100).optional(),
}).strict()), phdInvC.editEntranceResult);
router.put   ('/phd/scholars/:id/entrance-result',     protect, requireRole('PhdInventory'), phdInvC.saveEntranceResult);   // marks and date for the result letter
// The PhD Accountant's work on what the coordinator sent on: check each payment, then approve (to the university),
// hold, send back to the centre or cancel.
const phdAccC = require('../controllers/phdAccountant.controller');
router.post  ('/phd/scholars/:id/payments/:payId/check', protect, requireRole('PhdAccountant'), phdAccC.checkPayment);
router.put   ('/phd/scholars/:id/forms',                 protect, requireRole('PhdAccountant'), upload.any(), phdAccC.editForms);
router.post  ('/phd/scholars/:id/approve',               protect, requireRole('PhdAccountant'), phdAccC.approve);
router.post  ('/phd/scholars/:id/hold',                  protect, requireRole('PhdAccountant'), phdAccC.hold);
router.post  ('/phd/scholars/:id/resume',                protect, requireRole('PhdAccountant'), phdAccC.resume);
router.post  ('/phd/scholars/:id/return',                protect, requireRole('PhdAccountant'), phdAccC.sendBack);
router.post  ('/phd/scholars/:id/cancel',                protect, requireRole('PhdAccountant'), phdAccC.cancel);
router.post  ('/phd/scholars/:id/phd-work/send-to-tf',   protect, requireRole('PhdAccountant'), phdAccC.sendWorkToTf);
// the TF Panel: the Research Work requests sent to it (nothing of the money)
// the deliverables of a student: the PhD Coordinator asks for them, the PhD Accountant verifies (utils/phdItemRequests.js)
const phdAskC = require('../controllers/phdItemRequests.controller');
router.get ('/phd/item-requests',      protect, requireRole('PhdCoordinator'), phdAskC.list);
router.post('/phd/item-requests/seen', protect, requireRole('PhdCoordinator'), phdAskC.seen);
router.post('/phd/scholars/:id/item-requests',        protect, requireRole('PhdCoordinator'), val(z.object({ items: z.array(z.string().min(1).max(60)).min(1).max(60) }).strict()), phdAskC.request);
router.post('/phd/scholars/:id/item-requests/sent',   protect, requireRole('PhdCoordinator'), val(z.object({ items: z.array(z.string().min(1).max(60)).min(1).max(60), at: z.string().datetime() }).strict()), phdAskC.sent);
router.post('/phd/scholars/:id/item-requests/verify', protect, requireRole('PhdAccountant'), val(z.object({ item: z.string().regex(/^[a-f\d]{24}$/i) }).strict()), phdAskC.verify);

// Shodhganga and the periodic report: the PhD Coordinator asks for them with a payment, the PhD Accountant approves (utils/phdReports.js)
const phdRepC = require('../controllers/phdReports.controller');
router.get   ('/phd/report-requests', protect, requireRole('Admin', 'PhdAccountant'), phdRepC.list);
router.post  ('/phd/scholars/:id/report-requests',                 protect, requireRole('PhdCoordinator'), upload.single('paymentScreenshot'), phdRepC.create);
router.post  ('/phd/scholars/:id/report-requests/:reqId/payments', protect, requireRole('PhdCoordinator'), upload.single('paymentScreenshot'), phdRepC.addPayment);
router.delete('/phd/scholars/:id/report-requests/:reqId',          protect, requireRole('PhdCoordinator'), phdRepC.remove);
router.post  ('/phd/scholars/:id/report-requests/:reqId/check',    protect, requireRole('PhdAccountant'), val(z.object({
  payId: z.string().length(24), decision: z.enum(['approved', 'rejected']), reason: z.string().max(300).optional(),
}).strict()), phdRepC.check);

const phdTfC = require('../controllers/phdTf.controller');
router.get   ('/phd/tf/requests',            protect, requireRole('PhdTf'), phdTfC.list);
router.get   ('/phd/tf/requests/:id',        protect, requireRole('PhdTf'), phdTfC.get);
router.post  ('/phd/tf/requests/:id/opened', protect, requireRole('PhdTf'), phdTfC.opened);
router.put   ('/phd/tf/requests/:id/meeting', protect, requireRole('PhdTf'), val(z.object({
  at: z.string().datetime(), notes: z.string().max(3000), savedAt: z.string().datetime().nullable(),
}).strict()), phdTfC.saveMeeting);
// … the student's demands, one by one (item: the demand)
const tfItems = z.array(z.string().min(1).max(60)).min(1).max(60);
router.post  ('/phd/tf/requests/:id/send', protect, requireRole('PhdTf'), val(z.object({
  to: z.enum(['rwc', 'publisher', 'printer']), items: tfItems.optional(), note: z.string().max(3000).optional(),
}).strict().refine(b => b.to === 'rwc' || b.items, 'Tick at least one')), phdTfC.sendOn);
router.post  ('/phd/tf/requests/:id/received', protect, requireRole('PhdTf'), val(z.object({ items: tfItems }).strict()), phdTfC.received);
router.post  ('/phd/tf/requests/:id/works/:item/confirm',   protect, requireRole('PhdTf'), phdTfC.confirm);
router.post  ('/phd/tf/requests/:id/works/:item/send-back', protect, requireRole('PhdTf'), val(z.object({ note: z.string().max(3000) }).strict()), phdTfC.sendBack);
router.post  ('/phd/tf/requests/:id/works/:item/fill',      protect, requireRole('PhdTf'), upload.large.single('file'), phdTfC.fill);   // the final PDF (up to 50 MB)
router.post  ('/phd/tf/requests/:id/works/:item/undo',      protect, requireRole('PhdTf'), val(z.object({ what: z.enum(['fill', 'publisher', 'printer']) }).strict()), phdTfC.undo);
const tfTopic = z.string().max(300);
router.put   ('/phd/tf/requests/:id/topics', protect, requireRole('PhdTf'), val(z.object({
  topics: z.object({ thesis: tfTopic, rp1: tfTopic, rp2: tfTopic }).strict(),   // thesis: the one topic of the synopsis and the thesis
  guideName: z.string().max(200), savedAt: z.string().datetime().nullable(),
}).strict()), phdTfC.saveTopics);
// the Research Work Coordinator: the students' requests the TF Panel sent (nothing of the money), with a countdown; item: one of the works in it
const phdRwcC = require('../controllers/phdResearchCoordinator.controller');
router.get   ('/phd/research-coordinator/requests',     protect, requireRole('PhdResearchCoordinator'), phdRwcC.list);
router.get   ('/phd/research-coordinator/requests/:id', protect, requireRole('PhdResearchCoordinator'), phdRwcC.get);
router.get   ('/phd/research-coordinator/alerts',       protect, requireRole('PhdResearchCoordinator'), phdRwcC.alerts);
router.post  ('/phd/research-coordinator/accept',       protect, requireRole('PhdResearchCoordinator'), val(z.object({ ids: z.array(z.string().regex(/^[a-f\d]{24}\.\w{1,60}$/i)).min(1).max(500) }).strict()), phdRwcC.accept);
router.post  ('/phd/research-coordinator/requests/:id/start', protect, requireRole('PhdResearchCoordinator'), phdRwcC.start);
router.post  ('/phd/research-coordinator/requests/:id/works/:item/mark',  protect, requireRole('PhdResearchCoordinator'), val(z.object({
  state: z.enum(['whatsapp', 'changes']), at: z.string().datetime(), note: z.string().max(3000).optional(),
}).strict()), phdRwcC.mark);
router.post  ('/phd/research-coordinator/requests/:id/works/:item/send',  protect, requireRole('PhdResearchCoordinator'), phdRwcC.send);
// The university's own login: the PhD admissions approved for it, and the enrollment number it gives
const phdUniC = require('../controllers/phdUniversity.controller');
router.get   ('/phd/university',                protect, requireRole('University'), phdUniC.list);
router.post  ('/phd/university/:id/enrollment', protect, requireRole('University'), phdUniC.enroll);
// Admin's PhD pages (read only): the PhD dashboard and every PhD payment — counted apart from the regular admissions
const phdAdminC = require('../controllers/phdAdmin.controller');
router.get   ('/phd/dashboard', protect, requireRole('Admin'), phdAdminC.dashboard);
router.get   ('/phd/payments',  protect, requireRole('Admin', 'PhdCoordinator', 'PhdAccountant'), phdAdminC.payments);
// PhD-team logins (Admin → PhD Settings): made and managed here only
const phdLoginC = require('../controllers/phdLogin.controller');
router.get   ('/phd/logins',              protect, requireRole('Admin'), phdLoginC.list);
router.post  ('/phd/logins',              protect, requireRole('Admin'), phdLoginC.create);
router.patch ('/phd/logins/:id/password', protect, requireRole('Admin'), phdLoginC.resetPassword);
router.patch ('/phd/logins/:id/toggle',   protect, requireRole('Admin'), phdLoginC.toggle);
router.delete('/phd/logins/:id',          protect, requireRole('Admin'), phdLoginC.remove);

// ── AUDIT LOG ─────────────────────────────────────────────────
router.get('/audit', protect, requireRole('Admin'), misc.listAudit);

module.exports = router;
