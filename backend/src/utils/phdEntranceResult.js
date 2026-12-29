const { randomInt } = require('node:crypto');
const { phdChecksView } = require('./phdChecks');

const { phdSchedule, previousSchedule } = require('./phdSessions');
const { plainTopic, phdConfirmed } = require('./phdTopics');

const FIRST_NUMBER = 1034;
const MAX_MARKS = 100;
const ENTRANCE_PASS = 50;
const IST_OFFSET_MS = 330 * 60 * 1000;

const fail = message => Object.assign(new Error(message), { status: 400 });
const ist = d => new Date(new Date(d).getTime() + IST_OFFSET_MS);   // read it with the getUTC… methods

function generateEntranceResult(session) {
  const schedule = phdSchedule(session);
  if (!schedule) throw fail('Select a listed PhD session before generating the result');
  return { marks: randomInt(60, 71), date: new Date(schedule.entrance + 'T00:00:00+05:30'), dateOverride: false, scheduleVersion: 2 };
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

function admissionOffer(s, letter, schedule) {
  const edits = s.entranceResult.offerEdits || {};
  const dates = schedule ? [new Date(schedule.offer)] : letterDates(ist(s.entranceResult.date));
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

function registrationLetter(s, offer, schedule) {
  const edits = s.entranceResult.registrationEdits || {};
  const base = new Date(offer.isoDate);
  const dates = schedule?.registration ? [new Date(schedule.registration)] : letterDates(base, true);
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

function courseMarksView(registration, saved, schedule) {
  if (saved?.savedAt) return saved;
  const base = registration.date.split('/').reverse().join('-');
  const coursework = schedule?.marksheet;
  const start = schedule?.courseworkStart ? new Date(schedule.courseworkStart) : addMonths(base, 1);
  const issued = coursework ? new Date(coursework) : addMonths(base, 10);
  while (!coursework && [0, 6].includes(issued.getUTCDay())) issued.setUTCDate(issued.getUTCDate() + 1);
  const iso = date => date.toISOString().slice(0, 10);
  const { name, childOf, faculty, subject, enrollmentNumber } = registration;
  return {
    name: name.replace(/^(?:Mr|Mrs|Ms|Dr)\.\s+/i, ''), childOf, faculty, subject, enrollmentNumber,
    start: iso(start), end: schedule?.courseworkEnd || iso(new Date(Math.min(+addMonths(start, 8), +issued))), issued: iso(issued), savedAt: null,
  };
}

// The Course Work Completion Certificate. It is made from the marksheet once the PhD Accountant verified it with the
// result Pass (null before that): the scholar, the credits and the CGPA are the marksheet's, the registration date is the
// registration letter's. Use the scheduled coursework day unless the accountant corrected it or issued marks later.
const COURSE_CREDITS = [4, 4, 2, 2];   // of a row that has none, as the marksheet prints them (frontend lib/phdCourseMarks.js)
function courseCertificateView(s, registration, marks, coursework) {
  if (!marks?.verifiedAt || marks.result !== 'Pass' || marks.scores?.length !== 4) return null;
  const edits = s.entranceResult.certificateEdits || {};
  const fixed = edits.date || (coursework >= marks.issued && coursework);
  const day = new Date(fixed || +new Date(marks.issued) + 7 * 86400000);
  if (!fixed) while ([0, 6].includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate() + 1);
  const isoDate = day.toISOString().slice(0, 10);
  const suffix = String(marks.enrollmentNumber || '').match(/\d{4}$/)?.[0];
  const year = String(s.session || '').match(/\b(20\d{2})\b/)?.[1];
  const title = registration.name.match(/^(?:Mr|Mrs|Ms|Dr)\.\s+/i)?.[0] || '';
  // the same sums as the marksheet
  const hundredths = marks.scores.reduce((n, x) => n + Math.round(Number((Number(x.external) + Number(x.internal)).toFixed(2)) * 100), 0);
  const credits = marks.scores.reduce((n, x, i) => n + (x.credits ?? COURSE_CREDITS[i]), 0);
  return {
    date: isoDate.split('-').reverse().join('/'), isoDate, minDate: marks.issued,
    ref: suffix ? `NECU/Ph.D./CW/${isoDate.slice(0, 4)}/${suffix}` : '',
    name: edits.name ?? title + marks.name, scholarName: edits.scholarName ?? marks.name, enrollmentNumber: marks.enrollmentNumber,
    faculty: (edits.faculty ?? marks.faculty ?? '').replace(/^faculty\s+of\s+/i, ''), subject: edits.subject ?? marks.subject,
    session: edits.session ?? (year ? `${year} - ${Number(year) + 1}` : String(s.session || '')),
    registrationDate: edits.registrationDate ?? registration.date,
    credits: Number(credits.toFixed(2)), cgpa: (Math.round(hundredths / 40) / 100).toFixed(2),
    savedAt: edits.savedAt ?? null,
  };
}

// The Ph.D. Guide / Supervisor Allotment Letter. The scholar is the registration letter's (the faculty is what the PhD
// Coordinator filled). The supervisor: the name is the guide the TF Panel confirmed (empty before that), the designation is
// Assistant Professor, the department is the scholar's faculty. The date is the session's "Guide Allotment Letter" date of
// the university's date sheet (also for a record whose earlier letters keep their old dates; not when it falls before the registration). The PhD Accountant can
// correct each of them ('' date: the date sheet gives none, the accountant sets it). Still empty: phdCheckMissing.
const GUIDE_DESIGNATION = 'Assistant Professor';
function guideAllotmentView(s, registration) {
  const g = s.entranceResult.guideAllotment || {};
  const minDate = registration.date.split('/').reverse().join('-');
  const listed = phdSchedule(s.session)?.guideAllotment;
  const faculty = (g.faculty ?? registration.faculty ?? '').replace(/^faculty\s+of\s+/i, '');
  const isoDate = g.date || (listed >= minDate ? listed : '');
  const suffix = registration.enrollmentNumber.match(/\d{4}$/)?.[0];
  return {
    date: isoDate.split('-').reverse().join('/'), isoDate, minDate,
    ref: suffix && isoDate ? `NECU/Ph.D./${isoDate.slice(0, 4)}/${suffix}` : '',
    name: g.name ?? registration.name, enrollmentNumber: registration.enrollmentNumber,
    faculty, supervisorName: g.supervisorName ?? phdConfirmed(s).guide, designation: g.designation ?? GUIDE_DESIGNATION, department: g.department ?? faculty,
    savedAt: g.savedAt ?? null,
  };
}

// The Synopsis Letter (course work completion and approval of synopsis). The scholar is the registration letter's, the
// department is the subject; the topic of research is the Synopsis topic the TF Panel confirmed, before that the one PhD
// Inventory wrote (researchTopic); the supervisor is the guide allotment letter's (empty until it is there). The date is the session's "Synopsis"
// date of the university's date sheet, not when it falls before the course work marksheet. The PhD Accountant can correct each of them ('' date: the
// date sheet gives none, the accountant sets it). Still empty: phdCheckMissing.
function synopsisLetterView(s, registration, courseMarks, guide) {
  const edits = s.entranceResult.synopsisEdits || {};
  const minDate = courseMarks.issued;
  const listed = phdSchedule(s.session)?.synopsis;
  const isoDate = edits.date || (listed >= minDate ? listed : '');
  const suffix = registration.enrollmentNumber.match(/\d{4}$/)?.[0];
  return {
    date: isoDate.split('-').reverse().join('/'), isoDate, minDate,
    ref: suffix && isoDate ? `NECU/Ph.D./SL/${isoDate.slice(0, 4)}/${suffix}` : '',
    name: edits.name ?? registration.name, enrollmentNumber: registration.enrollmentNumber,
    department: edits.department ?? registration.subject ?? '',
    topic: edits.topic ?? (phdConfirmed(s).synopsis || plainTopic(s.researchTopic)),
    supervisorName: edits.supervisorName ?? guide.supervisorName,
    savedAt: edits.savedAt ?? null,
  };
}

// The approved title is the Synopsis topic the TF Panel confirmed, and the guide is the guide allotment letter's then
function rdcLetterView(s, registration, guide) {
  const edits = s.entranceResult.rdcEdits || {};
  const confirmed = phdConfirmed(s);
  const dates = phdSchedule(s.session);
  const isoDate = edits.date || dates?.rdcLetter || '';
  const meeting = edits.meeting || dates?.rdcMeeting || '';
  const suffix = registration.enrollmentNumber.match(/\d{4}$/)?.[0];
  const name = edits.name ?? registration.name;
  const fatherName = edits.fatherName ?? nameCase(s.fatherName);
  return {
    date: isoDate.split('-').reverse().join('/'), isoDate, meeting,
    ref: suffix && isoDate ? `NECU/Ph.D./RDC/${isoDate.slice(0, 4)}/${suffix}` : '',
    name, fatherName, relation: CHILD_OF[s.gender] || 'C/o',
    enrollmentNumber: registration.enrollmentNumber, faculty: edits.faculty ?? registration.faculty,
    subject: edits.subject ?? registration.subject, topic: edits.topic ?? confirmed.synopsis,
    supervisorName: edits.supervisorName ?? (confirmed.guide ? guide.supervisorName : ''),
    savedAt: edits.savedAt ?? null,
  };
}

function usesLegacyDates(s) {
  return !s.entranceResult?.scheduleVersion && (s.entranceResult?.courseMarks?.savedAt ||
    Object.values(s.deliverableChecks || {}).some(check => check?.verifiedAt));
}

// Pin the schedule before the first verification or marks save on a pre-schedule record.
function scheduleUpdate(s) {
  const schedule = phdSchedule(s.session);
  if (!schedule || s.entranceResult?.scheduleVersion || usesLegacyDates(s)) return {};
  const update = { 'entranceResult.scheduleVersion': 2 };
  if (!s.entranceResult?.dateOverride) {
    update['entranceResult.dateOverride'] = false;
    update['entranceResult.date'] = new Date(schedule.entrance + 'T00:00:00+05:30');
  }
  return update;
}

// The title is the Thesis topic the TF Panel confirmed (the thesis certificate, the viva-voce letter and the notification
// take it from here). Confirmed without a Thesis topic, it stays empty: a synopsis topic of the TF Panel is not the title of
// the thesis. For a scholar without these it is the approved title or the topic of the synopsis letter.
function preThesisView(s, rdc, synopsis) {
  const edits = s.entranceResult.preThesisEdits || {};
  const confirmed = phdConfirmed(s);
  const isoDate = edits.date || phdSchedule(s.session)?.preThesis || '';
  const suffix = rdc.enrollmentNumber.match(/\d{4}$/)?.[0];
  return {
    isoDate, date: isoDate.split('-').reverse().join('/'),
    ref: isoDate && suffix ? 'NECU/Ph.D./' + isoDate.slice(0, 4) + '/' + suffix : '',
    name: edits.name ?? rdc.name, fatherName: edits.fatherName ?? rdc.fatherName,
    relation: rdc.relation, enrollmentNumber: rdc.enrollmentNumber,
    topic: edits.topic ?? (confirmed.thesis || (confirmed.synopsis ? '' : rdc.topic || synopsis.topic)), savedAt: edits.savedAt ?? null,
  };
}

function thesisView(s, preThesis, rdc) {
  const edits = s.entranceResult.thesisEdits || {};
  const isoDate = edits.date || phdSchedule(s.session)?.thesis || '';
  const suffix = preThesis.enrollmentNumber.match(/\d{4}$/)?.[0];
  return {
    ...preThesis, isoDate, date: isoDate.split('-').reverse().join('/'),
    ref: isoDate && suffix ? 'NECU/Ph.D./THC/' + isoDate.slice(0, 4) + '/' + suffix : '',
    name: edits.name ?? preThesis.name.replace(/^(?:Mr|Mrs|Ms|Dr)\.\s+/i, ''),
    fatherName: edits.fatherName ?? preThesis.fatherName,
    topic: edits.topic ?? preThesis.topic, subject: edits.subject ?? rdc.subject,
    savedAt: edits.savedAt ?? null,
  };
}

function finalLetter(thesis, edits = {}, scheduledDate, prefix) {
  const isoDate = edits.date || scheduledDate || '';
  const suffix = thesis.enrollmentNumber.match(/\d{4}$/)?.[0];
  return {
    isoDate, date: isoDate.split('-').reverse().join('/'),
    ref: isoDate && suffix ? prefix + isoDate.slice(0, 4) + '/' + suffix : '',
    enrollmentNumber: thesis.enrollmentNumber, name: edits.name ?? thesis.name,
    topic: edits.topic ?? thesis.topic, subject: edits.subject ?? thesis.subject,
    savedAt: edits.savedAt ?? null,
  };
}

function entranceResultView(s) {
  const record = s.entranceResult;
  if (!record?.date) return undefined;
  // Before version 2, verified letters used either relative dates or the previous date sheets.
  const schedule = usesLegacyDates(s)
    ? (record.dateOverride == null ? undefined : previousSchedule(s.session))
    : phdSchedule(s.session);
  if (schedule && !record.dateOverride) {
    s = { ...s, entranceResult: { ...record, date: new Date(schedule.entrance + 'T00:00:00+05:30') } };
  }
  const letter = entranceLetter(s);
  if (!letter) return undefined;
  const { marks, date, savedBy, savedAt } = s.entranceResult;
  const offer = admissionOffer(s, letter, schedule);
  const registration = registrationLetter(s, offer, schedule);
  const courseMarks = courseMarksView(registration, record.courseMarks, schedule);
  const certificate = courseCertificateView(s, registration, record.courseMarks, schedule?.marksheet);
  const guide = guideAllotmentView(s, registration);
  const synopsis = synopsisLetterView(s, registration, courseMarks, guide);
  const rdc = rdcLetterView(s, registration, guide);
  const preThesis = preThesisView(s, rdc, synopsis);
  const thesis = thesisView(s, preThesis, rdc);
  const dates = phdSchedule(s.session);
  const viva = {
    ...finalLetter(thesis, record.vivaEdits, dates?.viva, 'NECU/Ph.D./VV/'),
    fatherName: record.vivaEdits?.fatherName ?? thesis.fatherName, relation: thesis.relation,
    faculty: record.vivaEdits?.faculty ?? rdc.faculty,
    supervisorName: record.vivaEdits?.supervisorName ?? (rdc.supervisorName || synopsis.supervisorName || ''),
  };
  const notification = {
    ...finalLetter(thesis, record.notificationEdits, dates?.notification, 'Ph.D./NL/'),
    awardDate: record.notificationEdits?.awardDate ?? '',
  };
  return { viva, notification, thesis, preThesis, rdc, scheduledMarksheet: schedule?.marksheet, marks, date: ist(date).toISOString().slice(0, 10), savedBy, savedAt, letter, offer, registration, courseMarks, certificate, guide, synopsis,
    checks: phdChecksView(s, { letter, offer, registration, courseMarks, certificate, guide, synopsis, rdc, preThesis, thesis, viva, notification }) };   // each document's verification
}

module.exports = { scheduleUpdate, FIRST_NUMBER, MAX_MARKS, ENTRANCE_PASS, generateEntranceResult, nameCase, entranceLetter, entranceResultView };
