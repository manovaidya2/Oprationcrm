// Shared bits of the Bank Reconciliation pages (the list of banks, and one bank's page)
export const fmtMoney = n => { const v = Number(n) || 0; return `${v < 0 ? '−' : ''}₹${Math.abs(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`; };
export const fmtDay = d => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
export const fmtDayTime = d => d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
const last4 = s => (s ? `••${String(s).slice(-4)}` : '');

// one line about the account: UPI id, or bank · last digits
export function bankDetail(a) {
  if (a.noAccount) return 'Payments saved without choosing a bank';
  if (a.removed) return 'This account was deleted';
  if (a.mode === 'UPI') return a.upiId || 'UPI';
  return [a.bankName, last4(a.accountNumber), a.ifscCode].filter(Boolean).join(' · ') || 'Bank transfer';
}

// from / to (YYYY-MM-DD) as text
export function rangeText(from, to) {
  if (!from && !to) return 'all dates';
  const d = v => fmtDay(`${v}T00:00:00+05:30`);
  return `${from ? d(from) : 'start'} – ${to ? d(to) : 'today'}`;
}
export const dateParams = (from, to) => ({ ...(from ? { from } : {}), ...(to ? { to } : {}) });
