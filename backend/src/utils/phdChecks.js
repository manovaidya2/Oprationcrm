// Verification of the deliverables that are made in the CRM (the letters and the course work marksheet).
// The PhD Coordinator sends a document to the PhD Accountant; the accountant corrects it if needed and verifies it; only a
// verified document is given to the coordinator. A letter that changes after it was verified (a correction, a new
// enrollment number, …) needs verification again: what was verified is remembered by a fingerprint of everything printed.
// The marksheet keeps its own verification of the marks (entranceResult.courseMarks.verifiedAt), which a change of the marks
// takes off; here it counts only when the accountant verified a request (a marksheet verified before that is sent and
// verified again).
const { createHash } = require('node:crypto');
const { PHD_FIXED_ITEMS } = require('./phdItems');

// deliverable key -> its part of the entranceResult view, and (for a letter) everything that is printed on it
const PARTS = {
  entrance_exam_letter:   { part: 'letter',       printed: ['date', 'ref', 'applicationNo', 'name', 'childOf', 'subject', 'marks', 'maxMarks', 'qualified'] },
  admission_offer_letter: { part: 'offer',        printed: ['date', 'ref', 'name', 'childOf', 'subject', 'address'] },
  registration_letter:    { part: 'registration', printed: ['date', 'ref', 'name', 'childOf', 'subject', 'enrollmentNumber', 'faculty', 'mode'] },
  course_work_marksheet:  { part: 'courseMarks' },
  course_work_certificate: { part: 'certificate', printed: ['date', 'ref', 'name', 'scholarName', 'enrollmentNumber', 'faculty', 'subject', 'session', 'registrationDate', 'credits', 'cgpa'] },
};
const PHD_CHECKED = Object.fromEntries(Object.entries(PARTS).map(([key, def]) => [key, { ...def, name: PHD_FIXED_ITEMS.deliverables.find(f => f.key === key).name }]));

const fingerprint = (key, content) => createHash('sha1').update(JSON.stringify([key, ...PHD_CHECKED[key].printed.map(k => content?.[k] ?? null)])).digest('hex');

// parts: { letter, offer, registration, courseMarks, certificate } as entranceResultView makes them
// -> { key: { state: 'none' | 'requested' | 'changed' | 'verified', requestedAt, requestedByName, verifiedAt, verifiedByName, hash } }
function phdChecksView(scholar, parts) {
  const out = {};
  for (const [key, def] of Object.entries(PHD_CHECKED)) {
    const saved = scholar.deliverableChecks?.[key] || {};
    const hash = def.printed ? fingerprint(key, parts[def.part]) : null;
    const verified = !!saved.verifiedAt && (def.printed ? saved.verifiedHash === hash : !!parts.courseMarks?.verifiedAt);
    const state = !saved.requestedAt ? 'none' : verified ? 'verified' : saved.verifiedAt ? 'changed' : 'requested';
    out[key] = {
      state, hash,
      requestedAt: saved.requestedAt || null, requestedByName: saved.requestedByName || '',
      verifiedAt: saved.verifiedAt || null, verifiedByName: saved.verifiedByName || '',
    };
  }
  return out;
}

// what a document still needs before it can be sent or verified
function phdCheckMissing(key, result, scholar) {
  const missing = [];
  const number = /\d{4}$/.test(String(scholar.enrollmentNumber || '').trim());
  if (key === 'registration_letter') {
    const r = result.registration;
    if (!number) missing.push('the university enrollment number (ending in four digits)');
    if (!r.faculty) missing.push('the faculty of registration');
    if (!r.mode) missing.push('the mode of registration');
    if (!r.subject) missing.push('the subject');
  }
  if (key === 'course_work_certificate' && !result.certificate) missing.push('the course work marksheet, verified by the PhD Accountant with the result Pass');
  if (key === 'course_work_marksheet' && !number) missing.push('the university enrollment number (ending in four digits)');
  return missing;
}

// The PhD Coordinator's copy of a scholar: a document that is not verified is not in it
function hideUnverified(scholar) {
  const result = scholar?.entranceResult;
  if (!result?.checks) return scholar;
  const shown = { ...result };
  for (const [key, def] of Object.entries(PHD_CHECKED)) if (result.checks[key].state !== 'verified') shown[def.part] = null;
  if (!shown.letter) { shown.marks = null; shown.date = null; }
  return { ...scholar, entranceResult: shown };
}
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
function coordinatorBody(body) {
  if (Array.isArray(body)) return body.map(x => (plain(x) ? hideUnverified(x) : x));
  if (!plain(body)) return body;
  const out = hideUnverified(body);
  for (const [k, v] of Object.entries(out)) if (Array.isArray(v) && v.some(x => plain(x) && x.entranceResult?.checks)) out[k] = v.map(x => (plain(x) ? hideUnverified(x) : x));
  return out;
}
// Express middleware for /api/phd: every answer to a PhD Coordinator goes out without the unverified documents
function phdCoordinatorAnswers(req, res, next) {
  const json = res.json.bind(res);
  res.json = body => json(req.user?.role === 'PhdCoordinator' ? coordinatorBody(body) : body);
  next();
}

module.exports = { PHD_CHECKED, phdChecksView, phdCheckMissing, hideUnverified, phdCoordinatorAnswers };
