const { randomInt } = require('node:crypto');
const { phdChecksView } = require('./phdChecks');

const FIRST_NUMBER = 1034;
const MAX_MARKS = 100;
const ENTRANCE_PASS = 50;
const IST_OFFSET_MS = 330 * 60 * 1000;

const fail = message => Object.assign(new Error(message), { status: 400 });
const ist = d => new Date(new Date(d).getTime() + IST_OFFSET_MS);   // read it with the getUTC… methods

function generateEntranceResult(session) {
  const year = String(session || '').match(/\b(20\d{2})\b/)?.[1];
  if (!year || Number(year) < 2012) throw fail('Set a valid admission session before generating the result');
  const day = randomInt(10, 14);
  return { marks: randomInt(60, 71), date: new Date(year + '-08-' + day + 'T00:00:00+05:30') };
}

// "RAHUL KUMAR SHARMA" -> "Rahul Kumar Sharma"; what is not typed all in capitals stays as it is
const SMALL = new Set(['and', 'of', 'in', 'the', 'for']);
function nameCase(value) {
  const s = String(value || '').trim().replace(/\s+/g, ' ');
  if (!s || s !== s.toUpperCase() || (!/\s/.test(s) && s.length <= 4)) return s;
  return s.toLowerCase().split(' ').map((w, i) => (i && SMALL.has(w) ? w : w.replace(/(^|[.\-/(&'])([a-z])/g, (_, a, b) => a + b.toUpperCase()))).join(' ');
}

const TITLE = s => (s.gender === 'Male' ? 'Mr.' : s.gender === 'Female' ? (s.entranceForm?.maritalStatus === 'Married' ? 'Mrs.' : 'Ms.') : '');
const CHILD_OF = { Male: 'S/o', Female: 'D/o' };

// everything that is printed on the letter; null while no result is saved
function entranceLetter(s) {
  const r = s.entranceResult;
  if (!r?.number || !r.date) return null;
  const year = ist(r.date).getUTCFullYear();
  const parent = nameCase(s.fatherName) || nameCase(s.motherName);
  const qualified = r.marks >= ENTRANCE_PASS;
  return {
    date: ist(r.date).toISOString().slice(0, 10).split('-').reverse().join('/'),
    ref: `Ph.D/${year}/${r.number}`,
    applicationNo: `${year}${r.number}`,
    name: r.name ?? [TITLE(s), nameCase(s.name)].filter(Boolean).join(' '),
    childOf: r.childOf ?? (parent ? `${CHILD_OF[s.gender] || 'C/o'} ${parent}` : ''),
    subject: r.subject ?? nameCase(s.subject),
    marks: r.marks, maxMarks: MAX_MARKS, qualified,
  };
}

function letterDates(base, registration = false) {
  const dates = [8, 9, 10].map(days => new Date(+base + days * 86400000));
  const weekdays = dates.slice(0, registration ? 3 : 2).filter(day => ![0, 6].includes(day.getUTCDay()));
  return weekdays.length ? weekdays : dates.slice(2);
}

function admissionOffer(s, letter) {
  const edits = s.entranceResult.offerEdits || {};
  const dates = letterDates(ist(s.entranceResult.date));
  const date = dates.find(d => +d - +ist(s.entranceResult.date) === edits.dayOffset * 86400000) || dates[0];
  const number = String(s.entranceResult.number).padStart(4, '0');
  return {
    date: date.toISOString().slice(0, 10).split('-').reverse().join('/'),
    ref: `Ph.D/${date.getUTCFullYear()}/${number}`,
    name: edits.name ?? letter.name, childOf: edits.childOf ?? letter.childOf, subject: edits.subject ?? letter.subject,
    address: edits.address ?? [s.address, s.city, s.state, s.pinCode].filter(Boolean).join(', '),
    isoDate: date.toISOString().slice(0, 10),
    dateOptions: dates.map(d => d.toISOString().slice(0, 10)), savedAt: edits.savedAt ?? null,
  };
}

function registrationLetter(s, offer) {
  const edits = s.entranceResult.registrationEdits || {};
  const base = new Date(offer.isoDate);
  const dates = letterDates(base, true);
  const date = dates.find(day => +day - +base === edits.dayOffset * 86400000) || dates[0];
  const enrollmentNumber = s.enrollmentNumber?.trim() || '';
  const suffix = enrollmentNumber.match(/\d{4}$/)?.[0];
  return {
    name: edits.name ?? offer.name, childOf: edits.childOf ?? offer.childOf,
    subject: edits.subject ?? offer.subject, enrollmentNumber,
    faculty: edits.faculty ?? s.entranceForm?.faculty ?? '', mode: edits.mode ?? s.registrationMode ?? '',
    ref: suffix ? `NECU/Ph.D/${date.getUTCFullYear()}/${suffix}` : '',
    date: date.toISOString().slice(0, 10).split('-').reverse().join('/'),
    dateOptions: dates.map(day => day.toISOString().slice(0, 10)), savedAt: edits.savedAt ?? null,
  };
}

function addMonths(day, months) {
  const date = new Date(day);
  const original = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + months, 1);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
  date.setUTCDate(Math.min(original, last.getUTCDate()));
  return date;
}

function courseMarksView(registration, saved) {
  if (saved?.savedAt) return saved;
  const base = registration.date.split('/').reverse().join('-');
  const start = addMonths(base, 1);
  const issued = addMonths(base, 10);
  while ([0, 6].includes(issued.getUTCDay())) issued.setUTCDate(issued.getUTCDate() + 1);
  const iso = date => date.toISOString().slice(0, 10);
  const { name, childOf, faculty, subject, enrollmentNumber } = registration;
  return {
    name: name.replace(/^(?:Mr|Mrs|Ms|Dr)\.\s+/i, ''), childOf, faculty, subject, enrollmentNumber,
    start: iso(start), end: iso(addMonths(start, 8)), issued: iso(issued), savedAt: null,
  };
}

function entranceResultView(s) {
  const letter = entranceLetter(s);
  if (!letter) return undefined;
  const { marks, date, savedBy, savedAt } = s.entranceResult;
  const offer = admissionOffer(s, letter);
  const registration = registrationLetter(s, offer);
  const courseMarks = courseMarksView(registration, s.entranceResult.courseMarks);
  return { marks, date: ist(date).toISOString().slice(0, 10), savedBy, savedAt, letter, offer, registration, courseMarks,
    checks: phdChecksView(s, { letter, offer, registration, courseMarks }) };   // each document's verification
}

module.exports = { FIRST_NUMBER, MAX_MARKS, ENTRANCE_PASS, generateEntranceResult, nameCase, entranceLetter, entranceResultView };
