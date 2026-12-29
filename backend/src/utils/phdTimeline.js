// The timelines of a PhD scholar, made by the PhD Coordinator BEFORE he sends the admission / the Research Work request to
// the PhD Accountant: neither can be sent on without its timeline. They can still be changed later.
// A timeline is only phases with their dates: it says in which phase the scholar is today. Documents and money are NOT tied
// to a phase; what is taken from and given to the scholar is ticked in PhD Inventory (phdInventory.controller.js).
//  - the admission: 4 phases. The days in a phase are chosen for each scholar (10, 15, 20 …), the same for all its phases.
//    5 days after the last phase ends the admission is cancelled automatically if the fee is not complete
//    (4 phases x 15 days = day 60, cancelled on day 65)
//  - the Research Work: 2 phases of its own, apart from the admission. It never cancels the admission.
// Days are counted in IST, like the regular admission timeline.
const PHD_PHASES = 4;
const PHD_WORK_PHASES = 2;
const PHD_CANCEL_AFTER_DAYS = 5;
const PHD_PHASE_DAYS_MAX = 180;
// the stages from "sent to the PhD Accountant" onwards (a student)
const PHD_TIMELINE_STATUSES = ['With_Accountant', 'On_Hold', 'Sent_To_University', 'Enrolled'];
// the stages in which a timeline can be made or changed: also while the admission waits for the coordinator's check
const PHD_MAKE_TIMELINE = ['Submitted', ...PHD_TIMELINE_STATUSES];

const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 86400000;
const istDay = d => Math.floor((new Date(d).getTime() + IST_OFFSET_MS) / DAY_MS);
const dayStart = n => new Date(n * DAY_MS - IST_OFFSET_MS);   // midnight (IST) of day number n

const fail = message => Object.assign(new Error(message), { status: 400 });

// 'YYYY-MM-DD' (or a date) → IST day number
function parseDay(value) {
  const text = String(value ?? '').trim();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T00:00:00+05:30`) : new Date(text);
  return text && !Number.isNaN(d.getTime()) ? istDay(d) : null;
}

// what is saved on the scholar, from the start date and the days in a phase
// work: the Research Work timeline (left out: the admission's)
function buildPhdTimeline(input, { work = false } = {}) {
  const start = parseDay(input?.startDate);
  if (start === null) throw fail('Choose the start date of the timeline');
  const days = Number(input?.phaseDays);
  if (!Number.isInteger(days) || days < 1 || days > PHD_PHASE_DAYS_MAX) throw fail(`Days in a phase must be between 1 and ${PHD_PHASE_DAYS_MAX}`);
  const count = work ? PHD_WORK_PHASES : PHD_PHASES;
  const phases = Array.from({ length: count }, (_, i) => ({
    no: i + 1,
    startDate: dayStart(start + i * days),
    endDate: dayStart(start + (i + 1) * days - 1),   // the last day of the phase
  }));
  const built = { startDate: dayStart(start), phaseDays: days, phases };
  return work ? built : { ...built, cancelOn: dayStart(start + count * days - 1 + PHD_CANCEL_AFTER_DAYS) };
}

// where the timeline stands today: phase 0 = not started, 1 … n = in that phase; over = all its phases have ended (phase n + 1)
function phdTimelineNow(timeline, now = new Date()) {
  if (!timeline?.startDate || !timeline.phases?.length) return null;
  const today = istDay(now);
  const current = timeline.phases.find(p => today >= istDay(p.startDate) && today <= istDay(p.endDate));
  const phase = current ? current.no : today < istDay(timeline.startDate) ? 0 : timeline.phases.length + 1;
  return {
    phase,
    over: phase > timeline.phases.length,
    // days left in the running phase, today counted; before the start: days until it starts
    daysLeft: current ? istDay(current.endDate) - today + 1 : phase === 0 ? istDay(timeline.startDate) - today : 0,
    cancelInDays: timeline.cancelOn ? istDay(timeline.cancelOn) - today : null,   // 0 or less = the cancel day is here; a Research Work timeline has none
  };
}

// both timelines of a scholar as the pages get them, with where each stands today
function phdTimelines(scholar) {
  const { timeline, workTimeline: saved } = scholar;
  // a Research Work timeline saved while it still had 4 phases is read as 2
  const workTimeline = saved?.phases ? { ...saved, phases: saved.phases.slice(0, PHD_WORK_PHASES) } : saved;
  return { timeline, workTimeline, timelineNow: phdTimelineNow(timeline), workTimelineNow: phdTimelineNow(workTimeline) };
}

module.exports = { PHD_PHASES, PHD_WORK_PHASES, PHD_CANCEL_AFTER_DAYS, PHD_TIMELINE_STATUSES, PHD_MAKE_TIMELINE, buildPhdTimeline, phdTimelineNow, phdTimelines, istDay };
