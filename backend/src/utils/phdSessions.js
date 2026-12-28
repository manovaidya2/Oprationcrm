const { sessions } = require('../../data/phdDates.json');
const previous = require('../../data/phdDatesPrevious.json');
const schedules = Object.entries(sessions).map(([session, dates]) => Object.freeze({ session, ...dates }));

function phdSchedule(value) {
  const session = String(value || '').trim().replace(/\s*[-\u2013\u2014/]\s*/g, '-').replace(/-(\d{2})$/, '-20$1');
  // The previous dropdown used 2020-2024 for the 2020 intake.
  const key = session === '2020-2024' ? '2020-2023' : session;
  return schedules.find(s => s.session === key || s.session.slice(0, 4) === key);
}

// Keep the original schedule for records already issued under the previous date sheets.
function previousSchedule(value) {
  const year = phdSchedule(value)?.session.slice(0, 4);
  return previous[Object.keys(previous).find(key => key.startsWith(year + '-'))];
}

module.exports = { phdSchedule, previousSchedule, schedules };
