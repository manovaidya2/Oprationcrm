// The work and payment timeline of a PhD scholar, made by the PhD Coordinator after the admission is sent to the PhD Accountant.
//  - always 4 phases; the days in a phase are chosen for each scholar (10, 15, 20 …), the same for all 4
//  - each phase: which documents to take from the centre and how much money
//  - 5 days after the last phase ends the admission is cancelled automatically if the fee is not complete
//    (4 phases x 15 days = day 60, cancelled on day 65)
// Days are counted in IST, like the regular admission timeline.
const PHD_PHASES = 4;
const PHD_CANCEL_AFTER_DAYS = 5;
const PHD_PHASE_DAYS_MAX = 180;
// the stages in which a timeline can be made or changed: from "sent to the PhD Accountant" onwards
const PHD_TIMELINE_STATUSES = ['With_Accountant', 'On_Hold', 'Sent_To_University', 'Enrolled'];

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

function cleanDocuments(input) {
  const list = Array.isArray(input) ? input : String(input ?? '').split(/[\n,]/);
  return [...new Set(list.map(x => String(x ?? '').trim().slice(0, 120)).filter(Boolean))].slice(0, 20);
}

// what is saved on the scholar, from what the coordinator filled
function buildPhdTimeline(input) {
  const start = parseDay(input?.startDate);
  if (start === null) throw fail('Choose the start date of the timeline');
  const days = Number(input?.phaseDays);
  if (!Number.isInteger(days) || days < 1 || days > PHD_PHASE_DAYS_MAX) throw fail(`Days in a phase must be between 1 and ${PHD_PHASE_DAYS_MAX}`);
  const given = Array.isArray(input?.phases) ? input.phases : [];
  if (given.length !== PHD_PHASES) throw fail(`The timeline has ${PHD_PHASES} phases`);
  const phases = given.map((p, i) => {
    const amount = Number(p?.amount ?? 0);
    if (!Number.isFinite(amount) || amount < 0) throw fail(`Phase ${i + 1}: enter the amount to take`);
    return {
      no: i + 1,
      startDate: dayStart(start + i * days),
      endDate: dayStart(start + (i + 1) * days - 1),   // the last day of the phase
      documents: cleanDocuments(p?.documents),
      amount: Math.round(amount),
    };
  });
  return { startDate: dayStart(start), phaseDays: days, phases, cancelOn: dayStart(start + PHD_PHASES * days - 1 + PHD_CANCEL_AFTER_DAYS) };
}

// where the timeline stands today: phase 0 = not started, 1–4 = in that phase, 5 = all phases over
function phdTimelineNow(timeline, now = new Date()) {
  if (!timeline?.startDate || !timeline.phases?.length) return null;
  const today = istDay(now);
  const cancelDay = istDay(timeline.cancelOn);
  const current = timeline.phases.find(p => today >= istDay(p.startDate) && today <= istDay(p.endDate));
  const phase = current ? current.no : today < istDay(timeline.startDate) ? 0 : PHD_PHASES + 1;
  return {
    phase,
    // days left in the running phase, today counted; before the start: days until it starts
    daysLeft: current ? istDay(current.endDate) - today + 1 : phase === 0 ? istDay(timeline.startDate) - today : 0,
    cancelInDays: cancelDay - today,   // 0 or less = the cancel day is here
  };
}

module.exports = { PHD_PHASES, PHD_CANCEL_AFTER_DAYS, PHD_TIMELINE_STATUSES, buildPhdTimeline, phdTimelineNow, istDay };
