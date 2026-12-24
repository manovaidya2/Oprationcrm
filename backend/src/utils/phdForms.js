// The two forms of a PhD admission, filled by the centre one after the other: the Application Form, then the Entrance
// Exam Form. What both ask for (name, birth date, address …) is kept once, on the scholar itself, so the second form
// always shows what the first one says. Everything only one of them asks for is in applicationForm / entranceForm.
// Every field is stored on its own: the certificates are made from them later.
const LEVELS = ['Ph.D.', 'PG', 'UG', 'PG Diploma', 'Diploma', 'Certificate'];
const CATEGORIES = ['General', 'OBC', 'SC', 'ST', 'Minority'];
const SOCIAL = ['ST', 'SC', 'OBC', 'General'];
const EXAMS = ['10th', '12th', 'Graduation', 'Post-graduation', 'Any other'];   // rows of the Application Form's table
const ACADEMICS = ['UG', 'PG', 'M.Phil./MS', 'Others'];                          // rows of the Entrance Exam Form's table
const FROM_EXAM = { UG: 'Graduation', PG: 'Post-graduation' };                  // these rows follow the Application Form
const STUDY = ['Full Time', 'Part Time', 'Distance', 'Weekend'];
const JOB_NATURE = ['Regular', 'Temporary', 'Contract'];
const EMPLOYMENT_NATURE = ['Regular', 'Contract', 'Part time', 'Temporary', 'Trainee'];
const MAX_EXPERIENCE = 15;

const str = (v, max = 120) => String(v ?? '').trim().slice(0, max);
const oneOf = (list, v) => (list.includes(v) ? v : '');
const month = v => (/^\d{4}-(0[1-9]|1[0-2])$/.test(String(v || '')) ? String(v) : '');   // YYYY-MM
const marks = v => (/^\d{1,5}(\.\d{1,2})?$/.test(str(v)) ? str(v) : '');
const day = v => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? d : undefined; };
const rowsOf = v => (Array.isArray(v) ? v : []);
const isIndian = v => /^(indian?|bharatiya)$/i.test(str(v));

// ── what the centre sent -> what is stored ──
function cleanApplicationForm(input) {
  const d = input && typeof input === 'object' ? input : {};
  const domicile = oneOf(['Nagaland', 'Other'], d.domicile);
  return {
    courseCode: str(d.courseCode, 40),
    level: oneOf(LEVELS, d.level) || LEVELS[0],
    fatherOccupation: str(d.fatherOccupation), fatherEmail: str(d.fatherEmail).toLowerCase(), fatherPhone: str(d.fatherPhone, 20),
    motherOccupation: str(d.motherOccupation), motherEmail: str(d.motherEmail).toLowerCase(), motherPhone: str(d.motherPhone, 20),
    religion: str(d.religion, 60),
    domicile,
    domicileState: domicile === 'Other' ? str(d.domicileState, 60) : domicile,
    nationality: isIndian(d.nationality) ? 'Indian' : (str(d.nationality) ? 'Foreign' : ''),   // a foreigner's country is asked in the Entrance Exam Form
    // all five rows, in the order of the paper
    exams: EXAMS.map(exam => {
      const row = rowsOf(d.exams).find(r => r?.exam === exam) || {};
      return { exam, board: str(row.board), subject: str(row.subject), obtained: marks(row.obtained), full: marks(row.full), remarks: str(row.remarks) };
    }),
  };
}

function cleanEntranceForm(input) {
  const d = input && typeof input === 'object' ? input : {};
  const job = d.employment && typeof d.employment === 'object' ? d.employment : {};
  return {
    // faculty of registration: not the centre's, the PhD Coordinator fills it later (phdCoordinator.controller.js)
    socialStatus: oneOf(SOCIAL, d.socialStatus),
    country: str(d.country, 60), passportNo: str(d.passportNo, 30).toUpperCase(),
    voterId: str(d.voterId, 30).toUpperCase(), drivingLicence: str(d.drivingLicence, 30).toUpperCase(), pan: str(d.pan, 20).toUpperCase(),
    maritalStatus: oneOf(['Single', 'Married'], d.maritalStatus),
    mobile2: str(d.mobile2, 20), emailOfficial: str(d.emailOfficial).toLowerCase(),
    permanentSame: d.permanentSame === true, permanentAddress: str(d.permanentAddress, 300),
    academics: ACADEMICS.map(level => {
      const row = rowsOf(d.academics).find(r => r?.level === level) || {};
      return { level, degree: str(row.degree, 80), discipline: str(row.discipline), mode: oneOf(STUDY, row.mode), university: str(row.university), passed: month(row.passed), percent: str(row.percent, 20), division: str(row.division, 40) };
    }),
    experience: rowsOf(d.experience).slice(0, MAX_EXPERIENCE)
      .map(r => ({ organization: str(r?.organization), designation: str(r?.designation), from: month(r?.from), to: month(r?.to), nature: oneOf(JOB_NATURE, r?.nature) }))
      .filter(r => r.organization || r.designation || r.from || r.to || r.nature),
    employment: { employer: str(job.employer, 300), designation: str(job.designation), nature: oneOf(EMPLOYMENT_NATURE, job.nature), since: month(job.since), totalYears: str(job.totalYears, 30) },
    publications: str(d.publications, 3000),
    majorArea: str(d.majorArea, 200),
    agreed: d.agreed === true,
    place: str(d.place, 80), date: day(d.date),
  };
}

function ageOn(dob, on) {
  if (!dob) return null;
  const a = new Date(dob); const b = on ? new Date(on) : new Date();
  const years = b.getFullYear() - a.getFullYear() - (b.getMonth() < a.getMonth() || (b.getMonth() === a.getMonth() && b.getDate() < a.getDate()) ? 1 : 0);
  return years >= 0 && years < 130 ? years : null;
}
const percentOf = row => { const got = Number(row?.obtained), full = Number(row?.full); return got > 0 && full > 0 && got <= full ? String(Math.round((got / full) * 10000) / 100) : ''; };

// The answers of the second form that come from the first one are written again on every save, so the two never differ.
function syncForms(scholar) {
  const a = scholar.applicationForm; const e = scholar.entranceForm;
  if (e) {
    if (SOCIAL.includes(scholar.category)) e.socialStatus = scholar.category;   // Minority: the centre chooses it
    if (isIndian(a?.nationality)) { e.country = ''; e.passportNo = ''; }
    if (e.permanentSame) e.permanentAddress = [scholar.address, scholar.pinCode].filter(Boolean).join(' - ');
    e.age = ageOn(scholar.dob, e.date) ?? undefined;
    (e.academics || []).forEach(row => {
      const exam = (a?.exams || []).find(x => x.exam === FROM_EXAM[row.level]);
      if (exam) { row.university = exam.board || ''; row.discipline = exam.subject || ''; row.percent = percentOf(exam); }
    });
  }
  // the short list the PhD team's pages show
  const list = (a?.exams || []).map(x => {
    const row = (e?.academics || []).find(r => FROM_EXAM[r.level] === x.exam);
    return { exam: x.exam, course: row?.degree || x.subject || '', board: x.board || '', year: row?.passed || '', percent: percentOf(x) };
  }).filter(r => r.course || r.board || r.percent);
  if (a?.exams?.length) scholar.qualifications = list;
}

// ── what is still to be filled: [{ key, label }], key = where the field is on the scholar ──
const digits = v => str(v, 40).replace(/\D/g, '');
const isEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str(v));

function applicationMissing(s) {
  const a = s.applicationForm || {};
  const out = []; const need = (ok, key, label) => { if (!ok) out.push({ key, label }); };
  const indian = isIndian(a.nationality);
  need(s.subject, 'subject', 'PhD subject');
  need(s.photo, 'photo', 'Photograph');
  need(s.name, 'name', "Student's name");
  need(isEmail(s.email), 'email', s.email ? 'Email (not a correct email)' : 'Email');
  need(digits(s.phone).length >= 10, 'phone', s.phone ? 'Phone number (10 digits)' : 'Phone number');
  need(s.fatherName, 'fatherName', "Father's name");
  need(s.motherName, 'motherName', "Mother's name");
  need(s.address, 'address', 'Address for correspondence');
  need(indian ? /^\d{6}$/.test(str(s.pinCode)) : s.pinCode, 'pinCode', s.pinCode ? 'PIN code (6 digits)' : 'PIN code');
  const age = ageOn(s.dob);
  need(age !== null && age >= 18, 'dob', s.dob ? 'Date of birth (the student must be 18 or older)' : 'Date of birth');
  need(s.gender, 'gender', 'Gender');
  need(CATEGORIES.includes(s.category), 'category', 'Category');
  need(a.religion, 'applicationForm.religion', 'Religion');
  need(a.domicile, 'applicationForm.domicile', 'State of domicile');
  if (a.domicile === 'Other') need(a.domicileState, 'applicationForm.domicileState', 'Name of the state');
  need(a.nationality, 'applicationForm.nationality', 'Nationality');
  if (s.aadharNumber) need(digits(s.aadharNumber).length === 12, 'aadharNumber', 'Aadhaar number (12 digits)');
  const exams = EXAMS.map(exam => (a.exams || []).find(x => x.exam === exam) || { exam });
  const started = x => !!(x.board || x.subject || x.obtained || x.full);
  exams.forEach((x, i) => {
    // 12th may be left out when "Any other" (a diploma, for example) is filled in its place
    const wanted = ['10th', 'Graduation', 'Post-graduation'].includes(x.exam) || (x.exam === '12th' && !started(exams[4])) || started(x);
    if (!wanted) return;
    const at = `applicationForm.exams.${i}`;
    need(x.board, `${at}.board`, `${x.exam}: board / university`);
    if (i > 1) need(x.subject, `${at}.subject`, `${x.exam}: subject`);
    need(x.obtained, `${at}.obtained`, `${x.exam}: obtained marks`);
    need(x.full, `${at}.full`, `${x.exam}: full marks`);
    if (x.obtained && x.full) need(percentOf(x), `${at}.obtained`, `${x.exam}: obtained marks are more than the full marks`);
  });
  need(s.studentSignature, 'studentSignature', 'Signature of the student');
  need(s.guardianSignature, 'guardianSignature', 'Signature of father / guardian');
  return out;
}

function entranceMissing(s) {
  const a = s.applicationForm || {}; const e = s.entranceForm || {};
  const out = []; const need = (ok, key, label) => { if (!ok) out.push({ key: `entranceForm.${key}`, label }); };
  if (isIndian(a.nationality)) {
    need(s.aadharNumber || e.voterId || e.drivingLicence || e.pan, 'voterId', 'One ID proof: Aadhaar, voter ID, driving licence or PAN');
  } else {
    need(e.country, 'country', 'Country');
    need(e.passportNo, 'passportNo', 'Passport number');
  }
  need(e.socialStatus, 'socialStatus', 'Social status');
  need(e.maritalStatus, 'maritalStatus', 'Marital status');
  if (e.emailOfficial) need(isEmail(e.emailOfficial), 'emailOfficial', 'Official email (not a correct email)');
  if (e.mobile2) need(digits(e.mobile2).length >= 10, 'mobile2', 'Second mobile number (10 digits)');
  need(e.permanentAddress, 'permanentAddress', 'Permanent address');
  // the table of academic qualifications may stay empty: the needed marks are in the Application Form
  (e.experience || []).forEach((r, i) => {
    need(r.organization, `experience.${i}.organization`, `Experience ${i + 1}: organization`);
    need(r.designation, `experience.${i}.designation`, `Experience ${i + 1}: designation`);
    need(r.from, `experience.${i}.from`, `Experience ${i + 1}: from`);
    if (r.from && r.to) need(r.to >= r.from, `experience.${i}.to`, `Experience ${i + 1}: "to" is before "from"`);
  });
  need(e.majorArea, 'majorArea', 'Proposed major area');
  need(e.agreed, 'agreed', 'Declaration (tick it)');
  need(e.date, 'date', 'Date');
  return out;
}

// the last step: fee and documents
function restMissing(s) {
  const out = [];
  if (!s.university) out.push({ key: 'universityId', label: 'University' });
  if (!(s.admissionFee > 0)) out.push({ key: 'admissionFee', label: 'Admission fee' });
  if (!(s.documents || []).length) out.push({ key: 'documentsPdf', label: 'Documents PDF' });
  return out;
}

function phdFormsState(s) {
  const part = missing => ({ complete: missing.length === 0, missing });
  return { application: part(applicationMissing(s)), entrance: part(entranceMissing(s)), rest: part(restMissing(s)) };
}

// '' when it may be submitted, else what is missing in words
function phdFormsProblem(s) {
  const state = phdFormsState(s);
  for (const [key, title] of [['application', 'Application Form'], ['entrance', 'Entrance Exam Form'], ['rest', 'Fee and documents']]) {
    const names = state[key].missing.map(m => m.label);
    if (names.length) return `${title} is not complete. Fill: ${names.slice(0, 4).join(', ')}${names.length > 4 ? ` and ${names.length - 4} more` : ''}`;
  }
  return '';
}

// every answer of the two forms as [name, text], to tell what a correction changed. Answers that only follow another one
// (age, the UG / PG university …) are left out.
function formAnswers(s) {
  const a = s.applicationForm || {}; const e = s.entranceForm || {}; const job = e.employment || {};
  const t = v => String(v ?? '').trim();
  const date = d => (d ? new Date(d).toISOString().slice(0, 10) : '');
  const table = (rows, keys) => (rows || []).map(r => keys(r).map(k => t(r[k])).join(' | ')).filter(line => /[^ |]/.test(line)).join('; ');
  return [
    ['PhD subject', s.subject], ['Course code', a.courseCode], ['Level of the course', a.level], ['Photograph', s.photo],
    ["Student's name", s.name], ['Email', s.email], ['Phone number', s.phone],
    ["Father's name", s.fatherName], ["Father's occupation", a.fatherOccupation], ["Father's email", a.fatherEmail], ["Father's phone", a.fatherPhone],
    ["Mother's name", s.motherName], ["Mother's occupation", a.motherOccupation], ["Mother's email", a.motherEmail], ["Mother's phone", a.motherPhone],
    ['Address', s.address], ['PIN code', s.pinCode], ['Date of birth', date(s.dob)], ['Gender', s.gender], ['Category', s.category], ['Religion', a.religion],
    ['State of domicile', a.domicileState], ['Nationality', a.nationality], ['Aadhaar number', s.aadharNumber],
    ['Examinations passed', table(a.exams, () => ['board', 'subject', 'obtained', 'full', 'remarks'])],
    ['Signature of the student', s.studentSignature], ['Signature of father / guardian', s.guardianSignature],
    ['Faculty of registration', e.faculty], ['Social status', SOCIAL.includes(s.category) ? '' : e.socialStatus], ['Country', e.country], ['Passport number', e.passportNo],
    ['Voter ID', e.voterId], ['Driving licence', e.drivingLicence], ['PAN', e.pan], ['Marital status', e.maritalStatus],
    ['Second mobile number', e.mobile2], ['Official email', e.emailOfficial], ['Permanent address', e.permanentSame ? 'Same as the address' : e.permanentAddress],
    ['Academic qualifications', table(e.academics, r => (r.level in FROM_EXAM ? ['degree', 'mode', 'passed', 'division'] : ['degree', 'discipline', 'mode', 'university', 'passed', 'percent', 'division']))],
    ['Professional experience', table(e.experience, () => ['organization', 'designation', 'from', 'to', 'nature'])],
    ['Present employment', [job.employer, job.designation, job.nature, job.since, job.totalYears].map(t).filter(Boolean).join(' | ')],
    ['Publications', e.publications], ['Proposed major area', e.majorArea], ['Declaration', e.agreed ? 'Ticked' : ''], ['Place', e.place], ['Date of the form', date(e.date)],
  ].map(([name, value]) => [name, t(value)]);
}
function formChanges(before, after) {
  return after.map(([name, to], i) => ({ name, from: before[i][1], to })).filter(c => c.from !== c.to);
}

module.exports = { formAnswers, formChanges, EXAMS, ACADEMICS, cleanApplicationForm, cleanEntranceForm, syncForms, phdFormsState, phdFormsProblem };
