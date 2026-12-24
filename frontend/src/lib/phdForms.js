import { createContext, useContext } from 'react';

// The two forms of a PhD admission (Application Form, Entrance Exam Form): their choices, texts and small helpers.
// The server decides what is still missing (backend/src/utils/phdForms.js); the choices here must be the same as there.
export const PHD_LEVELS = ['Ph.D.', 'PG', 'UG', 'PG Diploma', 'Diploma', 'Certificate'];
export const PHD_CATEGORIES = [['General', 'GEN'], ['OBC', 'OBC'], ['SC', 'SC'], ['ST', 'ST'], ['Minority', 'MIN']];
export const PHD_NATIONALITY = ['Indian', 'Foreign'];
export const PHD_SOCIAL = ['ST', 'SC', 'OBC', 'General'];
export const PHD_EXAMS = [['10th', '10th / Matric'], ['12th', '12th / Inter'], ['Graduation', 'Graduation'], ['Post-graduation', 'Post-Graduation'], ['Any other', 'Any Other']];
export const PHD_ACADEMICS = ['UG', 'PG', 'M.Phil./MS', 'Others'];
export const PHD_FROM_EXAM = { UG: 2, PG: 3 };   // the row of the Application Form's table it comes from
export const PHD_STUDY = ['Full Time', 'Part Time', 'Distance', 'Weekend'];
export const PHD_JOB_NATURE = ['Regular', 'Temporary', 'Contract'];
export const PHD_EMPLOYMENT_NATURE = ['Regular', 'Contract', 'Part time', 'Temporary', 'Trainee'];
export const PHD_IMAGES = ['photo', 'studentSignature', 'guardianSignature'];

export const PAPER_UNIVERSITY = {
  name: 'North East Christian University',
  act: '(Established under the North East Christian University Act 2012 and U/S 2 (f) of UGC Act 1956.)',
  address: 'Burma Camp East Block, Dimapur- 797112 : Nagaland',
};
export const APPLICATION_DECLARATION = [
  'That I have carefully gone through the above application form relating to admission and other particulars and filled in the same by myself without being influenced by any Person/s.',
  'That particulars provided by me are true and correct to the best of my Knowledge, belief and information.',
  'That my Registration may be withdrawn anytime by the University, in the event of my failure to submit the original Migration form/Transfer certificate from the Board/University that I have last attended within the time as stipulated by the University.',
  'That I shall not indulge in any act of Ragging and shall hold the dignity of my fellow female students in particular and all the elders & women in general in the University campus in high esteem.',
  'That I, without recourse to any other means, shall apply for the necessary verification of my academic credentials which may include certificates, marksheets, Degrees, Diplomas etc. that I shall acquire from this University during my period of studies or thereafter, any time, if needed, by submitting my application in prescribed format for the same with requisite fee to be payable for the said purpose at such time.',
];
export const guardianDeclaration = ward => ['I hereby declare that my ward ', ward, ' will not indulge in any act of ragging and shall not cause or cause to do such act/s that may disturb the dignity of any person/s in the campus. Rules and regulations of the university will be binding on my ward and me.'];
// as printed on the university's paper (it names AMET there)
export const ENTRANCE_DECLARATION = 'I hereby declare that the particulars given above are true, correct and complete to the best of my knowledge and belief. I am aware and agree that in case of wrong / misleading information it may lead to cancellation of my registration at any time and I may be subjected to disciplinary / legal action as required. I also declare that I have read and accept the entire PhD Regulations of AMET which may be revised from time to time and I shall abide by the same.';

// ── the form's data, as the screen holds it ──
const FIELDS = ['name', 'fatherName', 'motherName', 'gender', 'category', 'aadharNumber', 'phone', 'email', 'address', 'pinCode', 'subject', 'session'];
const APPLICATION = ['courseCode', 'level', 'fatherOccupation', 'fatherEmail', 'fatherPhone', 'motherOccupation', 'motherEmail', 'motherPhone', 'religion', 'domicile', 'domicileState', 'nationality'];
const ENTRANCE = ['faculty', 'socialStatus', 'country', 'passportNo', 'voterId', 'drivingLicence', 'pan', 'maritalStatus', 'mobile2', 'emailOfficial', 'permanentAddress', 'publications', 'majorArea', 'place'];
const EMPLOYMENT = ['employer', 'designation', 'nature', 'since', 'totalYears'];
export const EMPTY_EXPERIENCE = { organization: '', designation: '', from: '', to: '', nature: '' };

const pick = (keys, from) => Object.fromEntries(keys.map(k => [k, from?.[k] ?? '']));
const dayOf = d => { if (!d) return ''; const x = new Date(d); return Number.isNaN(x.getTime()) ? '' : x.toISOString().slice(0, 10); };
export const todayInput = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export function phdFormData(s) {
  const a = s?.applicationForm; const e = s?.entranceForm;
  return {
    ...pick(FIELDS, s),
    dob: dayOf(s?.dob),
    universityId: String(s?.university?._id || s?.university || ''),
    admissionFee: s?.admissionFee ? String(s.admissionFee) : '',
    applicationForm: {
      ...pick(APPLICATION, a),
      level: a?.level || PHD_LEVELS[0],
      nationality: !a?.nationality || isIndianText(a.nationality) ? 'Indian' : 'Foreign',
      exams: PHD_EXAMS.map(([exam]) => ({ exam, ...pick(['board', 'subject', 'obtained', 'full', 'remarks'], (a?.exams || []).find(x => x.exam === exam)) })),
    },
    entranceForm: {
      ...pick(ENTRANCE, e),
      permanentSame: !!e?.permanentSame,
      agreed: !!e?.agreed,
      date: dayOf(e?.date),
      academics: PHD_ACADEMICS.map(level => ({ level, ...pick(['degree', 'discipline', 'mode', 'university', 'passed', 'percent', 'division'], (e?.academics || []).find(x => x.level === level)) })),
      experience: (e?.experience || []).map(x => pick(Object.keys(EMPTY_EXPERIENCE), x)),
      employment: pick(EMPLOYMENT, e?.employment),
    },
  };
}
export const phdFormImages = s => Object.fromEntries(PHD_IMAGES.map(k => [k, s?.[k] || '']));

// ── small sums ──
export const isIndianText = v => /^(indian?|bharatiya)$/i.test(String(v || '').trim());
export function ageOn(dob, on) {
  if (!dob) return '';
  const a = new Date(dob); const b = on ? new Date(on) : new Date();
  const n = b.getFullYear() - a.getFullYear() - (b.getMonth() < a.getMonth() || (b.getMonth() === a.getMonth() && b.getDate() < a.getDate()) ? 1 : 0);
  return n >= 0 && n < 130 ? n : '';
}
export const examPercent = x => { const got = Number(x?.obtained), full = Number(x?.full); return got > 0 && full > 0 && got <= full ? String(Math.round((got / full) * 10000) / 100) : ''; };
// "3 yr 4 mo" between two months (YYYY-MM); no "to" = till now
export function experienceTotal(from, to) {
  if (!/^\d{4}-\d{2}$/.test(from || '')) return '';
  const end = /^\d{4}-\d{2}$/.test(to || '') ? to : todayInput().slice(0, 7);
  const months = (Number(end.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(end.slice(5)) - Number(from.slice(5)) + 1;
  if (months < 1) return '';
  return [Math.floor(months / 12) ? `${Math.floor(months / 12)} yr` : '', months % 12 ? `${months % 12} mo` : ''].filter(Boolean).join(' ');
}
export const monthText = v => (/^\d{4}-\d{2}$/.test(v || '') ? new Date(Number(v.slice(0, 4)), Number(v.slice(5)) - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : v || '');

export function phdImageProblem(file) {
  if (!file) return '';
  if (!/\.(jpe?g|png|webp)$/i.test(file.name || '')) return 'Upload a JPG or PNG image';
  if (file.size > 5 * 1024 * 1024) return 'The image must be 5 MB or less';
  return '';
}

// ── reading and writing one field by its path, e.g. "applicationForm.exams.2.board" ──
export const getAt = (data, path) => path.split('.').reduce((o, k) => (o === undefined || o === null ? undefined : o[k]), data);
export function setAt(data, path, value) {
  const [key, ...rest] = path.split('.');
  const next = Array.isArray(data) ? [...data] : { ...data };
  next[key] = rest.length ? setAt(data?.[key] ?? {}, rest.join('.'), value) : value;
  return next;
}
export const paperId = path => `pf-${path.replace(/\./g, '-')}`;

// What a form sheet gives its fields: { data, set(path, value), marks (Set of paths still to fill), images, pickImage, readOnly }
export const PaperContext = createContext(null);
export const usePaper = () => useContext(PaperContext);
