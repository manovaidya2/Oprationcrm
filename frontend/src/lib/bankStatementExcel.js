// Bank Reconciliation → one bank's statement as an Excel file: the bank, the dates, the totals, then every payment
// received there (verified and not verified) by payment date, the newest paid on top. exceljs is loaded only when downloading.
import { bankRecApi } from '@/lib/api';
import { bankDetail, rangeText, dateParams } from '@/lib/bankRec';

const IST_MS = 5.5 * 60 * 60 * 1000;
// Excel has no time zones: write the Indian date/time as it reads in India
const excelDate = v => (v ? new Date(new Date(v).getTime() + IST_MS) : null);
const fill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const thin = { style: 'thin', color: { argb: 'FFCBD5E1' } };
const safeName = s => String(s || 'bank').replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'bank';

export async function downloadBankStatement({ bank, from, to }) {
  const [{ default: ExcelJS }, data] = await Promise.all([
    import('exceljs'),
    bankRecApi.payments({ accountId: bank._id, tab: 'all', all: '1', ...dateParams(from, to) }),
  ]);
  const rows = data.rows || [];
  const verified = rows.filter(r => r.status === 'verified');
  const pending = rows.filter(r => r.status !== 'verified');
  const sum = list => Math.round(list.reduce((s, r) => s + (Number(r.amount) || 0), 0) * 100) / 100;

  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  const ws = wb.addWorksheet('Statement', { views: [{ state: 'frozen', ySplit: 9 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  const columns = [
    { header: '#', key: 'n', width: 6 },
    { header: 'Payment date', key: 'paidAt', width: 14, numFmt: 'dd-mmm-yyyy' },
    { header: 'Status', key: 'status', width: 14 },
    { header: 'For', key: 'kind', width: 15 },
    { header: 'Document', key: 'doc', width: 24 },
    { header: 'Student', key: 'student', width: 24 },
    { header: 'Enrollment no.', key: 'enrollment', width: 16 },
    { header: 'Centre', key: 'centre', width: 26 },
    { header: 'UTR / reference', key: 'utr', width: 22 },
    { header: 'Mode', key: 'mode', width: 14 },
    { header: 'Paid from (UPI / bank)', key: 'from', width: 22 },
    { header: 'Amount', key: 'amount', width: 14, numFmt: '₹#,##0.00' },
    { header: 'Verified on', key: 'verifiedAt', width: 18, numFmt: 'dd-mmm-yyyy hh:mm' },
    { header: 'Verified by / waiting with', key: 'who', width: 24 },
    { header: 'Added by', key: 'addedBy', width: 18 },
    { header: 'Note', key: 'note', width: 30 },
  ];
  ws.columns = columns.map(({ key, width }) => ({ key, width }));
  const last = columns.length;

  // ── heading: bank, dates, totals ──
  const line = (r, text, style = {}) => {
    ws.mergeCells(r, 1, r, last);
    const c = ws.getCell(r, 1);
    c.value = text; Object.assign(c, style);
  };
  line(1, `Bank statement — ${bank.label}`, { font: { bold: true, size: 16, color: { argb: 'FFFFFFFF' } }, fill: fill('FF1E3A5F'), alignment: { vertical: 'middle' } });
  ws.getRow(1).height = 26;
  line(2, bank.noAccount ? 'Payments saved without choosing a bank' : [bank.mode === 'UPI' ? 'UPI' : 'Bank transfer', bankDetail(bank), bank.accountNumber && `A/C ${bank.accountNumber}`, bank.accountHolder].filter(Boolean).join('  ·  '), { font: { color: { argb: 'FF334155' } } });
  line(3, `Payment dates: ${rangeText(from, to)}    ·    Downloaded ${new Date().toLocaleString('en-IN')}`, { font: { italic: true, color: { argb: 'FF475569' } }, fill: fill('FFEFF6FF') });
  const totals = [
    ['Verified', sum(verified), verified.length, 'FFDCFCE7', 'FF166534'],
    ['Paid, not verified', sum(pending), pending.length, 'FFFEF3C7', 'FF92400E'],
    ['Total received', sum(rows), rows.length, 'FFF1F5F9', 'FF0F172A'],
  ];
  totals.forEach(([label, amount, count, bg, fg], i) => {
    const r = 5 + i;
    ws.getCell(r, 1).value = label; ws.mergeCells(r, 1, r, 3);
    ws.getCell(r, 4).value = amount; ws.getCell(r, 4).numFmt = '₹#,##0.00';
    ws.getCell(r, 5).value = `${count} payment${count === 1 ? '' : 's'}`;
    for (let c = 1; c <= 5; c++) { const cell = ws.getCell(r, c); cell.fill = fill(bg); cell.font = { bold: c <= 4, color: { argb: fg } }; }
  });

  // ── the payments ──
  const headRow = 9;
  const head = ws.getRow(headRow);
  columns.forEach((col, i) => {
    const c = head.getCell(i + 1);
    c.value = col.header;
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = fill('FF2563EB');
    c.alignment = { vertical: 'middle', wrapText: true };
    c.border = { top: thin, bottom: thin, left: thin, right: thin };
  });
  head.height = 22;

  rows.forEach((r, i) => {
    const row = ws.addRow({
      n: i + 1,
      paidAt: excelDate(r.paidAt),
      status: r.status === 'verified' ? 'Verified' : 'Not verified',
      kind: r.kind === 'Fee' ? 'Course fee' : r.kind,
      doc: r.docName || '',
      student: r.student?.name || '',
      enrollment: r.student?.enrollmentNumber || '',
      centre: r.centre?.name || '',
      utr: r.utrRef || '',
      mode: r.mode || '',
      from: (r.mode === 'UPI' ? r.upiId : [r.bankName, r.accountNumber].filter(Boolean).join(' ')) || '',
      amount: Number(r.amount) || 0,
      verifiedAt: r.status === 'verified' ? excelDate(r.verifiedAt || r.recordedAt) : null,
      who: r.status === 'verified' ? (r.verifiedBy?.name || (r.kind === 'Fee' ? 'Recorded directly' : ''))
        : [{ Accountant: 'Waiting with Accountant', Counselor: 'Waiting with Counselor', Centre: 'Centre asked to pay', Old: 'Old record' }[r.waitingWith] || 'Not verified', r.waitingNote].filter(Boolean).join(' — '),
      addedBy: r.recordedBy?.name || '',
      note: r.note || '',
    });
    row.eachCell({ includeEmpty: true }, (c, col) => {
      c.border = { bottom: thin, left: thin, right: thin };
      if (columns[col - 1]?.numFmt) c.numFmt = columns[col - 1].numFmt;
      if (r.status !== 'verified') c.fill = fill('FFFFFBEB');
      else if (i % 2) c.fill = fill('FFF8FAFC');
    });
    row.getCell('status').font = { bold: true, color: { argb: r.status === 'verified' ? 'FF166534' : 'FF92400E' } };
  });

  // total at the bottom of the list
  if (rows.length) {
    const t = ws.addRow({ status: 'Total', amount: sum(rows) });
    t.getCell('amount').numFmt = '₹#,##0.00';
    t.eachCell({ includeEmpty: true }, c => { c.font = { bold: true }; c.fill = fill('FFE2E8F0'); c.border = { top: thin, bottom: thin }; });
  } else {
    ws.mergeCells(headRow + 1, 1, headRow + 1, last);
    ws.getCell(headRow + 1, 1).value = 'No payment in this bank for these dates';
    ws.getCell(headRow + 1, 1).font = { italic: true, color: { argb: 'FF64748B' } };
  }
  ws.autoFilter = { from: { row: headRow, column: 1 }, to: { row: headRow, column: last } };

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `bank-statement-${safeName(bank.label)}-${from || 'start'}-to-${to || 'today'}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return rows.length;
}
