// The Research Work Coordinator's side of Research Work: one request for each student, sent by the TF Panel, with the works that are
// made here (synopsis, thesis, plagiarism report, AI report), the topics and the note of the TF Panel (the whole way of a request:
// utils/phdTfRequest.js). Of the student only the name and the subject come here: the work needs the topics, not the details. A new request, and a work that is sent back, comes up in a popup; OK on
// it starts the countdown. A late one comes up at every login until all of it is done. The reports themselves go on WhatsApp:
// here it is only marked, with the time.
const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const PhdScholar = require('../models/PhdScholar');
const { audit, notifyRole } = require('../utils/helpers');
const { PHD_RWC_SENT, PHD_RWC_TODO, PHD_RWC_FIELDS, PHD_DAYS, phdWorksWhere, phdOnWorks, phdRwcWorks, phdRwcTodo, phdRwcDue, phdRwcStatus, phdRwcReview, phdRwcLast, phdRwcView } = require('../utils/phdTfRequest');

const fail = (status, message) => Object.assign(new Error(message), { status });
const WORKS = 'phdWork.tf.works';
const STALE = 'This was changed just now. Refresh and try again.';
const OK_FIRST = 'Press OK on this request in the popup first';
const namesOf = works => works.map(w => w.name).join(', ');
async function findRequest(id, fields) {
  const scholar = mongoose.isValidObjectId(id) ? await PhdScholar.findOne({ _id: id, ...PHD_RWC_SENT }).select(fields).lean() : null;
  if (!scholar) throw fail(404, 'Research Work request not found');
  return scholar;
}
// for a change: not one of a cancelled admission
async function findOpen(req) {
  const scholar = await findRequest(req.params.id, `name status ${WORKS}`);
  if (scholar.status === 'Cancelled') throw fail(400, 'The admission of this scholar is cancelled. No work is to be done on this request');
  return scholar;
}
const answer = async (req, res) => res.json(phdRwcView(await findRequest(req.params.id, PHD_RWC_FIELDS)));
const history = (scholar, user, note, at) => ({ statusHistory: { status: scholar.status, note, changedBy: user._id, role: user.role, at } });
const set = values => ({ $set: Object.fromEntries(Object.entries(values).map(([k, v]) => [`${WORKS}.$[w].rwc.${k}`, v])) });
const mark = (state, at, user, more) => ({ $push: { [`${WORKS}.$[w].rwc.marks`]: { state, at, ...more, by: user._id, byName: user.name } } });   // one more step in the history of the work
// a change of works of a request, with its line in the history: all of them or none, and only as they were read (match(w)), so that two
// clicks at once do it once. Whether it was done
async function save(req, scholar, works, match, { $push, ...change }, text, now) {
  const saved = await PhdScholar.updateOne(
    { _id: scholar._id, ...phdWorksWhere(works, w => ({ 'rwc.sentAt': w.rwc.sentAt, 'rwc.doneAt': null, ...match(w) }), { live: true }) },
    { ...change, $push: { ...$push, ...history(scholar, req.user, text, now) } }, phdOnWorks(works),
  );
  return saved.modifiedCount > 0;
}

// ── GET /api/phd/research-coordinator/requests — one for each student, the newest first ──
exports.list = asyncHandler(async (_req, res) => {
  const rows = await PhdScholar.find(PHD_RWC_SENT).select(PHD_RWC_FIELDS).lean();
  res.json(rows.map(phdRwcView).sort((a, b) => b.work.sentAt - a.work.sentAt));
});

// ── GET /api/phd/research-coordinator/requests/:id ──
exports.get = asyncHandler(answer);

// ── GET /api/phd/research-coordinator/alerts — for the popups: the requests with something to be done, and what. A work without
// dueAt: OK is not pressed on it yet (backNote: it was sent back by the TF Panel) ──
exports.alerts = asyncHandler(async (_req, res) => {
  const rows = await PhdScholar.find(PHD_RWC_TODO).select(`name subject ${WORKS}`).lean();
  res.json(rows.map(s => ({
    _id: s._id, name: s.name, subject: s.subject || '', days: PHD_DAYS.rwc,
    works: phdRwcWorks(s).filter(phdRwcTodo).map(({ item, name, rwc }) => ({
      item, name, dueAt: phdRwcDue(rwc), at: rwc.back?.at || rwc.sentAt, by: (rwc.back?.at ? rwc.back.byName : rwc.sentByName) || '', back: !!rwc.back?.at, backNote: rwc.back?.note || '',
    })),
  })));
});

// ── POST /api/phd/research-coordinator/accept { ids: ["<scholar>.<work>"] } — OK pressed on the popup: the countdown starts, for
// the works that were on it. It starts once: a second login that presses OK later does not move it ──
exports.accept = asyncHandler(async (req, res) => {
  const now = new Date();
  const chosen = new Map();   // scholar → works
  for (const [id, item] of req.body.ids.map(x => x.split('.'))) chosen.set(id, [...(chosen.get(id) || []), item]);
  for (const [id, items] of chosen) {
    const s = await PhdScholar.findOne({ _id: id, ...PHD_RWC_TODO }).select(`name status ${WORKS}`).lean();
    if (!s) continue;
    const seen = phdRwcWorks(s).filter(w => items.includes(w.item) && phdRwcTodo(w) && !w.rwc.acceptedAt);
    if (!seen.length) continue;
    const text = `${namesOf(seen)} seen by the Research Work Coordinator: ${PHD_DAYS.rwc} days to complete`;
    if (!await save(req, s, seen, () => ({ 'rwc.acceptedAt': null }), { ...set({ acceptedAt: now, acceptedBy: req.user._id }), ...mark('seen', now, req.user) }, text, now)) continue;
    await audit('phd_work_rwc_accepted', 'PhdScholar', s._id, req.user, { items: seen.map(w => w.item), dueAt: phdRwcDue({ acceptedAt: now }) }, `${text} (PhD scholar ${s.name})`);
  }
  res.json({ ok: true });
});

// ── POST /api/phd/research-coordinator/requests/:id/start — the work starts, on all of the request; the TF Panel sees when ──
exports.start = asyncHandler(async (req, res) => {
  const scholar = await findOpen(req);
  const waiting = phdRwcWorks(scholar).filter(w => phdRwcTodo(w) && !w.rwc.startedAt);
  if (!waiting.length) throw fail(400, 'The work is already started');
  const ready = waiting.filter(w => w.rwc.acceptedAt);
  if (!ready.length) throw fail(400, OK_FIRST);
  const now = new Date();
  const text = `Work started by the Research Work Coordinator: ${namesOf(ready)}`;
  const change = { ...set({ startedAt: now, startedBy: req.user._id, startedByName: req.user.name }), ...mark('started', now, req.user) };
  if (!await save(req, scholar, ready, w => ({ 'rwc.acceptedAt': w.rwc.acceptedAt, 'rwc.startedAt': null }), change, text, now)) throw fail(409, STALE);
  await audit('phd_work_rwc_started', 'PhdScholar', scholar._id, req.user, { items: ready.map(w => w.item) }, `${text} (PhD scholar ${scholar.name})`);
  await answer(req, res);
});

// One step of one work, only from what was read (two clicks at once do it once). problem(review, rwc): '' or why it cannot be
// done now; change(now): the update; text: for the history
async function step(req, { problem, change, text, action }) {
  const scholar = await findOpen(req);
  const w = phdRwcWorks(scholar).find(x => x.item === req.params.item);
  if (!w) throw fail(404, 'This work is not in the request');
  const { rwc } = w;
  if (rwc.doneAt) throw fail(400, 'This work is already sent for the final approval');
  if (!rwc.acceptedAt) throw fail(400, OK_FIRST);
  const why = phdRwcStatus(rwc) === 'new' ? 'Start the work first' : problem(phdRwcReview(rwc), rwc);
  if (why) throw fail(400, why);
  const now = new Date();
  const read = () => ({ 'rwc.acceptedAt': rwc.acceptedAt, 'rwc.marks': { $size: (rwc.marks || []).length } });
  if (!await save(req, scholar, [w], read, change(now), `${w.name}: ${text}`, now)) throw fail(409, STALE);
  await audit(action, 'PhdScholar', scholar._id, req.user, { item: w.item, dueAt: phdRwcDue(rwc), late: now > phdRwcDue(rwc) }, `${w.name}: ${text} (PhD scholar ${scholar.name})`);
  return { scholar, w };
}

const minute = d => Math.floor(d / 60000);   // the time is typed in minutes
const timeText = d => d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

// ── POST /api/phd/research-coordinator/requests/:id/works/:item/mark { state: 'whatsapp' | 'changes', at, note } ──
// The report was sent to the TF Panel on WhatsApp (again) / what the TF Panel said there is being changed. As often as it happens,
// but not the same one twice in a row.
// at: when it really happened, typed; when it is marked here is kept beside it. note (optional): what is changed
exports.mark = asyncHandler(async (req, res) => {
  const { state } = req.body, typed = new Date(req.body.at), note = (req.body.note || '').trim();
  if (typed > new Date(Date.now() + 5 * 60000)) throw fail(400, 'This date and time is still to come. Write when it happened');   // (5 minutes: the clock of the computer may be ahead)
  const at = new Date(Math.min(typed, Date.now()));   // … and then it is now: no step is later than what is done after it
  const { scholar, w } = await step(req, {
    problem: (review, rwc) => {
      // what was marked last is not marked again: after WhatsApp comes a change or the final approval, after a change WhatsApp
      if (state === review) return state === 'changes' ? 'It is already marked as making changes' : 'It is already marked as sent on WhatsApp. Mark making changes, or send it for the final approval';
      if (state === 'changes' && !(rwc.marks || []).some(m => m.state === 'whatsapp')) return 'Mark it as sent on WhatsApp first';
      const last = phdRwcLast(rwc);
      return minute(at) < minute(last.at) ? `This is before the last step (${timeText(last.at)}). Check the date and time` : '';
    },
    change: now => mark(state, at, req.user, { markedAt: now, ...(note ? { note } : {}) }),
    text: `${state === 'whatsapp' ? 'sent on WhatsApp' : 'making changes'} on ${timeText(at)}, marked by the Research Work Coordinator`, action: `phd_work_rwc_${state}`,
  });
  if (state === 'whatsapp') await notifyRole('PhdTf', { message: `${w.name} of ${scholar.name} is sent to you on WhatsApp by the Research Work Coordinator (${timeText(at)}).`, type: 'general' });
  await answer(req, res);
});

// ── POST /api/phd/research-coordinator/requests/:id/works/:item/send — this work is done, what is on WhatsApp is final: to the TF
// Panel for the final approval. The other works of the request go on ──
exports.send = asyncHandler(async (req, res) => {
  const { scholar, w } = await step(req, {
    problem: review => (review === 'whatsapp' ? '' : 'Send it on WhatsApp and mark that first'),
    change: now => ({ ...set({ doneAt: now, doneBy: req.user._id, doneByName: req.user.name }), ...mark('approval', now, req.user) }),
    text: 'sent to the TF Panel for the final approval', action: 'phd_work_rwc_done',
  });
  await notifyRole('PhdTf', { message: `${w.name} of ${scholar.name} is sent to you for the final approval. It is on WhatsApp. Open Confirm Work to approve it.`, type: 'general' });
  await answer(req, res);
});
