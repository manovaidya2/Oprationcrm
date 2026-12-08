// Expenses page → Excel: the dates, the total, the total by head and by bank, then every expense (newest first).
// exceljs is loaded only when downloading.
const fill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const thin = { style: 'thin', color: { argb: 'FFCBD5E1' } };
const MONEY = '₹#,##0.00';
// 'YYYY-MM-DD' (an Indian day) as an Excel date that reads the same day everywhere
const dayCell = ymd => (ymd ? new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10))) : null);
const nice = ymd => (ymd ? new Date(`${ymd}T00:00:00+05:30`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

export async function downloadExpensesExcel(data) {
  const { default: ExcelJS } = await import('exceljs');
  const rows = data.rows || [];
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  const ws = wb.addWorksheet('Expenses', { pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  const cols = [
    { header: '#', key: 'n', width: 6 },
    { header: 'Date', key: 'day', width: 14, numFmt: 'dd-mmm-yyyy' },
    { header: 'Expense head', key: 'head', width: 28 },
    { header: 'Paid to', key: 'paidTo', width: 30 },
    { header: 'Amount', key: 'amount', width: 15, numFmt: MONEY },
    { header: 'Bank / Cash', key: 'bank', width: 20 },
    { header: 'Note', key: 'note', width: 36 },
    { header: 'Added by', key: 'by', width: 16 },
  ];
  ws.columns = cols.map(({ key, width }) => ({ key, width }));
  const last = cols.length;
  const line = (r, text, style) => { ws.mergeCells(r, 1, r, last); const c = ws.getCell(r, 1); c.value = text; Object.assign(c, style); };
  line(1, 'Expenses', { font: { bold: true, size: 16, color: { argb: 'FFFFFFFF' } }, fill: fill('FF1E3A5F') });
  ws.getRow(1).height = 26;
  const filters = [data.filters?.head && `Head: ${data.filters.head}`, data.filters?.bank && `Bank: ${data.filters.bank}`, data.filters?.search && `Search: "${data.filters.search}"`].filter(Boolean).join('  ·  ');
  line(2, `Dates: ${nice(data.from)} – ${nice(data.to)}${filters ? `    ·    ${filters}` : ''}    ·    Downloaded ${new Date().toLocaleString('en-IN')}`, { font: { italic: true, color: { argb: 'FF475569' } }, fill: fill('FFEFF6FF') });

  // totals: overall, by head, by bank
  let r = 4;
  const label = (row, text, value, count, bold = false, bg = 'FFF8FAFC') => {
    ws.getCell(row, 1).value = text; ws.mergeCells(row, 1, row, 3);
    ws.getCell(row, 4).value = value; ws.getCell(row, 4).numFmt = MONEY;
    ws.getCell(row, 5).value = `${count} expense${count === 1 ? '' : 's'}`;
    for (let c = 1; c <= 5; c++) { const cell = ws.getCell(row, c); cell.fill = fill(bg); cell.font = { bold }; }
  };
  label(r++, 'Total expenses', data.totals?.amount || 0, data.totals?.count || 0, true, 'FFFEE2E2');
  r++;
  ws.getCell(r++, 1).value = 'By expense head'; ws.getCell(r - 1, 1).font = { bold: true, color: { argb: 'FF334155' } };
  (data.byHead || []).forEach(h => label(r++, h.name, h.amount, h.count));
  r++;
  ws.getCell(r++, 1).value = 'By bank / cash'; ws.getCell(r - 1, 1).font = { bold: true, color: { argb: 'FF334155' } };
  (data.byAccount || []).forEach(h => label(r++, h.name, h.amount, h.count));
  r++;

  // the expenses
  const headRow = r;
  const head = ws.getRow(headRow);
  cols.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.value = c.header;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = fill('FFDC2626');
    cell.border = { top: thin, bottom: thin, left: thin, right: thin };
  });
  head.height = 20;
  ws.views = [{ state: 'frozen', ySplit: headRow }];
  rows.forEach((x, i) => {
    const row = ws.addRow({ n: i + 1, day: dayCell(x.day), head: x.head, paidTo: x.paidTo, amount: x.amount, bank: x.accountLabel, note: x.note, by: x.createdBy });
    row.eachCell({ includeEmpty: true }, (c, col) => {
      c.border = { bottom: thin, left: thin, right: thin };
      if (cols[col - 1]?.numFmt) c.numFmt = cols[col - 1].numFmt;
      if (i % 2) c.fill = fill('FFF8FAFC');
    });
  });
  if (rows.length) {
    const t = ws.addRow({ head: 'Total', amount: data.totals?.amount || 0 });
    t.getCell('amount').numFmt = MONEY;
    t.eachCell({ includeEmpty: true }, c => { c.font = { bold: true }; c.fill = fill('FFE2E8F0'); c.border = { top: thin, bottom: thin }; });
    ws.autoFilter = { from: { row: headRow, column: 1 }, to: { row: headRow, column: last } };
  } else {
    line(headRow + 1, 'No expense in these dates', { font: { italic: true, color: { argb: 'FF64748B' } } });
  }

  const buffer = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url; a.download = `expenses-${data.from}-to-${data.to}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return rows.length;
}
