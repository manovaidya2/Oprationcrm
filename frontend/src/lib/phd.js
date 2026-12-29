// PhD admissions (a separate flow from the regular admissions): the lists and small helpers its screens share.

// Research Work: one optional add-on with ONE fee. The centre only applies for it; there is no list to tick.
// (In the code and in the data it keeps its first name, phdWork.)
// Only the fee is needed. Optional: the scholar's ORCID iD and one document (a PDF or a photo).
// document: a file chosen now; savedDocument: the one saved earlier; removeDocument: take the saved one off.
export const EMPTY_PHD_WORK = { selected: false, fee: '', orcidId: '', document: null, savedDocument: null, removeDocument: false };
// an ORCID iD while it is typed: 0000-0002-1825-0097 (16 characters in four groups; the last one may be X)
export const phdOrcid = v => (String(v ?? '').replace(/^https?:\/\/(www\.)?orcid\.org\//i, '').toUpperCase().replace(/[^0-9X]/g, '').slice(0, 16).match(/.{1,4}/g) || []).join('-');
// what goes to the server with a Research Work (its file goes apart, as "workDocument")
export const phdOrcidOk = v => /^(\d{4}-){3}\d{3}[\dX]$/.test(v || '');
// a request that is with the PhD Coordinator and has no ORCID iD: he fills it before he can send it on
export const phdOrcidMissing = scholar => scholar.workStage === 'check' && scholar.status !== 'Cancelled' && !scholar.phdWork?.orcidId;
// it was sent to the PhD Accountant before and is with the PhD Coordinator again (it had no ORCID iD)
export const phdWorkCameBack = scholar => scholar.workStage === 'check' && !!scholar.phdWork?.forwardedAt;
export const phdWorkData = work => ({ selected: !!work?.selected, fee: Number(work?.fee) || 0, orcidId: work?.orcidId || '', removeDocument: !!work?.removeDocument && !work?.document });

// what is missing in a Research Work that is switched on ('' when complete)
export function phdWorkProblem(work) {
  if (!work?.selected) return '';
  if (!(Number(work.fee) > 0)) return 'Research Work: enter its charge';
  if (work.orcidId && !phdOrcidOk(work.orcidId)) return 'Research Work: the ORCID iD has 16 digits, like 0000-0002-1825-0097';
  const fileErr = phdFileProblem(work.document);
  if (fileErr) return `Research Work document: ${fileErr}`;
  return '';
}

export const PHD_STATUS = {
  Draft:              { label: 'Draft',                 color: 'bg-slate-100 text-slate-600' },
  Submitted:          { label: 'With PhD Coordinator',  color: 'bg-teal-50 text-teal-700' },
  Changes_Requested:  { label: 'Changes requested',     color: 'bg-amber-100 text-amber-700' },
  With_Accountant:    { label: 'With PhD Accountant',   color: 'bg-indigo-50 text-indigo-700' },
  On_Hold:            { label: 'On hold',               color: 'bg-orange-100 text-orange-700' },
  Sent_To_University: { label: 'Sent to university',    color: 'bg-purple-100 text-purple-700' },
  Enrolled:           { label: 'Enrolled',              color: 'bg-emerald-100 text-emerald-700' },
  Cancelled:          { label: 'Cancelled',             color: 'bg-red-50 text-red-600' },
};
export const phdStatus = status => PHD_STATUS[status] || { label: status || '—', color: 'bg-slate-100 text-slate-600' };

// The centre is not told that an admission is with the PhD Accountant or with the university: it reads these names instead
// (the server does the same in the history and in the messages: backend/src/utils/phdCentreView.js).
const CENTRE_LABELS = { With_Accountant: 'In verification', Sent_To_University: 'In final processing' };
export const phdCentreStatus = status => ({ ...phdStatus(status), ...(CENTRE_LABELS[status] ? { label: CENTRE_LABELS[status] } : {}) });

// the form is with the centre: it can still be changed
export const PHD_CENTRE_EDITABLE = ['Draft', 'Changes_Requested'];

// The road of a PhD admission, as the centre sees it. `at` = the step it is on now (0-based); everything before is done.
export const PHD_STEPS = ['Submitted', 'PhD Coordinator', 'Verification', 'Final Processing', 'Enrolled'];
const STEP_AT = { Draft: 0, Changes_Requested: 0, Submitted: 1, With_Accountant: 2, On_Hold: 2, Sent_To_University: 3, Enrolled: 5 };
export const phdStepAt = status => (status in STEP_AT ? STEP_AT[status] : -1);

// The admission's timeline (made by the PhD Coordinator before he sends the admission to the PhD Accountant):
// always 4 phases of the same number of days; 5 days after the last phase an unpaid admission is cancelled automatically.
// The Research Work has its own, of 2 phases. A phase is only its dates: no document and no money is tied to it.
export const PHD_PHASES = 4;
export const PHD_WORK_PHASES = 2;
export const PHD_TIMELINE_STATUSES = ['With_Accountant', 'On_Hold', 'Sent_To_University', 'Enrolled'];   // sent on
export const PHD_MAKE_TIMELINE = ['Submitted', ...PHD_TIMELINE_STATUSES];   // a timeline can be made or changed
// a date as a date box wants it (YYYY-MM-DD), in India time
export const phdDayInput = d => (d ? new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : '');
// the dates the server will make from a start date (YYYY-MM-DD) and the days in a phase, to show while the form is filled
export function phdPhaseDates(start, days, count = PHD_PHASES) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(start || '');
  const n = Number(days);
  if (!m || !Number.isInteger(n) || n < 1) return null;
  const at = offset => new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + offset);
  return { phases: Array.from({ length: count }, (_, i) => ({ start: at(i * n), end: at((i + 1) * n - 1) })), cancelOn: at(count * n - 1 + 5) };
}

// where a timeline stands today, in a few words (now: timelineNow / workTimelineNow from the server)
export function phdPhaseText(timeline, now) {
  if (!timeline?.startDate) return '';
  if (!now || now.over) return 'all phases over';
  if (now.phase === 0) return `starts ${phdDate(timeline.startDate)}`;
  return `Phase ${now.phase} · ${now.daysLeft} day${now.daysLeft === 1 ? '' : 's'} left`;
}

// a PhD payment, as checked by the PhD team
export const PHD_PAY_STATUS = {
  pending:  { label: 'Waiting for check', color: 'bg-amber-100 text-amber-800' },
  verified: { label: 'Verified',          color: 'bg-emerald-100 text-emerald-700' },
  rejected: { label: 'Rejected',          color: 'bg-red-50 text-red-600' },
};

// The same for the PhD team, who also see whose turn a waiting payment is (payment.place, from the server): the PhD
// Coordinator sends it to the PhD Accountant, who checks it. viewer: 'coordinator' | 'accountant' | '' (Admin)
const WITH_COORDINATOR = 'bg-sky-100 text-sky-800';
export function phdPayLabel(payment, viewer = '') {
  if (payment.status !== 'pending' || !payment.place) return PHD_PAY_STATUS[payment.status] || PHD_PAY_STATUS.pending;
  if (payment.place === 'centre') return { label: 'With centre to correct', color: 'bg-slate-100 text-slate-700' };
  if (payment.place === 'coordinator') return { label: viewer === 'coordinator' ? 'To send' : 'With PhD Coordinator', color: WITH_COORDINATOR };
  return viewer === 'coordinator' ? { label: 'With PhD Accountant', color: PHD_PAY_STATUS.pending.color } : PHD_PAY_STATUS.pending;
}
export const phdPayToSend = payment => payment.status === 'pending' && payment.place === 'coordinator';
// how many payments wait for the one looking: [count, what to do]
export function phdPayTodo(payments, viewer = '') {
  if (viewer === 'coordinator') return [payments.filter(phdPayToSend).length, 'to send'];
  return [payments.filter(p => p.status === 'pending' && (viewer !== 'accountant' || p.place === 'accountant')).length, 'to check'];
}

// The timeline board (Timeline): one column for each phase. The colour grows warmer towards the last phase,
// after which an unpaid admission is cancelled.
export const PHD_PHASE_STYLES = [
  { no: 1, hint: 'First phase',
    dot: 'bg-teal-500',   top: 'border-t-teal-500',   pill: 'bg-teal-100 text-teal-800',     fill: 'bg-teal-600',
    col: 'bg-teal-50/60 border-teal-200',   empty: 'border-teal-300 bg-white/60 text-teal-700/70' },
  { no: 2, hint: 'Second phase',
    dot: 'bg-yellow-400', top: 'border-t-yellow-400', pill: 'bg-yellow-100 text-yellow-800', fill: 'bg-yellow-400',
    col: 'bg-yellow-50 border-yellow-200',  empty: 'border-yellow-300 bg-white/60 text-yellow-700/70' },
  { no: 3, hint: 'Third phase',
    dot: 'bg-orange-500', top: 'border-t-orange-500', pill: 'bg-orange-100 text-orange-800', fill: 'bg-orange-500',
    col: 'bg-orange-50 border-orange-200',  empty: 'border-orange-300 bg-white/60 text-orange-700/70' },
  { no: 4, hint: 'Last phase, then automatic cancel',
    dot: 'bg-red-600',    top: 'border-t-red-600',    pill: 'bg-red-100 text-red-700',       fill: 'bg-red-600',
    col: 'bg-red-50 border-red-200',        empty: 'border-red-300 bg-white/60 text-red-700/70' },
];
// days between today and a date, by the calendar (negative when the date is past)
export const phdDaysSince = d => (d ? Math.floor((Date.now() - new Date(d).getTime()) / 86400000) : 0);

// ── PhD Inventory: two lists of every student, ticked by the PhD Inventory login ──
export const PHD_LISTS = {
  demands:      { label: 'Demands',      about: 'What we take from the student', done: 'Received', notDone: 'Not received yet', tickHint: 'Tick each one when it is received from the student' },
  deliverables: { label: 'Deliverables', about: 'What we send to the student',   done: 'Sent',     notDone: 'Not sent yet',     tickHint: 'Tick each one when it is sent to the student' },
};
// ── the topics and the guide's name, filled by the TF Panel with the Research Work ──
export const PHD_TOPICS = [['thesis', 'Thesis topic'], ['synopsis', 'Synopsis topic'], ['rp1', 'RP 1 topic'], ['rp2', 'RP 2 topic']];
export const phdTopicsFilled = student => PHD_TOPICS.filter(([key]) => student.topics?.[key]).length;
// what stands under the demands "Guide" and "Topics": { lines: [[label, text]], left: said in place of "Not received yet" }
export function phdDemandFill(student, item) {
  if (item._id === 'guide' && student.guideName) return { lines: [['', student.guideName]] };
  const n = item._id === 'topics' ? phdTopicsFilled(student) : 0;
  if (!n) return null;
  return { lines: PHD_TOPICS.filter(([key]) => student.topics[key]).map(([key, label]) => [label, student.topics[key]]), left: n < PHD_TOPICS.length ? `${n} of ${PHD_TOPICS.length} topics filled` : '' };
}
// What the letters take from the TF Panel, after it confirmed it (backend/src/utils/phdTopics.js)
const PHD_TF_LABELS = { ...Object.fromEntries(PHD_TOPICS), guide: 'Guide name' };
const PHD_LETTER_TF = {
  guide_allotment_letter: ['guide'], synopsis_letter: ['synopsis', 'guide'], rdc_letter: ['synopsis', 'guide'],
  pre_thesis_letter: ['thesis'], thesis_letter: ['thesis'], viva_voce_letter: ['thesis', 'guide'], notification: ['thesis'],
};
export const PHD_TF_PRINTED = {   // on which letters each of them is printed
  thesis: 'Printed on: pre-thesis and thesis certificates, viva-voce letter, notification', synopsis: 'Printed on: synopsis letter, RDC letter',
  rp1: 'Not on any letter', rp2: 'Not on any letter', guide: 'Printed on: guide allotment, synopsis, RDC and viva-voce letters',
};
export const phdTfConfirmed = (student, key) => (student.topicsSaved?.confirmedAt ? (key === 'guide' ? student.guideName : student.topics?.[key]) || '' : '');
// for one letter: { have, wait } the names of what is confirmed and of what the TF Panel still has to confirm
export function phdLetterFromTf(student, itemKey) {
  const keys = PHD_LETTER_TF[itemKey] || [];
  const names = list => list.map(k => PHD_TF_LABELS[k]);
  return {
    have: names(keys.filter(k => phdTfConfirmed(student, k))),
    wait: student.workStage === 'tf' ? names(keys.filter(k => !phdTfConfirmed(student, k))) : [],
  };
}
export const phdItemsCount = items => ({ done: (items || []).filter(i => i.done).length, total: (items || []).length });

// ── Verification of the documents made in the CRM: the coordinator sends one to the PhD Accountant, and can open it only
// after it is verified. A check: { state, requestedAt, requestedByName, verifiedAt, verifiedByName, hash } ──
export const PHD_CHECK_KEYS = ['entrance_exam_letter', 'admission_offer_letter', 'registration_letter', 'course_work_marksheet', 'course_work_certificate', 'guide_allotment_letter', 'synopsis_letter', 'rdc_letter', 'pre_thesis_letter', 'thesis_letter', 'viva_voce_letter', 'notification'];
export const PHD_CHECK_STATES = {
  none:      { label: 'Not sent',              color: 'bg-slate-100 text-slate-700' },
  requested: { label: 'With PhD Accountant',   color: 'bg-amber-100 text-amber-800' },
  changed:   { label: 'Changed: verify again', color: 'bg-orange-100 text-orange-800' },
  verified:  { label: 'Verified',              color: 'bg-emerald-100 text-emerald-700' },
};
export const phdCheckOf = (student, key) => student?.entranceResult?.checks?.[key] || null;
export const phdCheckWaiting = check => check?.state === 'requested' || check?.state === 'changed';
// every document that was sent for verification, one line each: { student, key, name, check }
export const phdCheckLines = students => (students || []).flatMap(student => PHD_CHECK_KEYS
  .map(key => ({ student, key, check: phdCheckOf(student, key), name: (student.deliverables || []).find(i => i._id === key)?.name || key }))
  .filter(line => line.check && line.check.state !== 'none'));

// Where a Research Work request is (scholar.workStage), in the PhD team's words and in the centre's.
// The centre is not told that it is with the PhD Accountant.
// (nor with the TF Panel: the server gives a centre 'forwarded' for both)
export const PHD_WORK_STAGE = {
  check:     { label: 'To check',               centre: 'With PhD Coordinator', color: 'bg-amber-100 text-amber-800' },
  back:      { label: 'Sent back to centre',    centre: 'Sent back to you',     color: 'bg-rose-100 text-rose-800' },
  forwarded: { label: 'Sent to PhD Accountant', centre: 'Checked',              color: 'bg-emerald-100 text-emerald-800' },
  tf:        { label: 'Sent to TF Panel',       centre: 'Checked',              color: 'bg-violet-100 text-violet-800' },
};
// where a request is with the TF Panel: its own tabs
export const PHD_TF_STATUS = {
  new:       { label: 'New',       color: 'bg-violet-700 text-white' },
  opened:    { label: 'Opened',    color: 'bg-slate-200 text-slate-700' },
  working:   { label: 'Working',   color: 'bg-amber-100 text-amber-800' },
  completed: { label: 'Completed', color: 'bg-emerald-100 text-emerald-800' },
};
export const phdWorkPastCoordinator = scholar => ['forwarded', 'tf'].includes(scholar.workStage);

// ── the PhD Accountant's pages ──
// a payment can be checked once the coordinator sent it on, alone or with its admission / Research Work request
export const phdPaymentCheckable = payment => payment?.place === 'accountant';
export const phdIsImage = url => /\.(jpe?g|png|webp|gif)(\?|$)/i.test(String(url || ''));
// the fee as the money bar draws it: verified, waiting for the check, not paid yet
export function phdMoney(fees) {
  const total = Number(fees?.total) || 0;
  const verified = Number(fees?.verified) || 0;
  const waiting = Number(fees?.pending) || 0;
  const base = Math.max(total, verified + waiting, 1);
  return {
    total, verified, waiting,
    notPaid: Math.max(0, total - verified - waiting),
    extra: Math.max(0, verified + waiting - total),   // paid more than the fee
    verifiedPct: (verified / base) * 100,
    waitingPct: (waiting / base) * 100,
    percent: total > 0 ? Math.min(100, Math.round((verified / total) * 100)) : 0,
  };
}
// the scholar's details that go to the university, in groups; an empty value is ''
export function phdDetailGroups(s) {
  const t = v => String(v ?? '').trim();
  return [
    { title: 'Personal', rows: [
      ['Scholar name', t(s.name)], ['Father\'s name', t(s.fatherName)], ['Mother\'s name', t(s.motherName)],
      ['Date of birth', s.dob ? phdDate(s.dob) : ''], ['Gender', t(s.gender)], ['Category', t(s.category)], ['Aadhaar number', t(s.aadharNumber)],
    ] },
    { title: 'Contact', rows: [
      ['Phone', t(s.phone)], ['Email', t(s.email)], ['Address', t(s.address)], ['PIN code', t(s.pinCode)], ['State of domicile', t(s.applicationForm?.domicileState || s.state)],
    ] },
    { title: 'PhD', rows: [
      ['University', t(s.university?.name || s.universityName)], ['PhD subject', t(s.subject)], ['Faculty of registration', t(s.entranceForm?.faculty)], ['Mode of registration', t(s.registrationMode)], ['Session', t(s.session)],
    ] },
  ];
}
export const phdEmptyDetails = s => phdDetailGroups(s).reduce((n, g) => n + g.rows.filter(([, v]) => !v).length, 0);

// PhD-team logins (made in Admin → PhD Settings)
export const PHD_ROLES = [
  { value: 'PhdCoordinator', label: 'PhD Coordinator', about: 'Checks the PhD admissions of every centre, sends them to the PhD Accountant and makes the timeline' },
  { value: 'PhdAccountant',  label: 'PhD Accountant',  about: 'Checks every PhD payment and the details, then approves for the university, holds, sends back or cancels' },
  { value: 'PhdInventory',           label: 'PhD Inventory',             about: 'Keeps the PhD Inventory: ticks the demands and deliverables of every student and sends the letters to the PhD Accountant for verification' },
  { value: 'PhdDispatch',            label: 'PhD Dispatch',              about: 'Has its own panel. Its work is not decided yet, so the panel is empty' },
  { value: 'PhdResearchCoordinator', label: 'Research Work Coordinator', about: 'Has its own panel. Its work is not decided yet, so the panel is empty' },
  { value: 'PhdTf',                  label: 'TF Panel',                  about: 'Gets the Research Work requests after the PhD Accountant verifies their payment, with the scholar\'s details and without the money' },
];
export const isPhdRole = role => PHD_ROLES.some(r => r.value === role);
export const phdRoleLabel = role => PHD_ROLES.find(r => r.value === role)?.label || role;

// the scholar's documents go up as ONE PDF holding all of them (as in the regular admission form)
export const PHD_DOCUMENTS_NAME = 'All documents (single PDF)';
export function phdPdfProblem(file) {
  if (!file) return '';
  if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name || '')) return 'Please upload a PDF file only.';
  if (file.size > 10 * 1024 * 1024) return 'PDF size must be 10 MB or less.';
  return '';
}
export const PHD_FILE_ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp';
export const PHD_MAX_FILE_BYTES = 10 * 1024 * 1024;
export function phdFileProblem(file) {
  if (!file) return '';
  if (!/\.(pdf|jpe?g|png|webp)$/i.test(file.name || '')) return 'Upload a PDF or a photo (JPG, PNG)';
  if (file.size > PHD_MAX_FILE_BYTES) return 'The file must be 10 MB or less';
  return '';
}

// a money box takes digits only (a plain box: no up/down arrows, the mouse wheel does not change it)
export const digitsOnly = v => String(v ?? '').replace(/\D/g, '').slice(0, 9);
export const rupee = n => `₹${(Number(n) || 0).toLocaleString('en-IN')}`;
export const phdDate = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

// ── a payment the centre enters ──
export const EMPTY_PHD_PAYMENT = {
  amount: '', mode: '', utrRef: '', paidAt: '', bankName: '', accountHolder: '', accountNumber: '', ifscCode: '',
  paidToAccount: '', note: '', screenshot: null,
};

// what is missing in a payment the centre is entering ('' when it can be saved)
// hasBanks: Admin has added at least one PhD bank (every PhD payment names the PhD bank it was paid into)
export function phdPaymentProblem(p, hasBanks) {
  if (!(Number(p.amount) > 0)) return 'Payment: enter the amount';
  if (!p.mode) return 'Payment: choose the payment mode';
  if (!String(p.utrRef || '').trim()) return 'Payment: enter the UTR / reference number';
  if (!hasBanks) return 'No PhD bank is set up yet. Ask Admin to add one in PhD Settings, then add the payment.';
  if (!p.paidToAccount) return 'Payment: choose the PhD bank it was paid to';
  if (!p.screenshot) return 'Payment: upload the payment screenshot';
  return phdFileProblem(p.screenshot);
}
// the payment as the server takes it (the screenshot travels beside it, as a file)
export function phdPaymentData(p) {
  const { screenshot: _file, ...rest } = p;
  return { ...rest, amount: Number(p.amount) || 0, utrRef: String(p.utrRef || '').trim() };
}
