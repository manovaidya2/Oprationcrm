export const courses = [
  ['CW101', 'Research Methodology', 4],
  ['CW102', 'Research Trends & Presentation', 4],
  ['CW103', 'Term Paper (Seminar, Annotated Bibliography)', 2],
  ['CW104', 'Research and Publication Ethics', 2],
];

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
