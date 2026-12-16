// The search box over a page's tabs: a row matches when any of its texts contains what was typed (any letter case;
// spaces at the ends ignored). Used by the Counselor and Accountant pages.
export const searchText = q => String(q || '').trim().toLowerCase();
export const matches = (q, ...values) => !q || values.some(v => String(v ?? '').toLowerCase().includes(q));
// what a student row is found by
export const studentFields = s => [s?.name, s?.enrollmentNumber, s?.phone, s?.center?.name, s?.courseName, s?.fatherName];
// what a document row is found by
export const docFields = d => [d?.name, d?.student?.name, d?.student?.enrollmentNumber, d?.center?.name, ...(d?.payments || []).map(p => p.utrRef)];
