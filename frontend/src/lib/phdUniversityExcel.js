// The university's PhD admissions → Excel: one row for each scholar with every detail of the two forms.
// exceljs is loaded only when downloading.
import { monthText } from '@/lib/phdForms';

const fill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const thin = { style: 'thin', color: { argb: 'FFCBD5E1' } };
const day = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '');
const EXAMS = ['10th', '12th', 'Graduation', 'Post-graduation'];

function columns() {
  const exam = name => s => (s.applicationForm?.exams || []).find(x => x.exam === name) || {};
  const degree = level => s => (s.entranceForm?.academics || []).find(x => x.level === level) || {};
  return [
    ['Enrollment No.', 22, s => s.enrollmentNumber], ['Status', 20, s => (s.status === 'Enrolled' ? 'Enrolled' : 'To enroll')],
    ['Scholar name', 28, s => s.name], ['Father\'s name', 26, s => s.fatherName], ['Mother\'s name', 26, s => s.motherName],
    ['Date of birth', 14, s => day(s.dob)], ['Gender', 10, s => s.gender], ['Category', 12, s => s.category],
    ['Religion', 12, s => s.applicationForm?.religion], ['Nationality', 12, s => s.applicationForm?.nationality], ['Marital status', 14, s => s.entranceForm?.maritalStatus],
    ['Aadhaar number', 18, s => s.aadharNumber], ['Phone', 14, s => s.phone], ['Email', 28, s => s.email],
    ['Address', 40, s => s.address], ['PIN code', 10, s => s.pinCode], ['State of domicile', 18, s => s.applicationForm?.domicileState || s.state],
    ['PhD subject', 24, s => s.subject], ['Course code', 14, s => s.applicationForm?.courseCode], ['Faculty of registration', 26, s => s.entranceForm?.faculty],
    ['Mode of registration', 16, s => s.registrationMode], ['Session', 10, s => s.session],
    ...EXAMS.flatMap(name => [
      [`${name}: board / university`, 26, s => exam(name)(s).board], [`${name}: subject`, 18, s => exam(name)(s).subject],
      [`${name}: marks obtained`, 12, s => exam(name)(s).obtained], [`${name}: full marks`, 12, s => exam(name)(s).full],
    ]),
    ['UG degree', 14, s => degree('UG')(s).degree], ['UG passed', 12, s => monthText(degree('UG')(s).passed)], ['UG %', 8, s => degree('UG')(s).percent],
    ['PG degree', 14, s => degree('PG')(s).degree], ['PG passed', 12, s => monthText(degree('PG')(s).passed)], ['PG %', 8, s => degree('PG')(s).percent],
    ['Sent to university on', 16, s => day(s.sentAt)], ['Enrolled on', 16, s => day(s.enrollment?.at)],
  ];
}

// rows: the scholars as the page has them; label: 'to-enroll' | 'enrolled' (for the file's name and its heading)
export async function downloadPhdUniversityExcel(rows, label, heading) {
  const { default: ExcelJS } = await import('exceljs');
  const cols = [['#', 6, (_s, i) => i + 1], ...columns()];
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  const ws = wb.addWorksheet('PhD admissions', { pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  ws.columns = cols.map(([, width]) => ({ width }));
  ws.mergeCells(1, 1, 1, 8);
  Object.assign(ws.getCell(1, 1), { value: `PhD admissions: ${heading}`, font: { bold: true, size: 14, color: { argb: 'FFFFFFFF' } }, fill: fill('FF0F766E') });
  ws.mergeCells(2, 1, 2, 8);
  Object.assign(ws.getCell(2, 1), { value: `${rows.length} scholar${rows.length === 1 ? '' : 's'}    ·    Downloaded ${new Date().toLocaleString('en-IN')}`, font: { italic: true, color: { argb: 'FF475569' } } });
  const head = ws.getRow(4);
  cols.forEach(([name], i) => {
    Object.assign(head.getCell(i + 1), { value: name, font: { bold: true, color: { argb: 'FFFFFFFF' } }, fill: fill('FF115E59'), border: { top: thin, bottom: thin, left: thin, right: thin }, alignment: { vertical: 'middle', wrapText: true } });
  });
  head.height = 32;
  ws.views = [{ state: 'frozen', ySplit: 4, xSplit: 4 }];
  rows.forEach((s, i) => {
    const row = ws.addRow(cols.map(([, , value]) => { const v = value(s, i); return typeof v === 'number' ? v : String(v ?? ''); }));   // text, so Aadhaar and phone stay as typed
    row.eachCell({ includeEmpty: true }, c => { c.border = { bottom: thin, left: thin, right: thin }; if (i % 2) c.fill = fill('FFF8FAFC'); });
  });
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: cols.length } };

  const buffer = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url; a.download = `phd-admissions-${label}-${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
