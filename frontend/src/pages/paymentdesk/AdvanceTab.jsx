import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownCircle, ArrowUpCircle, History as HistoryIcon, Loader2, Paperclip, Plus, Search, Undo2, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { PagerBar } from '@/components/PagerBar';
import { deskApi, MEDIA } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Field, DownloadBtn, Pill, ScreenshotField, Spinner, Stat } from './shared';
import { fmt, fmtDate, selectCls, todayYmd, useDebounced, useDeskData, useMeta, TABLE_WRAP, TH, TD, ROW } from './helpers';

// A centre paid in advance (before its students were admitted): record it here, then adjust it against students later.
export function AdvanceDepositDialog({ initialCenterId = '', onClose, onSaved }) {
  const meta = useMeta();
  const accounts = (meta?.accounts || []).filter(a => a.isActive !== false);
  const [f, setF] = useState({ centerId: initialCenterId, amount: '', mode: 'UPI', utrRef: '', paidAt: todayYmd(), accountId: '', note: '' });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = patch => setF(p => ({ ...p, ...patch }));
  const ready = f.centerId && Number(f.amount) > 0 && f.utrRef.trim() && f.paidAt;
  const save = async () => {
    setBusy(true);
    try {
      const fd = new FormData();
      Object.entries(f).forEach(([k, v]) => fd.append(k, v ?? ''));
      if (file) fd.append('paymentScreenshot', file);
      const r = await deskApi.addAdvance(fd);
      toast.success(`Advance of ${fmt(Number(f.amount))} added. Centre balance is now ${fmt(r.balance)}.`);
      onSaved(f.centerId);
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={o => !o && !busy && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add advance payment</DialogTitle>
          <DialogDescription>Money a centre has paid in advance. It is kept in the centre's advance account and counted in the Bank Book on this date. Use it later when adjusting students.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Centre *" className="sm:col-span-2">
            <select className={selectCls} value={f.centerId} onChange={e => set({ centerId: e.target.value })}>
              <option value="">Select centre…</option>
              {(meta?.centers || []).map(c => <option key={c._id} value={c._id}>{c.name || c.organisationName}{c.city ? ` · ${c.city}` : ''}</option>)}
            </select>
          </Field>
          <Field label="Amount received (₹) *"><Input type="number" min="0" value={f.amount} onChange={e => set({ amount: e.target.value })} /></Field>
          <Field label="Date of UTR (payment date) *"><Input type="date" value={f.paidAt} onChange={e => set({ paidAt: e.target.value })} /></Field>
          <Field label="UTR / reference no. *" className="sm:col-span-2"><Input value={f.utrRef} onChange={e => set({ utrRef: e.target.value })} /></Field>
          <Field label="Mode">
            <select className={selectCls} value={f.mode} onChange={e => set({ mode: e.target.value })}><option value="UPI">UPI</option><option value="Bank Transfer">Bank Transfer</option></select>
          </Field>
          <Field label="Account name (received in)">
            <select className={selectCls} value={f.accountId} onChange={e => { const a = accounts.find(x => x._id === e.target.value); set({ accountId: e.target.value, mode: a?.mode || f.mode }); }}>
              <option value="">— Not specified —</option>{accounts.map(a => <option key={a._id} value={a._id}>{a.label} ({a.mode})</option>)}
            </select>
          </Field>
          <Field label="Note (optional)" className="sm:col-span-2"><Input value={f.note} onChange={e => set({ note: e.target.value })} placeholder="e.g. advance for the January batch" /></Field>
        </div>
        <ScreenshotField file={file} onFile={setFile} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={save} disabled={busy || !ready}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save advance</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// one movement of the advance: money received, or money adjusted to students
function Movement({ e, busy, onReverse }) {
  const dep = e.kind === 'Deposit', gone = e.status === 'Reversed';
  const students = e.settlement?.students || (e.student ? [{ studentId: e.student._id, name: e.student.name, enrollmentNumber: e.student.enrollmentNumber, amount: e.amount }] : []);
  return (
    <li className={cn('rounded-xl border p-3', gone ? 'border-slate-200 bg-slate-50 text-slate-400' : dep ? 'border-emerald-200 bg-emerald-50/50' : 'border-amber-200 bg-amber-50/50')}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          {dep ? <ArrowDownCircle className={cn('mt-0.5 h-5 w-5 shrink-0', gone ? 'text-slate-400' : 'text-emerald-600')} /> : <ArrowUpCircle className={cn('mt-0.5 h-5 w-5 shrink-0', gone ? 'text-slate-400' : 'text-amber-600')} />}
          <div>
            <div className="text-sm font-semibold">{dep ? 'Advance received' : `Adjusted to ${students.length} student${students.length === 1 ? '' : 's'}`}{gone && <span className="ml-2"><Pill tone="bg-red-50 text-red-700 border-red-200">reversed</Pill></span>}</div>
            <div className="text-xs text-slate-500">{fmtDate(e.date)}{e.recordedBy && <> · entered by {e.recordedBy}</>}</div>
          </div>
        </div>
        <div className="text-right">
          <div className={cn('text-base font-semibold tabular-nums', !gone && (dep ? 'text-emerald-700' : 'text-amber-700'), gone && 'line-through')}>{dep ? '+' : '−'}{fmt(e.amount)}</div>
          {e.balanceAfter !== null && <div className="whitespace-nowrap text-[11px] text-slate-500">balance {fmt(e.balanceAfter)}</div>}
        </div>
      </div>

      {dep && (
        <div className="mt-2 pl-7 text-xs text-slate-600">
          {e.mode} · UTR <b>{e.utrRef}</b>{e.accountName && <> · {e.accountName}</>}
          {e.screenshot && <a className="ml-2 inline-flex items-center text-indigo-600 underline" href={`${MEDIA}${e.screenshot}`} target="_blank" rel="noreferrer"><Paperclip className="mr-0.5 h-3 w-3" />screenshot</a>}
        </div>
      )}
      {!dep && students.length > 0 && (
        <ul className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {students.map((x, i) => (
            <li key={i} className="flex items-center justify-between gap-3 px-3 py-1.5 text-sm">
              <span className="min-w-0">
                {x.studentId ? <Link to={`/students/${x.studentId}`} className="font-medium hover:text-indigo-700 hover:underline">{x.name}</Link> : <span className="font-medium">{x.name}</span>}
                {x.enrollmentNumber && <span className="ml-1.5 text-xs text-slate-500">{x.enrollmentNumber}</span>}
              </span>
              <span className="tabular-nums">{fmt(x.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      {e.note && <div className="mt-1.5 pl-7 text-xs text-slate-500">{e.note}</div>}
      {gone && <div className="mt-1.5 pl-7 text-xs text-red-600">Reversed by {e.reversedBy || '—'}{e.reversalReason ? `: ${e.reversalReason}` : ''}</div>}

      {!gone && (
        <div className="mt-1 flex justify-end">
          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-red-600" disabled={busy} onClick={() => onReverse(e)} title={dep ? 'Undo this advance entry' : 'Undo: the payment is removed from the student(s) and the amount returns to the advance'}>
            <Undo2 className="mr-1 h-3.5 w-3.5" />Reverse
          </Button>
        </div>
      )}
    </li>
  );
}

// the right-side panel: every advance received from a centre and where it was adjusted, newest first
function History({ centerId, name, version, onAdd, onChanged }) {
  const { data, loading, reload } = useDeskData(() => deskApi.advanceHistory(centerId), [centerId, version]);
  const [busy, setBusy] = useState('');
  const [show, setShow] = useState('all');
  const reverse = async e => {
    const what = e.settlement
      ? `Reverse this adjustment of ${fmt(e.amount)}? It is removed from all ${e.settlement.studentCount} student(s) and the amount goes back to the advance.`
      : `Reverse this ${e.kind === 'Deposit' ? 'advance' : 'use'} of ${fmt(e.amount)}?`;
    const why = window.prompt(`${what} Reason (optional):`, '');
    if (why === null) return;
    setBusy(e._id);
    try { await (e.settlement ? deskApi.reverseSettlement(e.settlement._id, why) : deskApi.reverseAdvance(e._id, why)); toast.success('Entry reversed. The balance is updated.'); reload(); onChanged(); }
    catch (err) { toast.error(err.message); } finally { setBusy(''); }
  };
  const entries = data?.entries || [];
  const count = kind => entries.filter(e => e.kind === kind).length;
  const shown = show === 'all' ? entries : entries.filter(e => e.kind === show);

  return (
    <>
      <SheetHeader className="border-b border-slate-200 px-5 py-4 text-left">
        <SheetTitle className="flex items-center gap-2 pr-8"><HistoryIcon className="h-5 w-5 text-indigo-600" />{data?.center.name || name}</SheetTitle>
        <SheetDescription>Advance received from this centre and where it was adjusted</SheetDescription>
      </SheetHeader>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {loading && !data ? <Spinner /> : data && (
          <>
            <div className="grid grid-cols-3 gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-3">
              <Stat label="Received" value={fmt(data.deposited)} tone="text-emerald-700" />
              <Stat label="Adjusted" value={fmt(data.used)} tone="text-amber-700" />
              <Stat label="Balance" value={fmt(data.balance)} tone={data.balance > 0 ? 'text-indigo-700' : 'text-slate-500'} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex overflow-hidden rounded-md border" role="group" aria-label="Show">
                {[['all', 'All', entries.length], ['Deposit', 'Received', count('Deposit')], ['Used', 'Adjusted', count('Used')]].map(([k, l, n]) => (
                  <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)}
                    className={cn('px-3 py-1.5 text-xs font-medium', show === k ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50')}>{l} · {n}</button>
                ))}
              </div>
              <div className="flex gap-2">
                <DownloadBtn path="/payment-desk/advance/export.csv" params={{ centerId }} label="CSV" />
                <Button size="sm" onClick={onAdd}><Plus className="mr-1 h-3.5 w-3.5" />Add advance</Button>
              </div>
            </div>
            {shown.length === 0 && <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-400">{show === 'Deposit' ? 'No advance received yet' : show === 'Used' ? 'Nothing adjusted from the advance yet' : 'No advance activity for this centre yet'}</div>}
            <ul className="space-y-3">
              {shown.map(e => <Movement key={e._id} e={e} busy={busy === e._id} onReverse={reverse} />)}
            </ul>
          </>
        )}
      </div>
    </>
  );
}

const PER_PAGE = 20;

export default function AdvanceTab() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q, 300);
  const [panel, setPanel] = useState({ id: '', open: false });   // centre whose history is in the side panel
  const [version, setVersion] = useState(0);                      // bumped when an advance is added, to re-read the panel
  const showHistory = id => setPanel({ id: String(id), open: true });
  const [adding, setAdding] = useState(null);           // null | centreId ('' = choose in the dialog)
  const { data, loading, reload } = useDeskData(() => deskApi.advanceSummary({ search: dq }), [dq]);
  const centres = useMemo(() => data?.centres || [], [data]);
  const picked = centres.find(c => String(c.centerId) === panel.id);
  // the whole list comes at once (highest balance first); the table shows one page of it, the totals and CSV all of it
  const pages = Math.max(1, Math.ceil(centres.length / PER_PAGE));
  const at = Math.min(page, pages);
  const shown = centres.slice((at - 1) * PER_PAGE, at * PER_PAGE);

  return (
    <div className="space-y-4">
      <Card><CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 font-semibold"><Wallet className="h-4 w-4 text-indigo-600" />Centre advance accounts</h3>
            <p className="text-xs text-slate-500">Money centres paid in advance. It goes down as you adjust it against students. Click a centre to see its history.</p>
          </div>
          <div className="flex gap-2">
            <DownloadBtn path="/payment-desk/advance/export.csv" params={{}} label="Balances CSV" />
            <Button className="bg-gradient-to-r from-indigo-600 to-violet-600 font-semibold" onClick={() => setAdding('')}><Plus className="mr-1.5 h-4 w-4" />Add advance</Button>
          </div>
        </div>
        {data && (
          <div className="flex flex-wrap gap-8 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <Stat label="Advance received" value={fmt(data.totals.deposited)} tone="text-emerald-700" />
            <Stat label="Used for students" value={fmt(data.totals.used)} tone="text-amber-700" />
            <Stat label="Total balance (all centres)" value={fmt(data.totals.balance)} tone="text-indigo-700" />
          </div>
        )}
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input className="pl-9" placeholder="Search centre…" value={q} onChange={e => { setQ(e.target.value); setPage(1); }} />
        </div>
      </CardContent></Card>

      <div className={TABLE_WRAP}>
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-slate-50"><tr>
            <th className={TH}>Centre</th><th className={cn(TH, 'text-right')}>Advance received</th><th className={cn(TH, 'text-right')}>Used</th><th className={cn(TH, 'text-right')}>Balance</th><th className={TH}>Last activity</th><th className={TH} />
          </tr></thead>
          <tbody>
            {loading && !data && <tr><td colSpan={6}><Spinner /></td></tr>}
            {data && centres.length === 0 && <tr><td colSpan={6} className="p-10 text-center text-slate-400">No centres found</td></tr>}
            {shown.map(c => (
              <tr key={c.centerId} className={cn(ROW, 'cursor-pointer', panel.open && panel.id === String(c.centerId) && 'bg-indigo-50/60')} onClick={() => showHistory(c.centerId)} title={`History of ${c.name}`}>
                <td className={TD}><div className="font-medium">{c.name}</div><div className="text-xs text-slate-500">{c.city}</div></td>
                <td className={cn(TD, 'text-right tabular-nums text-emerald-700')}>{fmt(c.deposited)}</td>
                <td className={cn(TD, 'text-right tabular-nums text-amber-700')}>{fmt(c.used)}</td>
                <td className={cn(TD, 'text-right text-base font-semibold tabular-nums', c.balance > 0 ? 'text-indigo-700' : 'text-slate-400')}>{fmt(c.balance)}</td>
                <td className={cn(TD, 'whitespace-nowrap text-xs')}>
                  <button type="button" className={cn('inline-flex items-center gap-1.5', c.lastActivity ? 'font-medium text-indigo-600 hover:underline' : 'text-slate-400 hover:text-indigo-600')} aria-label={`History of ${c.name}`}>
                    <HistoryIcon className="h-3.5 w-3.5" />{c.lastActivity ? fmtDate(c.lastActivity) : '—'}
                  </button>
                </td>
                <td className={cn(TD, 'text-right')}>
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={e => { e.stopPropagation(); setAdding(String(c.centerId)); }}><Plus className="mr-1 h-3.5 w-3.5" />Add advance</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PagerBar page={at} pages={pages} total={centres.length} onPage={setPage} />

      <Sheet open={panel.open} onOpenChange={o => setPanel(p => ({ ...p, open: o }))}>
        <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-xl">
          {panel.id && <History key={panel.id} centerId={panel.id} name={picked?.name || 'Centre'} version={version} onAdd={() => setAdding(panel.id)} onChanged={reload} />}
        </SheetContent>
      </Sheet>

      {adding !== null && <AdvanceDepositDialog initialCenterId={adding} onClose={() => setAdding(null)} onSaved={id => { setAdding(null); setVersion(v => v + 1); showHistory(id); reload(); }} />}
    </div>
  );
}
