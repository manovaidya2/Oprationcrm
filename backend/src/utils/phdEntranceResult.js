const { randomInt } = require('node:crypto');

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

function admissionOffer(s, letter) {
  const date = ist(s.entranceResult.date);
  date.setUTCDate(date.getUTCDate() + 8);
  while ([0, 6].includes(date.getUTCDay())) date.setUTCDate(date.getUTCDate() + 1);
  const number = String(s.entranceResult.number).padStart(4, '0');
  return {
    date: date.toISOString().slice(0, 10).split('-').reverse().join('/'),
    ref: `Ph.D/${date.getUTCFullYear()}/${number}`,
    name: letter.name, childOf: letter.childOf, subject: letter.subject,
    address: [s.address, s.city, s.state, s.pinCode].filter(Boolean).join(', '),
  };
}

function entranceResultView(s) {
  const letter = entranceLetter(s);
  if (!letter) return undefined;
  const { marks, date, savedBy, savedAt } = s.entranceResult;
  return { marks, date: ist(date).toISOString().slice(0, 10), savedBy, savedAt, letter, offer: admissionOffer(s, letter) };
}

module.exports = { FIRST_NUMBER, MAX_MARKS, ENTRANCE_PASS, generateEntranceResult, nameCase, entranceLetter, entranceResultView };
