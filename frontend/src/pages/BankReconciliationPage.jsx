import { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { Loader2, Landmark, Smartphone, CircleHelp, ChevronRight, CalendarDays } from 'lucide-react';
import { BankDateRange } from '@/components/BankDateRange';
import { BankStatementButton } from '@/components/BankStatementButton';
import { useLiveRefresh } from '@/lib/realtime';
import { bankRecApi } from '@/lib/api';
import { fmtMoney, bankDetail, rangeText, dateParams } from '@/lib/bankRec';
import { cn } from '@/lib/utils';

// Bank Reconciliation: every bank and UPI account the money comes into, one row each, with what was received there —
// verified, and paid but not verified yet. Click a row to open that bank's page (its payments, in two tabs).
export default function BankReconciliationPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const from = params.get('from') || '', to = params.get('to') || '';
  const [banks, setBanks] = useState(null);
  const [error, setError] = useState('');
  const [balances, setBalances] = useState(null);   // accountId -> { expenses, balance, … } (the Bank Book's numbers)

  const load = useCallback(() => {
    bankRecApi.accounts(dateParams(from, to))
      .then(d => { setBanks(d.accounts || []); setError(''); })
      .catch(e => setError(e.message || 'Could not load the banks'));
    bankRecApi.balance(dateParams(from, to))
      .then(d => setBalances(new Map((d.rows || []).map(r => [String(r.accountId), r]))))
      .catch(() => setBalances(new Map()));
  }, [from, to]);
  useEffect(() => { load(); }, [load]);
  useLiveRefresh(['payments', 'students', 'documents'], load);

  const setDates = (f, t) => setParams(dateParams(f, t), { replace: true });
  const query = new URLSearchParams(dateParams(from, to)).toString();
  const open = a => navigate(`/bank-reconciliation/${a._id}${query ? `?${query}` : ''}`);
  const sum = (banks || []).reduce((t, b) => ({ v: t.v + b.verified.amount, vc: t.vc + b.verified.count, p: t.p + b.pending.amount, pc: t.pc + b.pending.count }), { v: 0, vc: 0, p: 0, pc: 0 });
  const balList = balances ? [...balances.values()] : [];
  const sumExp = balList.reduce((t, r) => t + (r.expenses || 0), 0), sumBal = balList.reduce((t, r) => t + (r.balance || 0), 0);
  const TH = 'border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-left text-xs font-semibold text-slate-600 whitespace-nowrap';
  const TD = 'border-b border-slate-100 px-4 py-3 align-middle';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Bank Reconciliation</h1>
          <p className="text-sm text-muted-foreground">Every bank and UPI account: money received, expenses paid from it, and the balance it should have. Open one to match it with the bank statement.</p>
        </div>
        <BankDateRange from={from} to={to} onChange={setDates}/>
      </div>
      <p className="flex items-center gap-1.5 text-sm text-slate-600"><CalendarDays className="h-4 w-4 text-slate-400"/>Payment dates: {rangeText(from, to)}</p>

      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      ) : !banks ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground"/></div>
      ) : banks.length === 0 ? (
        <div className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">No bank accounts yet. Add them in Settings → Payment accounts.</div>
      ) : (
        <div className="relative overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[880px] text-sm">
            <thead>
              <tr>
                <th className={TH}>Bank / UPI</th>
                <th className={cn(TH, 'text-right')}>Verified</th>
                <th className={cn(TH, 'text-right')}>Paid, not verified</th>
                <th className={cn(TH, 'text-right')}>Expenses</th>
                <th className={cn(TH, 'text-right')}>Balance should be</th>
                <th className={cn(TH, 'w-24')}><span className="sr-only">Statement and open</span></th>
              </tr>
            </thead>
            <tbody>
              {banks.map(a => {
                const Icon = a.noAccount ? CircleHelp : a.mode === 'UPI' ? Smartphone : Landmark;
                return (
                  <tr key={String(a._id)} onClick={() => open(a)} className="cursor-pointer transition-colors hover:bg-indigo-50/50">
                    <td className={TD}>
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600"><Icon className="h-4 w-4"/></span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Link to={`/bank-reconciliation/${a._id}${query ? `?${query}` : ''}`} onClick={e => e.stopPropagation()} className="font-semibold text-slate-900 hover:text-indigo-700 hover:underline">{a.label}</Link>
                            {a.mode && <span className="rounded-full border border-slate-200 bg-slate-50 px-1.5 text-[10px] font-medium text-slate-600">{a.mode === 'UPI' ? 'UPI' : 'Bank'}</span>}
                            {!a.isActive && !a.removed && <span className="rounded-full border border-slate-200 bg-slate-50 px-1.5 text-[10px] font-medium text-slate-500">inactive</span>}
                          </div>
                          <div className="truncate text-xs text-slate-500">{bankDetail(a)}</div>
                        </div>
                      </div>
                    </td>
                    <td className={cn(TD, 'text-right')}>
                      <div className="font-semibold tabular-nums text-emerald-700">{fmtMoney(a.verified.amount)}</div>
                      <div className="text-xs tabular-nums text-slate-500">{a.verified.count} payment{a.verified.count === 1 ? '' : 's'}</div>
                    </td>
                    <td className={cn(TD, 'text-right')}>
                      <div className={cn('font-semibold tabular-nums', a.pending.count ? 'text-amber-700' : 'text-slate-400')}>{fmtMoney(a.pending.amount)}</div>
                      <div className="text-xs tabular-nums text-slate-500">{a.pending.count} payment{a.pending.count === 1 ? '' : 's'}</div>
                    </td>
                    {(() => {
                      const b = balances?.get(String(a._id));
                      if (a.noAccount || a.removed) return <><td className={cn(TD, 'text-right text-slate-300')}>—</td><td className={cn(TD, 'text-right text-slate-300')}>—</td></>;
                      return (
                        <>
                          <td className={cn(TD, 'text-right font-semibold tabular-nums', b?.expenses ? 'text-red-700' : 'text-slate-400')}>{balances ? fmtMoney(b?.expenses) : '…'}</td>
                          <td className={cn(TD, 'text-right')}>
                            <div className={cn('font-bold tabular-nums', (b?.balance || 0) < 0 ? 'text-red-700' : 'text-indigo-800')}>{balances ? fmtMoney(b?.balance) : '…'}</div>
                            {b?.withdrawn ? <div className="text-xs tabular-nums text-slate-500">withdrawn {fmtMoney(b.withdrawn)}</div> : null}
                          </td>
                        </>
                      );
                    })()}
                    <td className={cn(TD, 'text-slate-400')}>
                      <div className="flex items-center justify-end gap-2">
                        <BankStatementButton bank={a} from={from} to={to} compact/>
                        <ChevronRight className="h-4 w-4"/>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 font-semibold">
                <td className="px-4 py-3">All banks</td>
                <td className="px-4 py-3 text-right tabular-nums text-emerald-800">{fmtMoney(sum.v)}<div className="text-xs font-normal text-slate-500">{sum.vc} payments</div></td>
                <td className="px-4 py-3 text-right tabular-nums text-amber-800">{fmtMoney(sum.p)}<div className="text-xs font-normal text-slate-500">{sum.pc} payments</div></td>
                <td className="px-4 py-3 text-right tabular-nums text-red-800">{fmtMoney(sumExp)}</td>
                <td className="px-4 py-3 text-right tabular-nums text-indigo-900">{fmtMoney(sumBal)}</td>
                <td/>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
