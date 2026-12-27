// The university's PhD admissions → Excel: one row for each scholar with every field of the Application Form and the
// Entrance Exam Form (what the second form takes from the first is written once), and links to the photograph, the
// signatures and the documents. A second sheet lists the professional experience, one row for each job.
// exceljs is loaded only when downloading.
import { PHD_ACADEMICS, PHD_EXAMS, PHD_FROM_EXAM, PHD_SOCIAL, ageOn, examPercent, experienceTotal, monthText, phdFormData } from '@/lib/phdForms';
import { PHD_SCHOLAR_IMAGES, phdFileUrl, saveBlob } from '@/lib/phdScholarFiles';

const fill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const thin = { style: 'thin', color: { argb: 'FFCBD5E1' } };
const edge = { top: thin, bottom: thin, left: thin, right: thin };
const white = { bold: true, color: { argb: 'FFFFFFFF' } };
const day = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '');
const link = path => (path ? { link: phdFileUrl(path) } : '');
const isLink = v => !!v && typeof v === 'object';   // not v.link: every text has a link() of its own
const GROUPS = { admission: ['Admission', 'FF0F766E'], application: ['Application Form', 'FF35627F'], entrance: ['Entrance Exam Form', 'FF4338CA'], files: ['Photograph, signatures and documents', 'FF475569'] };

// the scholar as the forms show it: s = as saved, d = the forms' fields
function read(s) {
  const d = phdFormData(s);
  const address = [d.address, d.pinCode].filter(Boolean).join(' - ');
  // UG and PG: university, discipline and % come from the Application Form's table, as on the form
  const academics = d.entranceForm.academics.map((row, i) => {
    const exam = d.applicationForm.exams[PHD_FROM_EXAM[PHD_ACADEMICS[i]]];
    return exam ? { ...row, university: exam.board, discipline: exam.subject, percent: examPercent(exam) } : row;
  });
  const experience = d.entranceForm.experience.map(x => ({ ...x, from: monthText(x.from), to: x.to ? monthText(x.to) : 'till now', total: experienceTotal(x.from, x.to) }));
  return { s, d, a: d.applicationForm, e: d.entranceForm, address, academics, experience };
}

// [group, heading, width, value(read scholar)]
function columns() {
  const parent = (who, label) => [
    ['application', `${label}'s name`, 26, x => x.d[`${who}Name`]], ['application', `${label}'s occupation`, 20, x => x.a[`${who}Occupation`]],
    ['application', `${label}'s email`, 26, x => x.a[`${who}Email`]], ['application', `${label}'s phone no.`, 16, x => x.a[`${who}Phone`]],
  ];
  return [
    ['admission', 'Enrollment No.', 22, x => x.s.enrollmentNumber], ['admission', "Student's name", 28, x => x.d.name],
    ['admission', 'Status', 12, x => (x.s.status === 'Enrolled' ? 'Enrolled' : 'To enroll')], ['admission', 'Sent to university on', 16, x => day(x.s.sentAt)],
    ['admission', 'Enrolled on', 14, x => day(x.s.enrollment?.at)], ['admission', 'Session', 10, x => x.d.session], ['admission', 'Mode of registration', 16, x => x.s.registrationMode],

    ['application', 'Course applied: Ph.D. in', 26, x => x.d.subject], ['application', 'Course code', 14, x => x.a.courseCode], ['application', 'Level of the course', 14, x => x.a.level],
    ['application', 'Email', 28, x => x.d.email], ['application', 'Phone no.', 16, x => x.d.phone],
    ...parent('father', 'Father'), ...parent('mother', 'Mother'),
    ['application', 'Address for correspondence', 40, x => x.d.address], ['application', 'PIN code', 10, x => x.d.pinCode],
    ['application', 'Date of birth', 14, x => day(x.d.dob)], ['application', 'Gender', 10, x => x.d.gender], ['application', 'Category', 12, x => x.d.category],
    ['application', 'Religion', 14, x => x.a.religion], ['application', 'State of domicile', 18, x => (x.a.domicile === 'Other' ? x.a.domicileState : x.a.domicile)],
    ['application', 'Nationality', 12, x => x.a.nationality], ['application', 'Aadhaar no.', 18, x => x.d.aadharNumber],
    ...PHD_EXAMS.flatMap(([, label], i) => [
      ['application', `${label}: board / university`, 26, x => x.a.exams[i].board], ['application', `${label}: subject`, 20, x => x.a.exams[i].subject],
      ['application', `${label}: obtained marks`, 12, x => x.a.exams[i].obtained], ['application', `${label}: full marks`, 12, x => x.a.exams[i].full],
      ['application', `${label}: %`, 9, x => examPercent(x.a.exams[i])], ['application', `${label}: remarks`, 18, x => x.a.exams[i].remarks],
    ]),

    ['entrance', 'Faculty of registration', 26, x => x.e.faculty], ['entrance', "Age (on the form's date)", 12, x => { const age = ageOn(x.d.dob, x.e.date); return age === '' ? '' : `${age} years`; }],
    ['entrance', 'Foreign national: country', 16, x => x.e.country], ['entrance', 'Foreign national: passport no.', 18, x => x.e.passportNo],
    ['entrance', 'Social status', 12, x => (PHD_SOCIAL.includes(x.d.category) ? x.d.category : x.e.socialStatus)],
    ['entrance', 'Voter ID no.', 16, x => x.e.voterId], ['entrance', 'Driving licence no.', 18, x => x.e.drivingLicence], ['entrance', 'PAN card no.', 14, x => x.e.pan],
    ['entrance', 'Marital status', 14, x => x.e.maritalStatus], ['entrance', 'Mobile no. 2', 16, x => x.e.mobile2], ['entrance', 'Official email ID', 28, x => x.e.emailOfficial],
    ['entrance', 'Address for communication', 40, x => x.address], ['entrance', 'Permanent address', 40, x => (x.e.permanentSame ? x.address : x.e.permanentAddress)],
    ...PHD_ACADEMICS.flatMap((level, i) => [
      ['entrance', `${level}: degree`, 14, x => x.academics[i].degree], ['entrance', `${level}: discipline`, 20, x => x.academics[i].discipline],
      ['entrance', `${level}: full time / part time / distance / weekend`, 14, x => x.academics[i].mode], ['entrance', `${level}: university / college`, 26, x => x.academics[i].university],
      ['entrance', `${level}: month and year of passing`, 14, x => monthText(x.academics[i].passed)], ['entrance', `${level}: % of marks / CGPA`, 12, x => x.academics[i].percent],
      ['entrance', `${level}: class`, 10, x => x.academics[i].division],
    ]),
    ['entrance', 'Professional experience', 48, x => x.experience.map((j, n) => `${n + 1}. ${[j.organization, j.designation, `${j.from || '?'} to ${j.to}`, j.nature, j.total].filter(Boolean).join(', ')}`).join('\n')],
    ['entrance', 'Present employer (name and address)', 34, x => x.e.employment.employer], ['entrance', 'Present designation', 20, x => x.e.employment.designation],
    ['entrance', 'Nature of employment', 14, x => x.e.employment.nature], ['entrance', 'Employed since', 14, x => monthText(x.e.employment.since)],
    ['entrance', 'Total years of experience', 12, x => x.e.employment.totalYears],
    ['entrance', 'Publications / research work', 44, x => x.e.publications], ['entrance', 'Proposed major area for Ph.D.', 30, x => x.e.majorArea],
    ['entrance', 'Declaration accepted', 12, x => (x.e.agreed ? 'Yes' : 'No')], ['entrance', 'Place', 16, x => x.e.place], ['entrance', 'Date', 14, x => day(x.e.date)],

    ...PHD_SCHOLAR_IMAGES.map(([field, label]) => ['files', label, 18, x => link(x.s[field])]),
    ['files', 'Documents (PDF)', 18, x => link(x.s.documents?.[0]?.fileUrl)],
  ];
}

// rows: the scholars as the page has them; label: 'to-enroll' | 'enrolled' (for the file's name and its heading)
export async function downloadPhdUniversityExcel(rows, label, heading) {
  const { default: ExcelJS } = await import('exceljs');
  const cols = [['admission', '#', 6, (_x, i) => i + 1], ...columns()];
  const people = rows.map(read);
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  const ws = wb.addWorksheet('PhD admissions', { pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  ws.columns = cols.map(([, , width]) => ({ width }));
  ws.mergeCells(1, 1, 1, 8);
  Object.assign(ws.getCell(1, 1), { value: `PhD admissions: ${heading}`, font: { ...white, size: 14 }, fill: fill('FF0F766E') });
  ws.mergeCells(2, 1, 2, 8);
  Object.assign(ws.getCell(2, 1), { value: `${rows.length} scholar${rows.length === 1 ? '' : 's'}    ·    Downloaded ${new Date().toLocaleString('en-IN')}`, font: { italic: true, color: { argb: 'FF475569' } } });

  // row 4: which form the columns are from; row 5: the columns
  let from = 0;
  cols.forEach(([group], i) => {
    if (cols[i + 1]?.[0] === group) return;
    const [name, colour] = GROUPS[group];
    if (i > from) ws.mergeCells(4, from + 1, 4, i + 1);
    Object.assign(ws.getCell(4, from + 1), { value: name, font: white, fill: fill(colour), alignment: { vertical: 'middle' }, border: edge });
    from = i + 1;
  });
  const head = ws.getRow(5);
  cols.forEach(([group, name], i) => {
    Object.assign(head.getCell(i + 1), { value: name, font: white, fill: fill(GROUPS[group][1]), border: edge, alignment: { vertical: 'middle', wrapText: true } });
  });
  head.height = 44;
  ws.views = [{ state: 'frozen', ySplit: 5, xSplit: 3 }];
  people.forEach((x, i) => {
    const values = cols.map(([, , , value]) => value(x, i));
    const row = ws.addRow(values.map(v => (isLink(v) ? { text: 'Open', hyperlink: v.link } : typeof v === 'number' ? v : String(v ?? ''))));   // text, so Aadhaar and phone stay as typed
    row.eachCell({ includeEmpty: true }, (cell, n) => {
      cell.border = { bottom: thin, left: thin, right: thin };
      cell.alignment = { vertical: 'top', wrapText: true };
      if (i % 2) cell.fill = fill('FFF8FAFC');
      if (isLink(values[n - 1])) cell.font = { color: { argb: 'FF0F766E' }, underline: true };
    });
  });
  ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5, column: cols.length } };

  const jobs = wb.addWorksheet('Professional experience');
  const jobCols = [['#', 6], ['Enrollment No.', 22], ["Student's name", 28], ['S. No.', 8], ['Name of organization', 34], ['Designation', 24], ['From', 12], ['To', 12], ['Regular / Temporary / Contract', 16], ['Total', 12]];
  jobs.columns = jobCols.map(([, width]) => ({ width }));
  jobCols.forEach(([name], i) => Object.assign(jobs.getRow(1).getCell(i + 1), { value: name, font: white, fill: fill(GROUPS.entrance[1]), border: edge, alignment: { vertical: 'middle', wrapText: true } }));
  jobs.getRow(1).height = 32;
  jobs.views = [{ state: 'frozen', ySplit: 1 }];
  people.forEach((x, i) => x.experience.forEach((j, n) => {
    jobs.addRow([i + 1, ...[x.s.enrollmentNumber, x.d.name].map(v => String(v ?? '')), n + 1, ...[j.organization, j.designation, j.from, j.to, j.nature, j.total].map(v => String(v ?? ''))])
      .eachCell({ includeEmpty: true }, cell => { cell.border = { bottom: thin, left: thin, right: thin }; });
  }));

  const buffer = await wb.xlsx.writeBuffer();
  saveBlob(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `phd-admissions-${label}-${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })}.xlsx`);
}
