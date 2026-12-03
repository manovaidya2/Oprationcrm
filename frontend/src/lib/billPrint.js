// Bills as printable pages in a new window: a student's bill (Admission Timeline) and a centre bill (Centre Billing).
import { toast } from 'sonner';
import { centreBillingApi, studentBillingApi } from '@/lib/api';

const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
const rs = v => `Rs ${(Number(v) || 0).toLocaleString('en-IN')}`;
const day = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '-');

function billHtml(bill) {
  const s = bill.studentInfo || {};
  const c = bill.centerInfo || {};
  const course = bill.course || {};
  const address = [c.organisationName && c.organisationName !== c.name ? c.organisationName : '', c.city, c.state].filter(Boolean).join(' / ');
  const studentLine = [s.enrollmentNumber && `Enrollment ${s.enrollmentNumber}`, [s.courseName, s.courseYear].filter(Boolean).join(' '), s.universityName].filter(Boolean).join(' · ');
  // a plain bill: each payment counted as paid (when, how much) — nothing about verification (that stays in the CRM)
  const payments = (course.payments || []).map((p, i) => `
    <tr><td>${i + 1}</td><td>${day(p.paidAt)}</td><td>${esc(p.mode || '-')}</td><td>${esc(p.utrRef || '-')}</td><td class="num">${rs(p.amount)}</td></tr>`).join('');
  const docs = (bill.documents || []).map(d => `
    <tr><td>${esc(d.name)}<span>${esc(d.requestType || '')}</span></td><td class="num">${rs(d.chargeFee)}</td><td class="num paid">${rs(d.paid)}</td><td class="num due">${rs(d.due)}</td></tr>`).join('');
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${esc(bill.billNo)} — ${esc(s.name)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #f4f7fb; color: #0f172a; font-family: Arial, sans-serif; }
  .page { width: 210mm; min-height: 297mm; margin: 20px auto; background: #fff; padding: 28px; box-shadow: 0 16px 45px rgba(15,23,42,.12); }
  .top { display: flex; justify-content: space-between; gap: 24px; border-bottom: 3px solid #4f46e5; padding-bottom: 16px; }
  h1 { margin: 0; font-size: 32px; color: #4338ca; }
  .muted { color: #64748b; font-size: 12px; line-height: 1.5; }
  .meta { text-align: right; font-size: 13px; line-height: 1.7; }
  .boxes { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin: 20px 0; }
  .box { border: 1px solid #dbe3ef; border-radius: 8px; padding: 14px; background: #f8fafc; }
  .box h2 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; color: #475569; letter-spacing: .04em; }
  .box strong { display: block; font-size: 15px; margin-bottom: 3px; }
  h3 { margin: 22px 0 6px; font-size: 13px; color: #3730a3; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th { background: #eef2ff; color: #312e81; text-align: left; padding: 7px 8px; border: 1px solid #c7d2fe; }
  td { padding: 7px 8px; border: 1px solid #dbe3ef; vertical-align: top; }
  td span { display: block; color: #64748b; font-size: 10px; }
  td span.unv { color: #1d4ed8; font-weight: 700; }
  .num { text-align: right; white-space: nowrap; font-weight: 700; }
  th.num { text-align: right; }
  .paid { color: #047857; } .due { color: #b45309; }
  .total td { background: #eef2ff; font-weight: 700; }
  .grand { margin-top: 20px; display: flex; justify-content: flex-end; }
  .grand table { width: 320px; font-size: 13px; }
  .grand tr.due-row td { background: #fff7ed; color: #9a3412; font-size: 16px; }
  .note { margin-top: 18px; padding: 10px 12px; border-radius: 8px; background: #f1f5f9; color: #475569; font-size: 11px; }
  .foot { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 40px; font-size: 11px; color: #64748b; }
  .signature { width: 220px; border-top: 1px solid #94a3b8; padding-top: 8px; text-align: center; font-weight: 700; color: #0f172a; font-size: 12px; }
  .actions { position: sticky; top: 0; display: flex; justify-content: flex-end; gap: 8px; padding: 12px 20px; background: rgba(244,247,251,.92); }
  button { border: 0; border-radius: 8px; padding: 10px 14px; cursor: pointer; font-weight: 700; }
  .primary { background: #4f46e5; color: #fff; } .ghost { background: #e2e8f0; color: #0f172a; }
  @page { size: A4; margin: 0; }
  @media print { body { background: #fff; } .page { width: auto; min-height: auto; margin: 0; padding: 18px; box-shadow: none; } .actions { display: none; } }
</style></head>
<body>
  <div class="actions"><button class="ghost" onclick="window.close()">Close</button><button class="primary" onclick="window.print()">Print / Save PDF</button></div>
  <main class="page">
    <section class="top">
      <div><h1>Bill</h1><div class="muted">Course fee and document charges still due</div></div>
      <div class="meta"><div><b>Bill No:</b> ${esc(bill.billNo)}</div><div><b>Date:</b> ${day(bill.createdAt)}</div>${bill.createdBy?.name ? `<div><b>Made by:</b> ${esc(bill.createdBy.name)}</div>` : ''}</div>
    </section>
    <section class="boxes">
      <div class="box"><h2>Bill to (centre)</h2><strong>${esc(c.name || '-')}</strong><div class="muted">${esc(address || '-')}</div></div>
      <div class="box"><h2>Student</h2><strong>${esc(s.name || '-')}</strong><div class="muted">${esc(studentLine || '-')}</div>
        <div class="muted">${[s.fatherName && `Father: ${esc(s.fatherName)}`, s.phone && `Phone: ${esc(s.phone)}`, s.counselorName && `Counselor: ${esc(s.counselorName)}`].filter(Boolean).join(' · ')}</div></div>
    </section>

    <h3>Course fee</h3>
    <table>
      <thead><tr><th>Total fee</th><th class="num">Discount</th><th class="num">Net fee</th><th class="num">Paid</th><th class="num">Due</th></tr></thead>
      <tbody><tr><td class="num" style="text-align:left">${rs(course.totalFee)}</td><td class="num">${rs(course.discount)}</td><td class="num">${rs(course.netFee)}</td><td class="num paid">${rs(course.paid)}</td><td class="num due">${rs(course.due)}</td></tr></tbody>
    </table>
    ${payments ? `<h3>Payments received</h3>
    <table><thead><tr><th style="width:30px">#</th><th>Date</th><th>Mode</th><th>UTR / reference</th><th class="num">Amount</th></tr></thead>
      <tbody>${payments}<tr class="total"><td colspan="4">Total paid</td><td class="num">${rs(course.paid)}</td></tr></tbody></table>` : ''}

    ${docs ? `<h3>Document charges</h3>
    <table><thead><tr><th>Document</th><th class="num">Charge</th><th class="num">Paid</th><th class="num">Due</th></tr></thead>
      <tbody>${docs}<tr class="total"><td>Total</td><td class="num">${rs(bill.docTotal)}</td><td class="num">${rs(bill.docPaid)}</td><td class="num">${rs(bill.docDue)}</td></tr></tbody></table>` : ''}

    <div class="grand"><table>
      <tr><td>Total</td><td class="num">${rs(bill.grandTotal)}</td></tr>
      <tr><td>Paid</td><td class="num paid">${rs(bill.grandPaid)}</td></tr>
      <tr class="due-row"><td>Amount due</td><td class="num">${rs(bill.grandDue)}</td></tr>
    </table></div>

    ${bill.note ? `<div class="note"><b>Note:</b> ${esc(bill.note)}</div>` : ''}
    <section class="foot"><div>${esc(bill.billNo)} · ${day(bill.createdAt)}</div><div class="signature">Authorized Signatory</div></section>
  </main>
</body></html>`;
}

// A centre bill (made from Centre Billing): many students of one centre. A plain bill: what each student owes, and
// every payment counted as paid (when, how much). Nothing about verification is printed — a payment still waiting
// for verification is on it only if the counselor counted it, and then like any other payment.
function centreBillHtml(bill) {
  const c = bill.centerInfo || {};
  const address = [c.organisationName && c.organisationName !== c.name ? c.organisationName : '', c.city, c.state].filter(Boolean).join(' / ');
  const students = (bill.students || []).map((s, i) => `
    <tr><td>${i + 1}</td>
      <td><b>${esc(s.name)}</b><span>${esc([s.enrollmentNumber, [s.courseName, s.courseYear].filter(Boolean).join(' ')].filter(Boolean).join(' · ') || '-')}${s.feeSet === false ? ' · course fee not set' : ''}</span></td>
      <td class="num">${rs(s.netFee)}<span>paid ${rs(s.feePaid)}</span></td>
      <td class="num due">${rs(s.feeDue)}</td>
      <td class="num">${rs(s.docTotal)}<span>paid ${rs(s.docPaid)}</span></td>
      <td class="num due">${rs(s.docDue)}</td>
      <td class="num due"><b>${rs(s.grandDue)}</b></td></tr>`).join('');
  const paidList = bill.payments || [];
  const payments = paidList.map((p, i) => `
    <tr><td>${i + 1}</td><td>${esc(p.studentName)}</td><td>${esc(p.forWhat)}</td><td>${day(p.paidAt)}</td><td>${esc(p.mode || '-')}</td><td>${esc(p.utrRef || '-')}</td><td class="num">${rs(p.amount)}</td></tr>`).join('');
  const period = bill.period && !/all time/i.test(bill.period) && !/selected/.test(bill.period) ? bill.period : '';
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${esc(bill.billNo)} — ${esc(c.name)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #f4f7fb; color: #0f172a; font-family: Arial, sans-serif; }
  .page { width: 297mm; min-height: 210mm; margin: 20px auto; background: #fff; padding: 26px; box-shadow: 0 16px 45px rgba(15,23,42,.12); }
  .top { display: flex; justify-content: space-between; gap: 24px; border-bottom: 3px solid #4f46e5; padding-bottom: 14px; }
  h1 { margin: 0; font-size: 30px; color: #4338ca; }
  .muted { color: #64748b; font-size: 12px; line-height: 1.5; }
  .meta { text-align: right; font-size: 13px; line-height: 1.7; }
  .boxes { display: grid; grid-template-columns: 1.2fr 1fr; gap: 14px; margin: 18px 0; }
  .box { border: 1px solid #dbe3ef; border-radius: 8px; padding: 12px 14px; background: #f8fafc; }
  .box h2 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; color: #475569; letter-spacing: .04em; }
  .box strong { display: block; font-size: 15px; margin-bottom: 3px; }
  h3 { margin: 20px 0 6px; font-size: 13px; color: #3730a3; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  th { background: #eef2ff; color: #312e81; text-align: left; padding: 6px 7px; border: 1px solid #c7d2fe; }
  td { padding: 6px 7px; border: 1px solid #dbe3ef; vertical-align: top; }
  td span { display: block; color: #64748b; font-size: 10px; font-weight: 400; }
  td span.unv, span.unv { color: #1d4ed8; font-weight: 700; }
  .num { text-align: right; white-space: nowrap; font-weight: 700; }
  th.num { text-align: right; }
  .paid { color: #047857; } .due { color: #b45309; } .wait { color: #1d4ed8; }
  .total td { background: #eef2ff; font-weight: 700; }
  .summary { width: 420px; font-size: 12px; }
  .summary tr.due-row td { background: #fff7ed; color: #9a3412; font-size: 15px; }
  .note { margin-top: 14px; padding: 9px 12px; border-radius: 8px; background: #f1f5f9; color: #475569; font-size: 11px; }
  .note.blue { background: #eff6ff; color: #1e40af; }
  .foot { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 36px; font-size: 11px; color: #64748b; }
  .signature { width: 220px; border-top: 1px solid #94a3b8; padding-top: 8px; text-align: center; font-weight: 700; color: #0f172a; font-size: 12px; }
  .actions { position: sticky; top: 0; display: flex; justify-content: flex-end; gap: 8px; padding: 12px 20px; background: rgba(244,247,251,.92); }
  button { border: 0; border-radius: 8px; padding: 10px 14px; cursor: pointer; font-weight: 700; }
  .primary { background: #4f46e5; color: #fff; } .ghost { background: #e2e8f0; color: #0f172a; }
  @page { size: A4 landscape; margin: 0; }
  @media print { body { background: #fff; } .page { width: auto; min-height: auto; margin: 0; padding: 16px; box-shadow: none; } .actions { display: none; } tr { break-inside: avoid; } }
</style></head>
<body>
  <div class="actions"><button class="ghost" onclick="window.close()">Close</button><button class="primary" onclick="window.print()">Print / Save PDF</button></div>
  <main class="page">
    <section class="top">
      <div><h1>Centre Bill</h1><div class="muted">Course fee and document charges still due — ${bill.studentCount} student${bill.studentCount === 1 ? '' : 's'}</div></div>
      <div class="meta"><div><b>Bill No:</b> ${esc(bill.billNo)}</div><div><b>Date:</b> ${day(bill.createdAt)}</div>${bill.createdBy?.name ? `<div><b>Made by:</b> ${esc(bill.createdBy.name)}</div>` : ''}${period ? `<div><b>Period:</b> ${esc(period)}</div>` : ''}</div>
    </section>
    <section class="boxes">
      <div class="box"><h2>Bill to (centre)</h2><strong>${esc(c.name || '-')}</strong><div class="muted">${esc(address || '-')}</div></div>
      <div class="box"><h2>Summary</h2>
        <table class="summary">
          <tr><th></th><th class="num">Total</th><th class="num">Paid</th><th class="num">Due</th></tr>
          <tr><td>Course fee</td><td class="num">${rs(bill.netFee)}</td><td class="num paid">${rs(bill.feePaid)}</td><td class="num due">${rs(bill.feeDue)}</td></tr>
          <tr><td>Document charges</td><td class="num">${rs(bill.docTotal)}</td><td class="num paid">${rs(bill.docPaid)}</td><td class="num due">${rs(bill.docDue)}</td></tr>
          <tr class="due-row"><td><b>Amount due</b></td><td class="num">${rs(bill.grandTotal)}</td><td class="num">${rs(bill.grandPaid)}</td><td class="num">${rs(bill.grandDue)}</td></tr>
        </table>
      </div>
    </section>

    <h3>Students</h3>
    <table>
      <thead><tr><th style="width:28px">#</th><th>Student</th><th class="num">Course fee</th><th class="num">Fee due</th><th class="num">Doc charges</th><th class="num">Doc due</th><th class="num">Total due</th></tr></thead>
      <tbody>${students}
        <tr class="total"><td colspan="2">Total (${bill.studentCount})</td><td class="num">${rs(bill.netFee)}</td><td class="num">${rs(bill.feeDue)}</td><td class="num">${rs(bill.docTotal)}</td><td class="num">${rs(bill.docDue)}</td><td class="num">${rs(bill.grandDue)}</td></tr>
      </tbody>
    </table>

    ${payments ? `<h3>Payments received</h3>
    <table><thead><tr><th style="width:28px">#</th><th>Student</th><th>For</th><th>Paid on</th><th>Mode</th><th>UTR / reference</th><th class="num">Amount</th></tr></thead>
      <tbody>${payments}<tr class="total"><td colspan="6">Total paid</td><td class="num">${rs(paidList.reduce((t, p) => t + (Number(p.amount) || 0), 0))}</td></tr></tbody></table>` : ''}

    ${bill.note ? `<div class="note"><b>Note:</b> ${esc(bill.note)}</div>` : ''}
    <section class="foot"><div>${esc(bill.billNo)} · ${day(bill.createdAt)}</div><div class="signature">Authorized Signatory</div></section>
  </main>
</body></html>`;
}

async function showInWindow(load, toHtml) {
  const win = window.open('', '_blank');
  if (!win) { toast.error('Popup blocked — allow popups to open the bill'); return; }
  try {
    win.document.write('<p style="font-family:Arial;padding:24px;color:#64748b">Opening the bill…</p>');
    const bill = await load();
    win.document.open();
    win.document.write(toHtml(bill));
    win.document.close();
  } catch (e) {
    win.close();
    toast.error(e.message || 'Could not open the bill');
  }
}

// show a bill: pass the bill itself, or its id (the window opens at once, so the browser does not block it)
export function openBill(billOrId) {
  return showInWindow(() => (typeof billOrId === 'string' ? studentBillingApi.bill(billOrId) : billOrId), billHtml);
}

// show a centre bill (Centre Billing): the bill itself, or its id
export function openCentreBill(billOrId) {
  return showInWindow(() => (typeof billOrId === 'string' ? centreBillingApi.bill(billOrId) : billOrId), centreBillHtml);
}
