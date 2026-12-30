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
// what a payment is for, when it is not the admission fee
export const PHD_PAY_FOR = { work: 'Research Work', report: 'Shodhganga / periodic report' };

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
// ── the topics and the guide's name, filled by the TF Panel with the Research Work. The synopsis and the thesis have ONE topic
// (key thesis); each research paper has its own ──
export const PHD_TOPICS = [['thesis', 'Synopsis and thesis topic'], ['rp1', 'RP 1 topic'], ['rp2', 'RP 2 topic']];
// one of them as it is filled ('synopsis' is the same topic as 'thesis'; once the two were filled apart: then the thesis one counts)
export const phdTopic = (student, key) => (['thesis', 'synopsis'].includes(key) ? student.topics?.thesis || student.topics?.synopsis : student.topics?.[key]) || '';
export const phdTopicsFilled = student => PHD_TOPICS.filter(([key]) => phdTopic(student, key)).length;
// what stands under the demands "Guide", "Topics" and "Research ORCID ID": { lines: [[label, text]], left: said in place of "Not received yet" }
export function phdDemandFill(student, item) {
  if (item._id === 'guide' && student.guideName) return { lines: [['', student.guideName]] };
  if (item.value) return { lines: [['', item.value]] };
  const n = item._id === 'topics' ? phdTopicsFilled(student) : 0;
  if (!n) return null;
  return { lines: PHD_TOPICS.filter(([key]) => phdTopic(student, key)).map(([key, label]) => [label, phdTopic(student, key)]), left: n < PHD_TOPICS.length ? `${n} of ${PHD_TOPICS.length} topics filled` : '' };
}
// What the letters take from the TF Panel, after it confirmed it (backend/src/utils/phdTopics.js)
const PHD_TF_LABELS = { ...Object.fromEntries(PHD_TOPICS), guide: 'Guide name' };
const PHD_LETTER_TF = {
  guide_allotment_letter: ['guide'], synopsis_letter: ['thesis', 'guide'], rdc_letter: ['thesis', 'guide'],
  pre_thesis_letter: ['thesis'], thesis_letter: ['thesis'], viva_voce_letter: ['thesis', 'guide'], notification: ['thesis'],
};
export const PHD_TF_PRINTED = {   // on which letters each of them is printed
  thesis: 'Printed on: synopsis and RDC letters, pre-thesis and thesis certificates, viva-voce letter, notification',
  rp1: 'Not on any letter', rp2: 'Not on any letter', guide: 'Printed on: guide allotment, synopsis, RDC and viva-voce letters',
};
export const phdTfConfirmed = (student, key) => (student.topicsSaved?.confirmedAt ? (key === 'guide' ? student.guideName : phdTopic(student, key)) || '' : '');
// for one letter: { have, wait } the names of what is confirmed and of what the TF Panel still has to confirm
export function phdLetterFromTf(student, itemKey) {
  const keys = PHD_LETTER_TF[itemKey] || [];
  const names = list => list.map(k => PHD_TF_LABELS[k]);
  return {
    have: names(keys.filter(k => phdTfConfirmed(student, k))),
    wait: student.workStage === 'tf' ? names(keys.filter(k => !phdTfConfirmed(student, k))) : [],
  };
}
// ── Shodhganga and the periodic report: not in every student's demands at the TF Panel. The PhD Coordinator asks for them with a
// payment, the PhD Accountant approves, then the TF Panel has them (backend/src/utils/phdReports.js) ──
export const PHD_REPORTS = [['progress_report', 'Research progress periodic report', 'Periodic report'], ['shodhganga', 'Shodhganga', 'Shodhganga']];   // key, name, short name
export const phdReportShort = name => PHD_REPORTS.find(r => r[1] === name)?.[2] || name;
export const PHD_REPORT_STAGE = {   // request.stage, from the server
  check: { label: 'With PhD Accountant', mine: 'To check',       color: 'bg-amber-100 text-amber-800' },
  back:  { label: 'Payment rejected',    mine: 'Payment rejected', color: 'bg-rose-100 text-rose-800' },
  tf:    { label: 'Sent to TF Panel',    mine: 'Sent to TF Panel', color: 'bg-violet-100 text-violet-800' },
  verified: { label: 'Verified', color: 'bg-emerald-100 text-emerald-800' },   // the same for the PhD Coordinator
};
export const phdReportNames = items => items.map(i => i.name).join(' and ');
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
// what the PhD Coordinator asked for (student.coordinatorRequests, backend/src/utils/phdItemRequests.js):
// { item, name, letter, state: 'waiting' | 'verified', changed, left, requestedAt, requestedBy, verifiedAt, verifiedBy }
export const phdAskOf = (student, item) => (student?.coordinatorRequests || []).find(r => r.item === item) || null;
// … and where such a request is on the PhD Coordinator's own pages (deliverable.request): waiting (with the PhD Accountant), ready (verified:
// to download and to send to the centre on WhatsApp), sent (marked as sent to the centre: completed). '' without a request
export const phdAskPlace = request => (!request ? '' : request.state !== 'verified' ? 'waiting' : request.sentAt ? 'sent' : 'ready');
export const PHD_ASK_PLACE = {
  waiting: { label: 'With PhD Accountant', color: 'bg-amber-100 text-amber-800' },
  ready:   { label: 'To send to centre',   color: 'bg-sky-100 text-sky-800' },
  sent:    { label: 'Completed',           color: 'bg-emerald-100 text-emerald-800' },
};
const NO_CHECK = { state: 'none' };
// Everything the PhD Accountant verifies, one line each, asked for by PhD Inventory (check), by the PhD Coordinator (ask) or by both.
// place: 'todo' | 'later' (it cannot be verified yet, ask.left says why) | 'done'; from: [{ who, at, by }]
export const phdVerifyLines = students => (students || []).flatMap(student => {
  const line = (key, name, check, ask) => {
    const waits = phdCheckWaiting(check), asked = ask?.state === 'waiting';
    // a request of the coordinator that was verified alone stands on the document too: it is said once
    const own = check.state !== 'none' && !(ask && +new Date(check.requestedAt) === +new Date(ask.requestedAt));
    const last = !ask?.verifiedAt || new Date(check.verifiedAt || 0) > new Date(ask.verifiedAt) ? [check.verifiedAt, check.verifiedByName] : [ask.verifiedAt, ask.verifiedBy];
    return {
      student, key, name, check, ask, place: waits || (asked && !ask.left) ? 'todo' : asked ? 'later' : 'done', changed: check.state === 'changed' || (asked && ask.changed),
      from: [own && { who: 'PhD Inventory', at: check.requestedAt, by: check.requestedByName }, ask && { who: 'PhD Coordinator', at: ask.requestedAt, by: ask.requestedBy }].filter(Boolean),
      verifiedAt: last[0], verifiedBy: last[1],
    };
  };
  return [
    ...PHD_CHECK_KEYS.map(key => [key, phdCheckOf(student, key) || NO_CHECK, phdAskOf(student, key)]).filter(([, check, ask]) => check.state !== 'none' || ask)
      .map(([key, check, ask]) => line(key, (student.deliverables || []).find(i => i._id === key)?.name || key, check, ask)),
    ...(student.coordinatorRequests || []).filter(r => !r.letter).map(r => line(r.item, r.name, NO_CHECK, r)),
  ];
});

// Where a Research Work request is (scholar.workStage), in the PhD team's words and in the centre's.
// The centre is not told that it is with the PhD Accountant.
// (nor with the TF Panel: the server gives a centre 'forwarded' for both)
export const PHD_WORK_STAGE = {
  check:     { label: 'To check',               centre: 'With PhD Coordinator', color: 'bg-amber-100 text-amber-800' },
  back:      { label: 'Sent back to centre',    centre: 'Sent back to you',     color: 'bg-rose-100 text-rose-800' },
  forwarded: { label: 'Sent to PhD Accountant', centre: 'Checked',              color: 'bg-emerald-100 text-emerald-800' },
  tf:        { label: 'Sent to TF Panel',       centre: 'Checked',              color: 'bg-violet-100 text-violet-800' },
  verified:  { label: 'Verified',               centre: 'Checked',              color: 'bg-emerald-100 text-emerald-800' },   // the same for the PhD Coordinator, who is not told where it goes
};
// where a request is with the TF Panel: its own tabs
export const PHD_TF_STATUS = {
  new:       { label: 'New',       color: 'bg-violet-700 text-white' },
  opened:    { label: 'Opened',    color: 'bg-slate-200 text-slate-700' },
  working:   { label: 'Working',   color: 'bg-amber-100 text-amber-800' },
  completed: { label: 'Completed', color: 'bg-emerald-100 text-emerald-800' },
};
// … and where a student's request is with the Research Work Coordinator: the tabs there. overdue is not a status of the server: its days are over (phdRwcTab)
export const PHD_RWC_DAYS = 3;   // for all of its works together, from OK on the popup (backend utils/phdTfRequest.js PHD_DAYS)
export const PHD_RWC_STATUS = {
  new:       { label: 'New',           color: 'bg-violet-700 text-white' },
  working:   { label: 'Working',       color: 'bg-amber-100 text-amber-800' },
  overdue:   { label: 'Overdue',       color: 'bg-red-100 text-red-800' },
  confirm:   { label: 'With TF Panel', color: 'bg-violet-100 text-violet-800' },
  completed: { label: 'Completed',     color: 'bg-emerald-100 text-emerald-800' },
};
export function phdRwcTab({ cancelled, work: { status, dueAt } }) {   // dueAt: only while something is to be done
  return dueAt && !cancelled && phdTimeLeft(dueAt).late ? 'overdue' : status;
}
// the time to a date and time: { late, days, hours, minutes, seconds, text }
export function phdTimeLeft(until, now = Date.now()) {
  const ms = new Date(until).getTime() - now;
  const late = ms <= 0;
  const all = Math.floor(Math.abs(ms) / 1000);
  const [days, hours, minutes, seconds] = [Math.floor(all / 86400), Math.floor(all / 3600) % 24, Math.floor(all / 60) % 60, all % 60];
  const span = days ? `${days} day${days === 1 ? '' : 's'} ${hours} h` : hours ? `${hours} h ${minutes} min` : `${minutes} min`;
  return { late, days, hours, minutes, seconds, text: late ? `Late by ${span}` : `${span} left` };
}
// what is happening with one work at the Research Work Coordinator, and since when. rwc.review: what was marked there last
export function phdRwcStep(rwc) {
  const last = rwc.steps.filter(s => s.type === rwc.review).at(-1);
  if (rwc.status === 'completed') return { label: 'Approved', at: rwc.confirmedAt, color: PHD_RWC_STATUS.completed.color };
  if (rwc.status === 'confirm') return { label: 'Sent for final approval', at: rwc.doneAt, color: 'bg-emerald-700 text-white' };
  if (rwc.review === 'whatsapp') return { label: 'Sent on WhatsApp', at: last.at, color: 'bg-emerald-100 text-emerald-800' };
  if (rwc.review === 'changes') return { label: 'Making changes', at: last.at, color: 'bg-amber-100 text-amber-800' };
  if (rwc.back) return { label: 'Sent back to be changed', at: rwc.back.at, color: 'bg-orange-100 text-orange-800' };
  if (rwc.status === 'working') return { label: 'Started work', at: rwc.startedAt, color: PHD_RWC_STATUS.working.color };
  return { label: 'Sent, not started yet', at: rwc.sentAt, color: 'bg-slate-200 text-slate-700' };
}
// the steps between the two desks: the label, who does it, and a short label for the small tags
const TF_DESK = 'TF Panel', RWC_DESK = 'Research Work Coordinator';
const RWC_STEPS = {
  sent:     ['Request sent', TF_DESK],
  seen:     [`OK pressed, ${PHD_RWC_DAYS} days started`, RWC_DESK],
  started:  ['Work started', RWC_DESK, 'Started'],
  whatsapp: ['Sent on WhatsApp', RWC_DESK, 'WhatsApp'],
  changes:  ['Making changes', RWC_DESK, 'Changes'],
  approval: ['Sent for final approval', RWC_DESK, 'For approval'],
  back:     ['Sent back to be changed', TF_DESK, 'Sent back'],
  approved: ['Verified and confirmed', TF_DESK, 'Approved'],
};
const TIMES = ['1st', '2nd', '3rd'];
// all the steps of a work so far, in their order: [{ key, type, label, short, desk, at, markedAt, by, note }]. A step that happened more
// than once says which time it was
export function phdRwcSteps(rwc) {
  const seen = {};
  return rwc.steps.map((s, i) => {
    const no = seen[s.type] = (seen[s.type] || 0) + 1;
    const [label, desk, short] = RWC_STEPS[s.type];
    const again = s.type !== 'seen' && rwc.steps.filter(x => x.type === s.type).length > 1;
    const time = TIMES[no - 1] || `${no}th`;
    return { ...s, key: `${s.type}${i}`, desk, label: again ? `${label} (${time} time)` : label, short: again ? `${short} ${time}` : short };
  });
}
// the steps of several works together, the newest first; what was done with several at once is one line. works: [{ name, rwc }]
export function phdWorkEvents(works) {
  const lines = new Map();
  for (const w of works) phdRwcSteps(w.rwc).forEach((s, no) => {
    const key = [s.label, s.at, s.markedAt, s.by, s.note].join('|');
    const line = lines.get(key);
    if (line) line.works.push(w.name);
    else lines.set(key, { ...s, key, no, works: [w.name] });
  });
  const minute = e => Math.floor(new Date(e.at) / 60000);   // a typed time has no seconds
  return [...lines.values()].sort((a, b) => minute(b) - minute(a) || b.no - a.no);
}
// ── the demands as the TF Panel works on them (work.list from the server) ──
// A step of one demand that is not finished yet: { label, at, color }; null for an empty and for a filled one
export function phdTfStep(w) {
  if (w.state === 'rwc') return phdRwcStep(w.rwc);
  if (w.state === 'publisher') return { label: 'With Publisher 1', at: w.publisher.sentAt, color: 'bg-sky-100 text-sky-800' };
  if (w.state === 'approved') return { label: 'Approved, upload the final PDF', at: w.rwc.confirmedAt, color: 'bg-emerald-100 text-emerald-800' };
  if (w.printer && !w.printer.receivedAt) return { label: 'Hard copy with Publisher 2', at: w.printer.sentAt, color: 'bg-sky-100 text-sky-800' };
  return null;
}
// what has to be there before anything goes to the Research Work Coordinator
export const phdTfReady = s => ({ topics: !!s.topicsSaved?.confirmedAt && !!s.guideName && PHD_TOPICS.every(([key]) => phdTopic(s, key)), meeting: !!s.work.meeting });
// the last time something was done on a request there
export const phdTfLast = list => Math.max(0, ...list.flatMap(w => [w.filledAt, w.publisher?.sentAt, w.publisher?.receivedAt, w.printer?.sentAt, w.printer?.receivedAt, ...(w.rwc ? w.rwc.steps.map(s => s.markedAt || s.at) : [])]).filter(Boolean).map(d => new Date(d).getTime()));
export const phdWorkPastCoordinator = scholar => ['forwarded', 'tf', 'verified'].includes(scholar.workStage);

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
  { value: 'PhdCoordinator', label: 'PhD Coordinator', about: 'Checks the PhD admissions of every centre, sends them to the PhD Accountant and makes the timeline. Asks the PhD Accountant for Shodhganga, the periodic report and the deliverables of a student' },
  { value: 'PhdAccountant',  label: 'PhD Accountant',  about: 'Checks every PhD payment and the details, then approves for the university, holds, sends back or cancels' },
  { value: 'PhdInventory',           label: 'PhD Inventory',             about: 'Keeps the PhD Inventory: ticks the demands and deliverables of every student and sends the letters to the PhD Accountant for verification' },
  { value: 'PhdDispatch',            label: 'PhD Dispatch',              about: 'Has its own panel. Its work is not decided yet, so the panel is empty' },
  { value: 'PhdResearchCoordinator', label: 'Research Work Coordinator', about: 'Gets a student\'s request from the TF Panel with the topics, guide, meeting and note, makes the synopsis, thesis, plagiarism report and AI report in 3 days, and sends each to the TF Panel for approval' },
  { value: 'PhdTf',                  label: 'TF Panel',                  about: 'Gets the Research Work requests after their payment is verified (without the money), fills the topics and guide, marks the meeting, asks the Research Work Coordinator for the synopsis, thesis, plagiarism report and AI report and approves them, does the other demands (also with the publishers), and uploads the final PDFs' },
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
export function phdFileProblem(file, mb = 10) {
  if (!file) return '';
  if (!/\.(pdf|jpe?g|png|webp)$/i.test(file.name || '')) return 'Upload a PDF or a photo (JPG, PNG)';
  if (file.size > mb * 1024 * 1024) return `The file must be ${mb} MB or less`;
  return '';
}

// a money box takes digits only (a plain box: no up/down arrows, the mouse wheel does not change it)
export const digitsOnly = v => String(v ?? '').replace(/\D/g, '').slice(0, 9);
export const rupee = n => `₹${(Number(n) || 0).toLocaleString('en-IN')}`;
export const phdDateTime = d => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—');
export const phdShortTime = d => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const phdTimeOnly = d => new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
// a date and time as a datetime-local box takes it, in the time of this computer (without one: now)
export function phdTimeInput(d) {
  const t = d ? new Date(d) : new Date();
  return new Date(t.getTime() - t.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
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
