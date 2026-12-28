export const courses = [
  ['CW101', 'Research Methodology', 4],
  ['CW102', 'Research Trends & Presentation', 4],
  ['CW103', 'Term Paper (Seminar, Annotated Bibliography)', 2],
  ['CW104', 'Research and Publication Ethics', 2],
];

// The grade of a subject by its total marks (out of 100), as the university's table gives it:
// 90-100 A+, 80-89 A, 70-79 B+, 60-69 B, 50-59 C+, 40-49 C. Below 40 the table has no grade ('': the accountant types it).
const GRADES = [[90, 'A+'], [80, 'A'], [70, 'B+'], [60, 'B'], [50, 'C+'], [40, 'C']];
export function courseGrade(total) {
  const marks = Number(total);
  if (total === '' || total === null || !Number.isFinite(marks) || marks > 100) return '';
  return GRADES.find(([from]) => marks >= from)?.[1] || '';
}

// Stable suggestions for the accountant's editor only. Never replace recorded scores.
export function initialCourseScores(saved, studentId) {
  function suggest(code, field, min, max) {
    let seed = 0;
    for (const char of `${studentId}/${code}/${field}`) {
      seed = (Math.imul(seed, 31) + char.charCodeAt(0)) >>> 0;
    }
    return min + ((seed ^ (seed >>> 16)) >>> 0) % (max - min + 1);
  }
  return courseSummary(saved).rows.map((summary, i) => {
    const row = { ...summary };
    delete row.total;   // worked out from the marks, not kept
    if (saved.savedAt || saved.scores?.[i]) return row;
    const external = suggest(row.code, 'external', 42, 58), internal = suggest(row.code, 'internal', 22, 25);
    return { ...row, external, internal, grade: courseGrade(external + internal) };   // the grade of those marks
  });
}

// A CGPA of 6.00 or more is a pass: the marksheet editor selects "Pass" by itself then ('' below it, or while a mark
// is missing: the accountant selects the result). The accountant can still change what is selected.
export const PASS_CGPA = 6;
export function autoCourseResult(data) {
  const cgpa = Number(courseSummary(data).cgpa);   // '—' while a mark is missing -> NaN
  return cgpa >= PASS_CGPA ? 'Pass' : '';
}

export function courseSummary(data) {
  const rows = courses.map(([defaultCode, defaultTitle, defaultCredits], index) => {
    const {
      code = defaultCode, title = defaultTitle, credits = defaultCredits,
      external = '', internal = '', grade = '',
    } = data.scores?.[index] || {};
    const complete = external !== '' && internal !== '';
    const total = complete ? Number((Number(external) + Number(internal)).toFixed(2)) : null;
    return { code, title, credits, grade, external, internal, total };
  });
  const sum = rows.reduce((n, row) => n + Math.round(row.total * 100), 0);
  const cgpa = rows.every(row => row.total !== null) ? (Math.round(sum / 40) / 100).toFixed(2) : '—';
  const suffix = data.enrollmentNumber.match(/\d{4}$/)?.[0];
  const ref = suffix && data.issued ? `NECU/Ph.D./CW/${data.issued.slice(0, 4)}/${suffix}` : '—';
  return { rows, cgpa, ref };
}
