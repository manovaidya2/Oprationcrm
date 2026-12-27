import { useEffect, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { phdBanksApi } from '@/lib/api';
import { PHD_FILE_ACCEPT, digitsOnly, phdFileProblem } from '@/lib/phd';

// The fields of one payment: amount, date, mode, UTR, the PhD bank it went to, the screenshot.
// PhD payments go into the PhD banks only (Admin → PhD Settings), not the regular payment accounts.
// onAccounts(list): tells the form which PhD banks there are (so it knows whether one must be chosen).
// idPrefix: the start of the boxes' ids, when two payments stand on one page.
export function PhdPaymentFields({ value, onChange, onAccounts, idPrefix = 'phd-pay' }) {
  const p = value;
  const set = (key, v) => onChange({ ...p, [key]: v });
  const [accounts, setAccounts] = useState([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    phdBanksApi.list().then(list => { if (alive) { setAccounts(list || []); setLoaded(true); onAccounts?.(list || []); } }).catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const account = accounts.find(a => a._id === p.paidToAccount);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <Label htmlFor={`${idPrefix}-amount`} className="text-xs font-semibold text-slate-600">Amount (₹) *</Label>
          <Input id={`${idPrefix}-amount`} type="text" inputMode="numeric" autoComplete="off" value={p.amount} onChange={e => set('amount', digitsOnly(e.target.value))} className="mt-1 h-10 border-slate-200 font-semibold" />
        </div>
        <div>
          <Label className="text-xs font-semibold text-slate-600">Payment mode *</Label>
          <Select value={p.mode} onValueChange={v => set('mode', v)}>
            <SelectTrigger className="mt-1 h-10 border-slate-200" aria-label="Payment mode"><SelectValue placeholder="Select mode…" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="UPI">UPI</SelectItem>
              <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label htmlFor={`${idPrefix}-date`} className="text-xs font-semibold text-slate-600">Paid on</Label>
          <Input id={`${idPrefix}-date`} type="date" value={p.paidAt} onChange={e => set('paidAt', e.target.value)} className="mt-1 h-10 border-slate-200" />
        </div>
      </div>

      <div>
        <Label htmlFor={`${idPrefix}-utr`} className="text-xs font-semibold text-slate-600">UTR / reference number *</Label>
        <Input id={`${idPrefix}-utr`} value={p.utrRef} onChange={e => set('utrRef', e.target.value)} placeholder="As shown on the payment" className="mt-1 h-10 border-slate-200 font-mono" />
      </div>

      {p.mode === 'Bank Transfer' && (
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
          <div>
            <Label htmlFor={`${idPrefix}-bank`} className="text-xs text-slate-500">Bank name</Label>
            <Input id={`${idPrefix}-bank`} value={p.bankName} onChange={e => set('bankName', e.target.value)} placeholder="e.g. SBI, HDFC" className="mt-0.5 h-9 border-slate-200 bg-white text-sm" />
          </div>
          <div>
            <Label htmlFor={`${idPrefix}-holder`} className="text-xs text-slate-500">Account holder</Label>
            <Input id={`${idPrefix}-holder`} value={p.accountHolder} onChange={e => set('accountHolder', e.target.value)} placeholder="As per bank" className="mt-0.5 h-9 border-slate-200 bg-white text-sm" />
          </div>
          <div>
            <Label htmlFor={`${idPrefix}-accno`} className="text-xs text-slate-500">Account number</Label>
            <Input id={`${idPrefix}-accno`} value={p.accountNumber} onChange={e => set('accountNumber', e.target.value)} className="mt-0.5 h-9 border-slate-200 bg-white font-mono text-sm" />
          </div>
          <div>
            <Label htmlFor={`${idPrefix}-ifsc`} className="text-xs text-slate-500">IFSC code</Label>
            <Input id={`${idPrefix}-ifsc`} value={p.ifscCode} onChange={e => set('ifscCode', e.target.value.toUpperCase())} className="mt-0.5 h-9 border-slate-200 bg-white font-mono text-sm" />
          </div>
        </div>
      )}

      {loaded && accounts.length === 0 && (
        <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          No PhD bank is set up yet, so a PhD payment cannot be saved now. Ask Admin to add one in PhD Settings.
        </p>
      )}
      {accounts.length > 0 && (
        <div>
          <Label className="text-xs font-semibold text-slate-600">Paid to PhD bank *</Label>
          <Select value={p.paidToAccount} onValueChange={v => set('paidToAccount', v)}>
            <SelectTrigger className="mt-1 h-10 border-slate-200" aria-label="Paid to PhD bank"><SelectValue placeholder="Select the PhD bank the payment was made to…" /></SelectTrigger>
            <SelectContent>
              {accounts.map(acc => (
                <SelectItem key={acc._id} value={acc._id}>
                  {acc.label}{acc.mode === 'UPI' && acc.upiId ? ` · ${acc.upiId}` : ''}{acc.mode === 'Bank Transfer' && acc.bankName ? ` · ${acc.bankName}` : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {account && (
            <div className="mt-1.5 space-y-0.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-900">
              <div className="font-semibold">{account.label}</div>
              {account.mode === 'UPI' && account.upiId && <div>UPI ID: <span className="font-mono font-bold">{account.upiId}</span></div>}
              {account.mode === 'Bank Transfer' && account.bankName && <div>Bank: <span className="font-bold">{account.bankName}</span></div>}
              {account.mode === 'Bank Transfer' && account.accountNumber && <div>Account no: <span className="font-mono font-bold">{account.accountNumber}</span></div>}
              {account.mode === 'Bank Transfer' && account.ifscCode && <div>IFSC: <span className="font-mono">{account.ifscCode}</span></div>}
            </div>
          )}
        </div>
      )}

      <div>
        <Label htmlFor={`${idPrefix}-proof`} className="text-xs font-semibold text-slate-600">Payment screenshot *</Label>
        <input id={`${idPrefix}-proof`} type="file" accept={PHD_FILE_ACCEPT}
          onChange={e => set('screenshot', e.target.files?.[0] || null)}
          className="mt-1 block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-teal-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-teal-700" />
        {p.screenshot && (phdFileProblem(p.screenshot)
          ? <p className="mt-1 text-xs text-red-600">{phdFileProblem(p.screenshot)}</p>
          : <p className="mt-1 text-xs text-emerald-600">✓ {p.screenshot.name}</p>)}
      </div>

      <div>
        <Label htmlFor={`${idPrefix}-note`} className="text-xs font-semibold text-slate-600">Note</Label>
        <Input id={`${idPrefix}-note`} value={p.note} onChange={e => set('note', e.target.value)} placeholder="Optional" className="mt-1 h-9 border-slate-200" />
      </div>
    </div>
  );
}
