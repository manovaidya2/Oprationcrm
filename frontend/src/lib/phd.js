// PhD admissions (a separate flow from the regular admissions): the lists and small helpers its screens share.

// PhD Work: one optional add-on with ONE fee. The centre ticks what it wants; "Other" carries a typed name.
// The same list is on the server (backend/src/utils/phdWork.js) — keep both alike.
export const PHD_WORK_ITEMS = [
  { key: 'guide', label: 'Guide' },
  { key: 'topic', label: 'Topic' },
  { key: 'synopsis', label: 'Synopsis' },
  { key: 'thesis', label: 'Thesis' },
  { key: 'plagiarism_report', label: 'Plagiarism report' },
  { key: 'ai_report', label: 'AI report' },
  { key: 'research_papers', label: '2 Research paper publications (1 national and 1 international)' },
  { key: 'orcid', label: 'Research ORCID iD' },
  { key: 'progress_report', label: 'Research progress periodic report' },
  { key: 'seminar_certificate', label: 'Seminar certificate' },
  { key: 'shodhganga', label: 'Shodhganga' },
  { key: 'other', label: 'Other' },
];
export const EMPTY_PHD_WORK = { selected: false, items: [], otherName: '', fee: '' };

// the ticked works as names; Other shows the name the centre typed
export function phdWorkNames(work) {
  return (work?.items || []).map(key => {
    if (key === 'other') return work.otherName ? `Other: ${work.otherName}` : 'Other';
    return PHD_WORK_ITEMS.find(i => i.key === key)?.label || key;
  });
}

// what is missing in a PhD Work that is switched on ('' when complete)
export function phdWorkProblem(work) {
  if (!work?.selected) return '';
  if (!(work.items || []).length) return 'PhD Work: tick at least one work';
  if (work.items.includes('other') && !String(work.otherName || '').trim()) return 'PhD Work: write the name of the other work';
  if (!(Number(work.fee) > 0)) return 'PhD Work: enter its fee';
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

// the form is with the centre: it can still be changed
export const PHD_CENTRE_EDITABLE = ['Draft', 'Changes_Requested'];

// The road of a PhD admission, as the centre sees it. `at` = the step it is on now (0-based); everything before is done.
export const PHD_STEPS = ['Submitted', 'PhD Coordinator', 'PhD Accountant', 'University', 'Enrolled'];
const STEP_AT = { Draft: 0, Changes_Requested: 0, Submitted: 1, With_Accountant: 2, On_Hold: 2, Sent_To_University: 3, Enrolled: 5 };
export const phdStepAt = status => (status in STEP_AT ? STEP_AT[status] : -1);

// The work and payment timeline (made by the PhD Coordinator once the admission is sent to the PhD Accountant):
// always 4 phases of the same number of days; 5 days after the last phase an unpaid admission is cancelled automatically.
export const PHD_TIMELINE_STATUSES = ['With_Accountant', 'On_Hold', 'Sent_To_University', 'Enrolled'];
// a date as a date box wants it (YYYY-MM-DD), in India time
export const phdDayInput = d => (d ? new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : '');
// the dates the server will make from a start date (YYYY-MM-DD) and the days in a phase, to show while the form is filled
export function phdPhaseDates(start, days) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(start || '');
  const n = Number(days);
  if (!m || !Number.isInteger(n) || n < 1) return null;
  const at = offset => new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + offset);
  return { phases: [0, 1, 2, 3].map(i => ({ start: at(i * n), end: at((i + 1) * n - 1) })), cancelOn: at(4 * n - 1 + 5) };
}

// a PhD payment, as checked by the PhD team
export const PHD_PAY_STATUS = {
  pending:  { label: 'Waiting for check', color: 'bg-amber-100 text-amber-800' },
  verified: { label: 'Verified',          color: 'bg-emerald-100 text-emerald-700' },
  rejected: { label: 'Rejected',          color: 'bg-red-50 text-red-600' },
};

// ── the PhD Accountant's pages ──
// a payment can be checked once the coordinator sent the admission on (money that came is counted after a cancel too)
export const PHD_PAYMENT_CHECK_STATUSES = [...PHD_TIMELINE_STATUSES, 'Cancelled'];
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
      ['Phone', t(s.phone)], ['Email', t(s.email)], ['Address', t(s.address)], ['City', t(s.city)], ['State', t(s.state)], ['PIN code', t(s.pinCode)],
    ] },
    { title: 'PhD', rows: [
      ['University', t(s.university?.name || s.universityName)], ['PhD subject', t(s.subject)], ['Session', t(s.session)], ['Mode', t(s.studyMode)],
    ] },
  ];
}
export const phdEmptyDetails = s => phdDetailGroups(s).reduce((n, g) => n + g.rows.filter(([, v]) => !v).length, 0);

// PhD-team logins (made in Admin → PhD Settings)
export const PHD_ROLES = [
  { value: 'PhdCoordinator', label: 'PhD Coordinator', about: 'Checks the PhD admissions of every centre, sends them to the PhD Accountant and makes the timeline' },
  { value: 'PhdAccountant',  label: 'PhD Accountant',  about: 'Checks every PhD payment and the details, then approves for the university, holds, sends back or cancels' },
];
export const phdRoleLabel = role => PHD_ROLES.find(r => r.value === role)?.label || role;

export const PHD_QUAL_EXAMS = ['10th', '12th', 'Graduation', 'Post-graduation', 'Entrance / NET'];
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
