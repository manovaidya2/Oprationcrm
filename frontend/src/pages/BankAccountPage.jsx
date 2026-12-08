import { useState, useEffect, useCallback } from 'react';
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import { Loader2, Landmark, Smartphone, CircleHelp, CheckCircle2, Clock, Search, X, Download, ArrowLeft, CalendarDays, BadgeCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { PanelTabsList } from '@/components/PanelTabs';
import { PagerBar } from '@/components/PagerBar';
import { BankDateRange } from '@/components/BankDateRange';
import { BankStatementButton } from '@/components/BankStatementButton';
import { usePagedFetch } from '@/lib/usePagedFetch';
import { useLiveRefresh } from '@/lib/realtime';
import { bankRecApi, MEDIA } from '@/lib/api';
import { fmtMoney, fmtDay, fmtDayTime, rangeText, dateParams } from '@/lib/bankRec';
import { cn } from '@/lib/utils';

// One bank / UPI account of the Bank Reconciliation: the payments received in it, in two tabs —
// verified (the one verified last on top) and paid but not verified yet (the newest on top).
const KIND_TONE = { Fee: 'bg-sky-50 text-sky-800 border-sky-200', Document: 'bg-violet-50 text-violet-800 border-violet-200', 'Centre advance': 'bg-teal-50 text-teal-800 border-teal-200' };
const PAGE = 25;
// who has a waiting payment now (the "Paid, not verified" tab)
const WITH = {
  Accountant: { chip: 'With Accountant', row: 'Waiting with Accountant', tone: 'text-amber-700' },
  Counselor: { chip: 'With Counselor', row: 'Waiting with Counselor', tone: 'text-sky-700' },
  Centre: { chip: 'Centre to pay', row: 'Centre asked to pay', tone: 'text-violet-700' },
  Old: { chip: 'Old records', row: 'Old record', tone: 'text-slate-600' },
};
// the tag shown in the Verify button's place when the payment is not with the accountant
const WITH_TAG = {
  Counselor: 'border-sky-200 bg-sky-50 text-sky-800',
  Centre: 'border-violet-200 bg-violet-50 text-violet-800',
  Old: 'border-slate-200 bg-slate-50 text-slate-600',
  Adjust: 'border-red-200 bg-red-50 text-red-700',
};

function PaymentsTable({ rows, start, tab, onStudent, onVerify }) {
  const TH = 'border-b border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-600 whitespace-nowrap';
  const TD = 'border-b border-slate-100 px-3 py-2.5 align-top';
  return (
    <div className="relative overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full min-w-[900px] text-sm">
        <thead>
          <tr>
            <th className={cn(TH, 'w-10')}>#</th>
            <th className={TH}>{tab === 'verified' ? 'Verified' : 'Added'}</th>
            <th className={TH}>From</th>
            <th className={TH}>For</th>
            <th className={TH}>UTR / reference</th>
            <th className={TH}>Paid on</th>
            <th className={cn(TH, 'text-right')}>Amount</th>
            <th className={TH}><span className="sr-only">{tab === 'pending' ? 'Verify and screenshot' : 'Screenshot'}</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.key} className="hover:bg-slate-50/70">
              <td className={cn(TD, 'tabular-nums text-slate-400')}>{start + i + 1}</td>
              <td className={cn(TD, 'text-xs')}>
                {tab === 'verified'
                  ? <><div className="whitespace-nowrap font-medium text-slate-800">{r.verifiedAt ? fmtDayTime(r.verifiedAt) : fmtDayTime(r.recordedAt)}</div><div className="text-slate-500">{r.verifiedBy?.name ? `by ${r.verifiedBy.name}` : r.kind === 'Fee' ? 'Recorded directly' : ''}</div></>
                  : <><div className="whitespace-nowrap font-medium text-slate-800">{fmtDayTime(r.recordedAt || r.paidAt)}</div><div className={cn('font-medium', WITH[r.waitingWith]?.tone || 'text-amber-700')}>{WITH[r.waitingWith]?.row || 'Not verified'}</div>{r.waitingNote && <div className="max-w-[220px] text-[11px] leading-snug text-slate-500">{r.waitingNote}</div>}</>}
              </td>
              <td className={TD}>
                {r.student ? (
                  <button type="button" className="text-left font-medium text-indigo-700 hover:underline" onClick={() => onStudent(r.student._id)}>{r.student.name}</button>
                ) : <span className="font-medium text-slate-800">{r.centre?.name || '—'}</span>}
                <div className="text-xs text-slate-500">{r.student ? [r.student.enrollmentNumber, r.centre?.name].filter(Boolean).join(' · ') : 'Centre'}</div>
              </td>
              <td className={TD}>
                <span className={cn('inline-block rounded-full border px-2 py-0.5 text-xs font-medium', KIND_TONE[r.kind] || 'bg-slate-50 text-slate-700 border-slate-200')}>{r.kind === 'Fee' ? 'Course fee' : r.kind}</span>
                {r.docName && <div className="mt-0.5 max-w-[180px] truncate text-xs text-slate-500" title={r.docName}>{r.docName}</div>}
              </td>
              <td className={TD}>
                <div className="font-mono text-xs font-semibold text-slate-800">{r.utrRef || '—'}</div>
                <div className="text-xs text-slate-500">{[r.mode, r.mode === 'UPI' ? r.upiId : r.bankName].filter(Boolean).join(' · ')}</div>
              </td>
              <td className={cn(TD, 'whitespace-nowrap tabular-nums')}>{fmtDay(r.paidAt)}</td>
              <td className={cn(TD, 'whitespace-nowrap text-right font-semibold tabular-nums', tab === 'verified' ? 'text-emerald-700' : 'text-amber-700')}>{fmtMoney(r.amount)}</td>
              <td className={cn(TD, 'text-right')}>
                <div className="flex items-center justify-end gap-2">
                {tab === 'pending' && (r.canVerify ? (
                  <Button type="button" size="sm" className="h-8 gap-1 bg-emerald-600 px-3 text-white hover:bg-emerald-700" onClick={() => onVerify(r)} title="Verify this payment">
                    <BadgeCheck className="h-3.5 w-3.5"/>Verify
                  </Button>
                ) : (
                  // not with the accountant yet: say where it is instead of a button
                  <span className={cn('inline-flex h-8 items-center whitespace-nowrap rounded-full border px-3 text-xs font-semibold', WITH_TAG[r.waitingWith === 'Accountant' ? 'Adjust' : r.waitingWith] || WITH_TAG.Old)}
                    title={r.waitingNote || undefined}>
                    {r.waitingWith === 'Accountant' ? 'Adjust on Payment Desk' : (r.waitingWith === 'Old' ? 'Old record' : WITH[r.waitingWith]?.chip) || 'Not verified'}
                  </span>
                ))}
                {r.screenshot && (
                  <a href={`${MEDIA}${r.screenshot}`} target="_blank" rel="noreferrer" title="Payment screenshot"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-indigo-200 bg-indigo-50 text-indigo-600 hover:bg-indigo-100">
                    <Download className="h-3.5 w-3.5"/><span className="sr-only">Payment screenshot</span>
                  </a>
                )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function BankAccountPage() {
  const { accountId } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const from = params.get('from') || '', to = params.get('to') || '';
  const tab = params.get('tab') === 'pending' ? 'pending' : 'verified';
  const [bank, setBank] = useState(null);
  const [error, setError] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [toVerify, setToVerify] = useState(null);   // the payment being verified (confirm box)
  const [withF, setWithF] = useState('');            // Paid, not verified: one group only ('' = all)
  const [verifying, setVerifying] = useState(false);

  const loadBank = useCallback(() => {
    bankRecApi.accounts(dateParams(from, to))
      .then(d => {
        const b = (d.accounts || []).find(a => String(a._id) === accountId);
        if (b) { setBank(b); setError(''); }
        else setError('This bank was not found. It may have been removed.');
      })
      .catch(e => setError(e.message || 'Could not load the bank'));
  }, [accountId, from, to]);
  useEffect(() => { loadBank(); }, [loadBank]);

  const list = usePagedFetch(
    useCallback((page, limit) => bankRecApi.payments({ accountId, tab, page, limit, ...dateParams(from, to), ...(search ? { search } : {}), ...(tab === 'pending' && withF ? { with: withF } : {}) }), [accountId, tab, from, to, search, withF]),
    { limit: PAGE, deps: [accountId, tab, from, to, search, withF] }
  );
  useLiveRefresh(['payments', 'students', 'documents'], () => { loadBank(); list.reload(); });

  // verify one waiting payment: the same record the Fee Payments tab / the document's tab use, so it leaves them too
  const verifyNow = async () => {
    const r = toVerify;
    setVerifying(true);
    try {
      const out = await bankRecApi.verify({ kind: r.kind, parentId: r.parentId, txId: r.txId });
      toast.success(`${fmtMoney(r.amount)} verified${r.student ? ` — ${r.student.name}` : ''}`, { description: out.advanced ? 'All payments of this document are verified: it went on to Dispatch.' : 'It is verified everywhere (Fee Payments, the student, the centre).' });
      setToVerify(null);
      loadBank(); list.reload();
    } catch (e) { toast.error(e.message || 'Could not verify'); }
    finally { setVerifying(false); }
  };

  const setTab = v => setParams({ ...dateParams(from, to), ...(v === 'pending' ? { tab: 'pending' } : {}) }, { replace: true });
  const setDates = (f, t) => setParams({ ...dateParams(f, t), ...(tab === 'pending' ? { tab } : {}) }, { replace: true });
  const back = `/bank-reconciliation${from || to ? `?${new URLSearchParams(dateParams(from, to))}` : ''}`;
  const Icon = bank?.noAccount ? CircleHelp : bank?.mode === 'UPI' ? Smartphone : Landmark;
  const when = rangeText(from, to);

  return (
    <div className="space-y-4">
      <Link to={back} className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-700 hover:underline"><ArrowLeft className="h-4 w-4"/>All banks</Link>

      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      ) : !bank ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground"/></div>
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white"><Icon className="h-5 w-5"/></span>
              <div>
                <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold">{bank.label}
                  {!bank.isActive && !bank.removed && <span className="rounded-full border border-slate-200 bg-slate-50 px-2 text-xs font-medium text-slate-500">inactive</span>}
                </h1>
                <p className="text-sm text-muted-foreground">
                  {bank.noAccount ? 'Payments saved without choosing the bank they came into.'
                    : [bank.mode === 'UPI' ? 'UPI' : 'Bank transfer', bank.bankName, bank.accountNumber && `A/C ${bank.accountNumber}`, bank.ifscCode && `IFSC ${bank.ifscCode}`, bank.upiId, bank.accountHolder].filter(Boolean).join(' · ')}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <BankDateRange from={from} to={to} onChange={setDates}/>
              <BankStatementButton bank={bank} from={from} to={to}/>
            </div>
          </div>

          {/* what this bank received: verified, paid but not verified, and the two together */}
          <div className="grid gap-3 sm:grid-cols-3" aria-label={`Totals of ${bank.label}`}>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-800"><CheckCircle2 className="h-3.5 w-3.5"/>Verified</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-900">{fmtMoney(bank.verified.amount)}</div>
              <div className="text-xs tabular-nums text-emerald-700">{bank.verified.count} payment{bank.verified.count === 1 ? '' : 's'}</div>
            </div>
            <div className={cn('rounded-xl border px-4 py-3', bank.pending.count ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white')}>
              <div className={cn('flex items-center gap-1.5 text-xs font-medium', bank.pending.count ? 'text-amber-800' : 'text-slate-500')}><Clock className="h-3.5 w-3.5"/>Paid, not verified</div>
              <div className={cn('mt-1 text-2xl font-bold tabular-nums', bank.pending.count ? 'text-amber-900' : 'text-slate-500')}>{fmtMoney(bank.pending.amount)}</div>
              <div className={cn('text-xs tabular-nums', bank.pending.count ? 'text-amber-700' : 'text-slate-400')}>{bank.pending.count} payment{bank.pending.count === 1 ? '' : 's'}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600"><Icon className="h-3.5 w-3.5"/>Total received</div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{fmtMoney(bank.verified.amount + bank.pending.amount)}</div>
              <div className="text-xs tabular-nums text-slate-500">{bank.verified.count + bank.pending.count} payments · {when}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-1.5 text-sm text-slate-600"><CalendarDays className="h-4 w-4 text-slate-400"/>Payment dates: {when}</p>
            <form className="relative w-full sm:w-72" onSubmit={e => { e.preventDefault(); setSearch(searchInput.trim()); }}>
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
              <Input value={searchInput} onChange={e => { setSearchInput(e.target.value); if (!e.target.value) setSearch(''); }}
                onBlur={() => setSearch(searchInput.trim())} placeholder="Search student, centre, UTR…" className="pl-9 pr-9"/>
              {searchInput && (
                <button type="button" aria-label="Clear search" onClick={() => { setSearchInput(''); setSearch(''); }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="h-4 w-4"/></button>
              )}
            </form>
          </div>

          <Tabs value={tab} onValueChange={setTab}>
            <PanelTabsList label="Payments in this bank" tabs={[
              { val: 'verified', label: `Verified payments · ${fmtMoney(bank.verified.amount)}`, icon: CheckCircle2, count: bank.verified.count, dot: 'bg-emerald-500' },
              { val: 'pending', label: `Paid, not verified · ${fmtMoney(bank.pending.amount)}`, icon: Clock, count: bank.pending.count, dot: 'bg-amber-500' },
            ]}/>
            {['verified', 'pending'].map(t => (
              <TabsContent key={t} value={t} className="mt-3 space-y-2">
                {t === 'pending' && list.meta?.groups && (
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Who has it">
                    {[['', 'All', Object.values(list.meta.groups).reduce((a, b) => a + b, 0)], ...Object.entries(WITH).map(([k, v]) => [k.toLowerCase(), v.chip, list.meta.groups[k] || 0])].map(([k, name, n]) => (
                      <button key={k || 'all'} type="button" aria-pressed={withF === k} onClick={() => setWithF(k)}
                        className={cn('h-8 rounded-full border px-3 text-xs font-semibold transition-colors', withF === k ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300')}>
                        {name} <span className="tabular-nums opacity-80">{n}</span>
                      </button>
                    ))}
                  </div>
                )}
                {t === 'pending' && withF === 'accountant' && <p className="text-xs text-slate-500">Course fees here are the same payments as the accountant's <b>Fee Payments</b> tab; documents are the ones in the accountant's document tabs.</p>}
                {t === 'pending' && withF === 'old' && <p className="text-xs text-slate-500">These documents already moved on (delivered, dispatched, deleted…) but their payment was never marked verified. Verify the ones you find in the bank statement — only the payment is marked, the document stays where it is.</p>}
                <p className="text-sm text-muted-foreground">
                  {list.loading ? 'Loading…' : `${list.total} payment${list.total === 1 ? '' : 's'}${search ? ` matching "${search}"` : ''} · ${fmtMoney(list.meta?.amount)} · ${t === 'verified' ? 'last verified on top' : 'newest on top'}`}
                </p>
                {list.loading && !list.items.length ? (
                  <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground"/></div>
                ) : list.items.length === 0 ? (
                  <div className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
                    {t === 'verified' ? 'No verified payment in this bank' : 'Nothing waiting to be verified in this bank'}{search ? ` matching "${search}"` : ''} — {when}
                  </div>
                ) : (
                  <PaymentsTable rows={list.items} start={(list.page - 1) * PAGE} tab={t} onStudent={id => navigate(`/students/${id}`)} onVerify={setToVerify}/>
                )}
                <PagerBar page={list.page} pages={list.pages} total={list.total} loading={list.loading} onPage={list.setPage}/>
              </TabsContent>
            ))}
          </Tabs>
        </>
      )}

      <Dialog open={!!toVerify} onOpenChange={o => { if (!o && !verifying) setToVerify(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Verify this payment?</DialogTitle>
            <DialogDescription>Check it is in the bank statement first. It will be verified everywhere: it leaves the Fee Payments tab and counts as paid.</DialogDescription>
          </DialogHeader>
          {toVerify && (
            <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
              <div className="flex justify-between gap-3"><span className="text-slate-500">From</span><b className="text-right">{toVerify.student?.name || toVerify.centre?.name || '—'}</b></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">For</span><span className="text-right">{toVerify.kind === 'Fee' ? 'Course fee' : `Document${toVerify.docName ? ` · ${toVerify.docName}` : ''}`}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">UTR</span><span className="font-mono font-semibold">{toVerify.utrRef || '—'}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Paid on</span><span>{fmtDay(toVerify.paidAt)}</span></div>
              <div className="flex justify-between gap-3"><span className="text-slate-500">Bank</span><span className="text-right">{bank?.label}</span></div>
              <div className="flex justify-between gap-3 border-t border-slate-200 pt-1.5"><span className="text-slate-500">Amount</span><b className="tabular-nums text-emerald-700">{fmtMoney(toVerify.amount)}</b></div>
              {toVerify.waitingWith === 'Old' && <p className="pt-1 text-xs text-slate-600">Old record: {toVerify.waitingNote || 'the document already moved on'}. Only the payment is marked verified — the document stays where it is.</p>}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setToVerify(null)} disabled={verifying}>Cancel</Button>
            <Button className="bg-emerald-600 text-white hover:bg-emerald-700" onClick={verifyNow} disabled={verifying}>
              {verifying ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin"/> : <BadgeCheck className="mr-1.5 h-4 w-4"/>}Verify payment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
