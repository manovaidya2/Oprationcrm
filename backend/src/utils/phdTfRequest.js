// Research Work after the PhD Accountant, as the two desks get it that work on it: the TF Panel (controllers/phdTf.controller.js)
// and the Research Work Coordinator (controllers/phdResearchCoordinator.controller.js). Neither gets anything of the money
// (charge, admission fee, payments) nor the Aadhaar number: only what is written here reaches them. The Research Work
// Coordinator gets nothing of the student but the name, the subject and the topics (phdRwcView).
//
// The way of a request:
//  1. The TF Panel fills the topics and the guide, and marks the meeting.
//  2. It has the student's demands in front of it (the same list as in PhD Inventory). What is ticked there is filled
//     (phdWork.tf.works: one entry for each demand something was done with):
//      - the synopsis, thesis, plagiarism report and AI report are made by the Research Work Coordinator, and only these. The empty
//        ones of them go there together, as ONE request of the student, with a note. OK on its popup starts one countdown of 3
//        days for all of them, and the work is started once. After that each one is marked for itself: sent to the TF Panel on
//        WhatsApp, changed outside the CRM and sent again, as often as needed (with the time it happened, typed, and the time it was
//        marked); then sent for the final approval, as soon as it is done. The TF Panel approves it, or sends it back with a note
//        (into the popup again, with a new countdown from OK). All of it stays as the history of the work (rwcSteps).
//      - everything else is the TF Panel's own work. The research papers and the seminar certificate go to Publisher 1, outside the
//        CRM: only marked, with the time.
//      - the TF Panel can also upload or mark any empty one itself.
//      - Shodhganga and the periodic report are in the list only for a student they are asked for: by the PhD Coordinator, approved by the
//        PhD Accountant (utils/phdReports.js).
//     No report is uploaded between the two desks: they are on WhatsApp, here it is only marked.
//  3. The TF Panel uploads the final PDF (or a link): the demand is ticked, and the file stands on it in PhD Inventory.
//  4. The filled ones go to Publisher 2 for the hard copies: marked as sent, and as received.
const { PHD_WORK_WITH_TF } = require('./phdWork');
const { phdItemList } = require('./phdItems');
const { phdTimelines } = require('./phdTimeline');
const { PHD_REPORT_ITEMS, PHD_REPORT_TF_FIELDS, phdReportsAtTf } = require('./phdReports');
const { PHD_TOPIC_KEYS, phdTopicsOf } = require('./phdTopics');

const PHD_RWC_ITEMS = ['synopsis', 'thesis', 'plagiarism_report', 'ai_report'];   // what the Research Work Coordinator makes

const LIVE = { $nin: ['Draft', 'Cancelled'] };
const PHD_TF_SENT = { status: { $ne: 'Draft' }, ...PHD_WORK_WITH_TF };   // the TF Panel has it
// … and a work of it stands as asked (for a change of that work: 'phdWork.tf.works.$' is the one that was found)
const phdWorkWhere = (match, { live = false } = {}) => ({ ...PHD_TF_SENT, ...(live ? { status: LIVE } : {}), 'phdWork.tf.works': { $elemMatch: match } });
// for a change of several works in one go, all of them or none: each stands as match(w) says; '$[w]' in the update is each of them
const phdWorksWhere = (works, match, { live = false } = {}) => ({ ...PHD_TF_SENT, ...(live ? { status: LIVE } : {}), $and: works.map(w => ({ 'phdWork.tf.works': { $elemMatch: { item: w.item, ...match(w) } } })) });
const phdOnWorks = works => ({ arrayFilters: [{ 'w.item': { $in: works.map(w => w.item) } }] });
const RWC_TODO = { 'rwc.sentAt': { $ne: null }, 'rwc.doneAt': null };
const TF_CONFIRM = { 'rwc.doneAt': { $ne: null }, 'rwc.confirmedAt': null };
const ofRwc = { item: { $in: PHD_RWC_ITEMS } };
const PHD_RWC_SENT = phdWorkWhere({ ...ofRwc, 'rwc.sentAt': { $ne: null } });         // the student's request is with the Research Work Coordinator
const PHD_RWC_TODO = phdWorkWhere({ ...ofRwc, ...RWC_TODO }, { live: true });         // … and something of it is to be done there (new, started, or sent back)
const PHD_TF_CONFIRM = phdWorkWhere({ ...ofRwc, ...TF_CONFIRM }, { live: true });     // … and the TF Panel has something of it to approve
// the works of the request, of a scholar that is read already
const phdRwcWorks = s => PHD_RWC_ITEMS.map(item => (s.phdWork.tf.works || []).find(w => w.item === item)).filter(w => w?.rwc?.sentAt);
const phdRwcTodo = w => !w.rwc.doneAt;

// the days: a request with the Research Work Coordinator (from OK on the popup), and what is outside with Publisher 1 (2-3 days)
// and Publisher 2 (1-2 days), from the time it was sent
const PHD_DAYS = { rwc: 3, publisher: 3, printer: 2 };
const phdRwcDue = rwc => (rwc.acceptedAt ? new Date(+rwc.acceptedAt + PHD_DAYS.rwc * 86400000) : null);   // null: OK is not pressed yet

const PHD_TF_LIST = 'name phone photo subject session universityName enrollmentNumber status center workTimeline '
  + 'phdWork.selected phdWork.status phdWork.orcidId phdWork.document phdWork.appliedAt phdWork.forwardedAt phdWork.tf ' + PHD_REPORT_TF_FIELDS;
const PHD_TF_DETAIL = `${PHD_TF_LIST} fatherName motherName dob gender category email address city state pinCode registrationMode qualifications topics guideName topicsSaved applicationForm.domicileState entranceForm.faculty`;

const PHD_TF_TOPICS = PHD_TOPIC_KEYS;   // the synopsis and the thesis have one topic (utils/phdTopics.js)
const PHD_RWC_FIELDS = 'name subject status topics phdWork.tf.works';   // all that is read of a scholar for the Research Work Coordinator

// ── one work with the Research Work Coordinator: new (not started yet), working, confirm (sent for the final approval), completed (approved) ──
const phdRwcStatus = rwc => (rwc.confirmedAt ? 'completed' : rwc.doneAt ? 'confirm' : rwc.startedAt ? 'working' : 'new');
// every step of a work, in the order of its time: [{ type, at, markedAt, by, note }]. type: sent, the marks of the model, approved.
// The marks are saved in the order they were done. A typed time (whatsapp, changes) has no seconds, so within one minute the steps
// stay in that order: a change marked after the work was sent back in the same minute comes after it, not before
const minute = d => Math.floor(d / 60000);
function rwcSteps(rwc) {
  const marks = (rwc.marks || []).map(m => ({ type: m.state, at: m.at, markedAt: m.markedAt || null, by: m.byName || '', note: m.note || '' }));
  // from before all of them were kept in marks: the last one of each
  const old = [['started', rwc.startedAt, rwc.startedByName], ['approval', rwc.doneAt, rwc.doneByName], ['back', rwc.back?.at, rwc.back?.byName, rwc.back?.note]]
    .filter(([type, at]) => at && !marks.some(m => m.type === type)).map(([type, at, by, note]) => ({ type, at, markedAt: null, by: by || '', note: note || '' }));
  const done = [...marks];
  for (const o of old.sort((a, b) => a.at - b.at)) {   // … each before the first mark that was made after it
    const next = done.findIndex(m => (m.markedAt || m.at) > o.at);
    done.splice(next < 0 ? done.length : next, 0, o);
  }
  return [
    { type: 'sent', at: rwc.sentAt, markedAt: null, by: rwc.sentByName || '', note: rwc.note || '' },
    ...done.sort((a, b) => minute(a.at) - minute(b.at)),   // (the sort keeps the order of equal ones)
    ...(rwc.confirmedAt ? [{ type: 'approved', at: rwc.confirmedAt, markedAt: null, by: rwc.confirmedByName || '', note: '' }] : []),
  ];
}
// the last one the report itself went through ('sent' before the first of them)
const phdRwcLast = rwc => rwcSteps(rwc).filter(s => !['seen', 'started'].includes(s.type)).at(-1);
// while it is worked on, what was marked last: 'whatsapp' (sent to the TF Panel there), 'changes' (being changed), '' (neither, since
// it was started or sent back)
function phdRwcReview(rwc) {
  const { type } = phdRwcLast(rwc);
  return ['whatsapp', 'changes'].includes(type) ? type : '';
}
function rwcView(rwc) {
  if (!rwc?.sentAt) return null;
  return {
    status: phdRwcStatus(rwc), review: phdRwcReview(rwc),
    sentAt: rwc.sentAt, sentBy: rwc.sentByName || '', note: rwc.note || '', dueAt: phdRwcDue(rwc),
    startedAt: rwc.startedAt || null, startedBy: rwc.startedByName || '',
    steps: rwcSteps(rwc),
    doneAt: rwc.doneAt || null, doneBy: rwc.doneByName || '',
    back: rwc.back?.at ? { at: rwc.back.at, byName: rwc.back.byName || '', note: rwc.back.note || '' } : null,   // the last time it was sent back
    confirmedAt: rwc.confirmedAt || null, confirmedBy: rwc.confirmedByName || '',
  };
}
const outsideView = p => (p?.sentAt ? { sentAt: p.sentAt, sentBy: p.sentByName || '', dueAt: p.dueAt || null, receivedAt: p.receivedAt || null, receivedBy: p.receivedByName || '' } : null);

// ── the demands of the student as the TF Panel works on them ──
const AUTO = ['guide', 'topics', 'orcid_id'];                                                               // ticked from what is filled elsewhere: nobody is asked for them
const PUBLISHED = ['research_paper_indian', 'research_paper_international', 'seminar_certificate'];   // what Publisher 1 makes
// state: rwc (with the Research Work Coordinator, or to approve), publisher (with Publisher 1), approved (its final PDF is to be uploaded), filled, empty.
// canSend: where it can go now
function phdWorkList(s) {
  const works = s.phdWork.tf.works || [];
  const live = s.status !== 'Cancelled';
  const reports = phdReportsAtTf(s);
  // not asked for: not in the list (one that was worked on before this rule stays)
  const isHere = ({ _id }) => !PHD_REPORT_ITEMS.includes(_id) || reports.has(_id) || works.some(w => w.item === _id && (w.filledAt || w.printer?.sentAt));
  return phdItemList(s, 'demands').filter(isHere).map(i => {
    const item = String(i._id), auto = AUTO.includes(item);
    const w = works.find(x => x.item === item) || {};
    const byRwc = PHD_RWC_ITEMS.includes(item), rwc = byRwc ? rwcView(w.rwc) : null;
    const state = rwc && !rwc.confirmedAt ? 'rwc' : i.done ? 'filled' : w.publisher?.sentAt && !w.publisher.receivedAt ? 'publisher' : rwc ? 'approved' : 'empty';
    const canSend = !live || auto ? [] : state === 'filled' ? (w.printer?.sentAt ? [] : ['printer'])
      : state !== 'empty' ? [] : byRwc ? ['rwc'] : PUBLISHED.includes(item) ? ['publisher'] : [];
    return {
      item, name: i.name, auto, byRwc, askedAt: reports.get(item) || null, state, canSend, done: !!i.done, doneAt: i.doneAt || null, doneBy: i.doneBy?.name || '',
      file: w.file?.fileUrl ? w.file : null, link: w.link || '', filledAt: w.filledAt || null,   // filledAt: by the TF Panel (else the tick is of PhD Inventory)
      rwc, publisher: outsideView(w.publisher), printer: outsideView(w.printer),
    };
  });
}

// Where a request is with the TF Panel: new (not opened yet), opened, working (something of it was sent on or filled here),
// completed (every demand is filled, and the hard copies are sent and received)
function phdTfStatus(tf, list, cancelled) {
  if (list.some(w => w.rwc || w.publisher || w.printer || w.filledAt)) {
    const copies = list.filter(w => w.printer);
    return list.every(w => w.done && w.state === 'filled') && copies.length > 0 && copies.every(w => w.printer.receivedAt) ? 'completed' : 'working';
  }
  return tf.openedAt || cancelled ? 'opened' : 'new';   // nothing is to be done on a cancelled one: it is not a new request
}

// what the TF Panel gets of a scholar
function phdRequestView(s) {
  const { workTimeline: t, workTimelineNow } = phdTimelines(s);
  const { status, phdWork, workTimeline: _saved, demands: _demands, reportRequests: _reports, topics, guideName, topicsSaved, ...rest } = s;
  const { meeting: m } = phdWork.tf;
  return {
    ...rest,
    cancelled: status === 'Cancelled',
    topics: phdTopicsOf({ topics }), guideName: guideName || '',
    topicsSaved: topicsSaved?.at ? { at: topicsSaved.at, byName: topicsSaved.byName || '', confirmedAt: topicsSaved.confirmedAt || null } : null,
    work: {
      orcidId: phdWork.orcidId, document: phdWork.document?.fileUrl ? phdWork.document : null,
      meeting: m?.at ? { at: m.at, notes: m.notes || '', savedAt: m.savedAt, byName: m.byName || '' } : null,
    },
    workTimeline: t?.startDate ? { startDate: t.startDate, phaseDays: t.phaseDays, phases: (t.phases || []).map(p => ({ no: p.no, startDate: p.startDate, endDate: p.endDate })) } : null,
    workTimelineNow,
  };
}
// … and what the Research Work Coordinator gets: the student's name and subject, the topics, and the request with its works (the
// note of the TF Panel is on each work). The student's details are not needed there, so they are not sent: no contact, centre,
// photo, documents, ORCID iD, guide or meeting. status: new (not started), working (something of it is still to be done), confirm
// (all is sent for the final approval), completed (all is approved). dueAt: the first of what is to be done
function phdRwcView(s) {
  const works = phdRwcWorks(s).map(w => ({ item: w.item, name: w.name, ...rwcView(w.rwc) }));
  const open = works.filter(w => !w.doneAt);
  const times = (list, key) => list.map(w => w[key]).filter(Boolean).sort((a, b) => a - b);
  return {
    _id: s._id, name: s.name, subject: s.subject || '', cancelled: s.status === 'Cancelled', topics: phdTopicsOf(s),
    work: {
      works,
      status: open.length ? (open.some(w => w.startedAt) ? 'working' : 'new') : works.every(w => w.confirmedAt) ? 'completed' : 'confirm',
      dueAt: times(open, 'dueAt')[0] || null,
      ...Object.fromEntries(['sentAt', 'startedAt', 'doneAt', 'confirmedAt'].map(k => [k, times(works, k).at(-1) || null])),   // the last time of each
    },
  };
}

module.exports = {
  PHD_TF_SENT, PHD_RWC_SENT, PHD_RWC_TODO, PHD_TF_CONFIRM, phdWorkWhere, phdWorksWhere, phdOnWorks, phdRwcWorks, phdRwcTodo, PHD_DAYS, phdRwcDue, phdRwcLast,
  PHD_TF_LIST, PHD_TF_DETAIL, PHD_TF_TOPICS, PHD_RWC_FIELDS, phdWorkList, phdTfStatus, phdRwcStatus, phdRwcReview, phdRequestView, phdRwcView,
};
