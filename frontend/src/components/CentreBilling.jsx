import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Loader2, MessageSquareWarning, Paperclip, Receipt, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { centreBillingApi, paymentQueriesApi } from '@/lib/api';
import { openCentreBill } from '@/lib/billPrint';
import { refreshNavCounts } from '@/lib/navCounts';
import { useLiveRefresh } from '@/lib/realtime';
import { RequeryButton } from '@/components/RequeryButton';
import { EtaChip } from '@/components/EtaChip';

// Centre Billing: a bill to the centre for many of its students at once (like the Invoice page). Only verified
// payments count as paid; payments still waiting for verification are shown (and listed on the bill), and each can be
// ticked to count as paid on that bill. The bill is sent to the centre's Viewer Counselor with a payment query — one
// open query per centre: a newer bill is sent on that same query.

const money = v => `₹${(Number(v) || 0).toLocaleString('en-IN')}`;
const fmtDt = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const students = n => `${n} student${n === 1 ? '' : 's'}`;
const sumOf = list => list.reduce((s, p) => s + (Number(p.amount) || 0), 0);

function centreQueryMessage(center, bill) {
  const split = bill.docDue > 0 ? ` (course fee ${money(bill.feeDue)} + document charges ${money(bill.docDue)})` : '';
  return `${center?.name || 'Centre'}${center?.city ? ` (${center.city})` : ''}: Bill ${bill.billNo} — ${bill.studentCount} student${bill.studentCount === 1 ? '' : 's'}, ${money(bill.grandDue)} due${split}. Please talk to the centre and get it paid.`;
}

function Tile({ label, value, sub, tone = 'slate' }) {
  const tones = {
    slate: 'border-slate-200 bg-slate-50 text-slate-900',
    amber: 'border-amber-200 bg-amber-50 text-amber-800',
    blue: 'border-blue-200 bg-blue-50 text-blue-800',
  };
  return (
    <div className={`rounded-xl border px-3 py-2 ${tones[tone]}`}>
      <div className="text-xs font-semibold opacity-80">{label}</div>
      <div className="text-lg font-bold tabular-nums">{value}</div>
      {sub && <div className="text-[11px] opacity-80">{sub}</div>}
    </div>
  );
}

// Generate a centre bill for the chosen students
export function CentreBillDialog({ centerId, center, studentIds, period, openQuery, onClose, onMade }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [include, setInclude] = useState([]);     // payments waiting for verification to count as paid on this bill
  const [note, setNote] = useState('');
  const [sendOnQuery, setSendOnQuery] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    centreBillingApi.preview(centerId, studentIds)
      .then(d => { if (alive) setData(d); })
      .catch(e => { if (alive) setError(e.message || 'Could not load the students'); });
    return () => { alive = false; };
  }, [centerId, studentIds]);

  const isTicked = p => include.includes(p._id);
  const tick = (id, on) => setInclude(prev => (on ? [...new Set([...prev, id])] : prev.filter(x => x !== id)));

  // what each student owes with the ticked payments counted as paid (the same sums the server makes)
  const rows = useMemo(() => {
    const on = new Set(include);
    return (data?.students || []).map(r => {
      const mine = (data.waiting || []).filter(p => p.student === r.student && on.has(p._id));
      const feeTicked = sumOf(mine.filter(p => !p.docId));
      const feeDue = Math.max(0, r.netFee - r.feePaid - feeTicked);
      const docDue = (r.docs || []).reduce((t, d) => t + Math.max(0, d.chargeFee - d.paid - sumOf(mine.filter(p => p.docId === d._id))), 0);
      return { ...r, feeDue, docDue, grandDue: feeDue + docDue, counted: sumOf(mine) };
    });
  }, [data, include]);
  const inBill = rows.filter(r => r.grandDue > 0);
  const total = k => inBill.reduce((t, r) => t + (Number(r[k]) || 0), 0);
  const waiting = data?.waiting || [];
  const waitingTotal = sumOf(waiting);
  const tickedTotal = sumOf(waiting.filter(isTicked));
  const allTicked = waiting.length > 0 && waiting.every(isTicked);
  const feeNotSet = rows.filter(r => !r.feeSet);

  async function generate() {
    setBusy(true);
    try {
      const made = await centreBillingApi.createBill(centerId, {
        studentIds: inBill.map(r => r.student), includePending: include, note: note.trim(), period,
      });
      const madeText = `Bill ${made.billNo} made — ${students(made.studentCount)}, ${money(made.grandDue)} due`;
      let attached = false;
      if (openQuery && sendOnQuery) {
        try {
          await paymentQueriesApi.attachBill(openQuery._id, made._id, note.trim());
          attached = true;
        } catch (e) { toast.error(`${madeText}, but it could not be sent on the query: ${e.message}`); }
      }
      toast.success(attached ? `${madeText} · sent on the open payment query` : madeText, {
        action: { label: 'Open bill', onClick: () => openCentreBill(made) },
      });
      onMade(made);
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  }

  return (
    <Dialog open onOpenChange={v => { if (!v && !busy) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Receipt className="h-5 w-5 text-indigo-600"/>Generate bill — {center?.name || 'Centre'}</DialogTitle>
        </DialogHeader>
        {error ? (
          <p className="rounded-lg bg-red-50 px-3 py-6 text-center text-sm text-red-700">{error}</p>
        ) : !data ? (
          <div className="flex h-48 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-slate-400"/></div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-4">
              <Tile label="Students in the bill" value={inBill.length} sub={rows.length > inBill.length ? `${rows.length - inBill.length} with nothing due left out` : `of ${rows.length} chosen`}/>
              <Tile label="Course fee due" value={money(total('feeDue'))}/>
              <Tile label="Document charges due" value={money(total('docDue'))}/>
              <Tile label="Bill total due" value={money(total('grandDue'))} tone="amber"/>
            </div>
            {period && <p className="text-xs text-slate-500">Students: {period}</p>}
            {feeNotSet.length > 0 && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                The course fee is not set for {feeNotSet.length} student{feeNotSet.length === 1 ? '' : 's'} ({feeNotSet.slice(0, 3).map(r => r.name).join(', ')}{feeNotSet.length > 3 ? '…' : ''}) — their course fee is not in the bill. Set it first (Edit on Centre Billing, or on the student page).
              </p>
            )}

            <div className="max-h-72 overflow-auto rounded-xl border border-slate-200">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-slate-100 text-xs text-slate-600">
                  <tr>
                    <th className="px-3 py-2 text-left">Student</th>
                    <th className="px-3 py-2 text-right">Course fee due</th>
                    <th className="px-3 py-2 text-right">Doc due</th>
                    <th className="px-3 py-2 text-right">Total due</th>
                    <th className="px-3 py-2 text-right text-blue-700">Waiting for verification</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map(r => (
                    <tr key={r.student} className={r.grandDue > 0 ? '' : 'bg-slate-50 text-slate-400'}>
                      <td className="px-3 py-1.5">
                        <div className="font-medium">{r.name}</div>
                        <div className="text-[11px] text-slate-500">{[r.enrollmentNumber, r.courseName].filter(Boolean).join(' · ')}{r.grandDue > 0 ? '' : ' · nothing due — not in the bill'}{!r.feeSet ? ' · course fee not set' : ''}</div>
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{money(r.feeDue)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{money(r.docDue)}</td>
                      <td className="px-3 py-1.5 text-right font-semibold tabular-nums text-amber-800">{money(r.grandDue)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-blue-700">
                        {r.pending > 0 ? money(r.pending) : '—'}
                        {r.counted > 0 && <div className="text-[11px] font-semibold">{money(r.counted)} counted as paid</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {waiting.length > 0 && (
              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-blue-700">Payments waiting for verification ({waiting.length}) — {money(waitingTotal)}</h3>
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">
                    <input type="checkbox" checked={allTicked} onChange={e => setInclude(e.target.checked ? waiting.map(p => p._id) : [])} className="h-4 w-4 accent-indigo-600"/>
                    Count all as paid in the bill
                  </label>
                </div>
                <p className="mb-1.5 text-xs text-slate-500">Received, but not verified yet — not counted as paid and not in the ledger. Tick one to count it as paid on this bill: the bill then shows it like any other payment (nothing about verification is printed); in the CRM it stays unverified.</p>
                <ul className="max-h-56 divide-y overflow-auto rounded-xl border border-blue-200 text-sm">
                  {waiting.map(p => (
                    <li key={p._id} className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 ${isTicked(p) ? 'bg-blue-50/60' : ''}`}>
                      <span className="min-w-0">
                        <b className="text-slate-800">{p.studentName}</b>
                        <span className="text-slate-500"> · {p.forWhat} · {fmtDt(p.paidAt)} · {p.mode || '—'}{p.utrRef ? ` · ${p.utrRef}` : ''}</span>
                      </span>
                      <span className="flex items-center gap-3">
                        <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">
                          <input type="checkbox" checked={isTicked(p)} onChange={e => tick(p._id, e.target.checked)} className="h-4 w-4 accent-indigo-600"/>
                          Count as paid in the bill
                        </label>
                        <span className={`tabular-nums ${isTicked(p) ? 'font-semibold text-blue-700' : 'text-slate-400'}`}>{money(p.amount)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
                {tickedTotal > 0 && <p className="mt-1 text-xs text-blue-700">{money(tickedTotal)} waiting for verification will be counted as paid on this bill.</p>}
              </div>
            )}

            <div className="space-y-2 rounded-xl border border-slate-200 p-3">
              <div>
                <Label className="text-xs text-slate-500">Note on the bill (optional)</Label>
                <Input value={note} onChange={e => setNote(e.target.value)} maxLength={500} placeholder="e.g. November admissions" className="mt-1"/>
              </div>
              {openQuery && inBill.length > 0 && (
                <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900">
                  <input type="checkbox" checked={sendOnQuery} onChange={e => setSendOnQuery(e.target.checked)} className="h-4 w-4 accent-violet-600"/>
                  Send the new bill on the open payment query of this centre (since {fmtDt(openQuery.createdAt)}) — no new query is made
                </label>
              )}
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
                <Button className="bg-indigo-600 hover:bg-indigo-700" disabled={busy || !inBill.length} onClick={generate}>
                  {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin"/> : <Receipt className="mr-1.5 h-4 w-4"/>}
                  {inBill.length ? `Generate bill — ${money(total('grandDue'))} (${inBill.length} student${inBill.length === 1 ? '' : 's'})` : 'Nothing is due — no bill to make'}
                </Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

// The centre's bills and its payment query (on the Centre Billing page)
export function CentreBillsPanel({ centerId, canBill, showQueriesLink, reloadKey, onState }) {
  const onStateRef = useRef(onState);
  useEffect(() => { onStateRef.current = onState; });
  const [data, setData] = useState(null);
  const [ownKey, setOwnKey] = useState(0);
  const [billId, setBillId] = useState('');
  const [message, setMessage] = useState('');
  const [edited, setEdited] = useState(false);
  const [attachNote, setAttachNote] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState('');

  useEffect(() => {
    let alive = true;
    centreBillingApi.list(centerId)
      .then(d => {
        if (!alive) return;
        setData(d);
        setBillId(prev => (d.bills.find(b => b._id === prev) || d.bills[0])?._id || '');
        onStateRef.current?.(d);
      })
      .catch(() => { if (alive) setData(prev => prev || { bills: [], openQuery: null, viewers: [] }); });
    return () => { alive = false; };
  }, [centerId, reloadKey, ownKey]);
  const reload = () => setOwnKey(k => k + 1);
  useLiveRefresh(['payment-queries'], reload);   // a query updated / closed, or a bill made, by someone else

  if (!data) return null;
  const { bills, openQuery, viewers, center } = data;
  const bill = bills.find(b => b._id === billId) || null;
  const shownMessage = edited ? message : (bill ? centreQueryMessage(center, bill) : '');
  const list = showAll ? bills : bills.slice(0, 4);

  async function sendQuery() {
    setBusy('query');
    try {
      await paymentQueriesApi.create({ centreBillId: bill._id, message: shownMessage.trim() });
      toast.success(`Query sent to ${viewers.map(v => v.name).join(', ')} with bill ${bill.billNo}`);
      setEdited(false);
      refreshNavCounts();
      reload();
    } catch (e) { toast.error(e.message); } finally { setBusy(''); }
  }

  async function attach() {
    setBusy('attach');
    try {
      await paymentQueriesApi.attachBill(openQuery._id, bill._id, attachNote.trim());
      toast.success(`Bill ${bill.billNo} sent on the open payment query`);
      setAttachNote('');
      reload();
    } catch (e) { toast.error(e.message); } finally { setBusy(''); }
  }

  return (
    <section className="rounded-xl border bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><FileText className="h-4 w-4 text-indigo-600"/>Centre bills &amp; payment query</h2>
        {showQueriesLink && <Button asChild variant="outline" size="sm"><Link to="/payment-queries">Open Payment Queries</Link></Button>}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <div className="mb-1.5 text-xs font-semibold text-slate-500">Bills ({bills.length})</div>
          {bills.length === 0 ? (
            <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-slate-500">
              No bill made for this centre yet.{canBill ? ' Tick students in the sheet (or none for all shown) and click Generate bill.' : ''}
            </p>
          ) : (
            <ul className="space-y-1.5" aria-label="Centre bills">
              {list.map(b => (
                <li key={b._id}>
                  <label className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm ${canBill ? 'cursor-pointer' : ''} ${canBill && b._id === billId ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                    {canBill && <input type="radio" name="centre-bill" checked={b._id === billId} onChange={() => { setBillId(b._id); setEdited(false); }} className="accent-indigo-600"/>}
                    <span className="font-semibold text-slate-900">{b.billNo}</span>
                    <span className="text-xs text-slate-500">{fmtDt(b.createdAt)}{b.createdBy?.name ? ` · ${b.createdBy.name}` : ''}{b.note ? ` · ${b.note}` : ''}</span>
                    <span className="text-xs font-semibold tabular-nums text-amber-800">{students(b.studentCount)} · {money(b.grandDue)} due</span>
                    {b.unverifiedIncluded > 0 && <span className="rounded bg-blue-50 px-1.5 text-[11px] font-semibold text-blue-700">incl. {money(b.unverifiedIncluded)} not yet verified</span>}
                    {openQuery && String(openQuery.centreBill?._id || '') === b._id && <span className="rounded bg-violet-50 px-1.5 text-[11px] font-semibold text-violet-700">on the open query</span>}
                    {b.period && <span className="w-full text-[11px] text-slate-400">{b.period}</span>}
                    <Button type="button" variant="ghost" size="sm" className="ml-auto h-7" onClick={e => { e.preventDefault(); openCentreBill(b._id); }}>Open</Button>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {bills.length > 4 && (
            <button type="button" className="mt-1.5 text-xs font-semibold text-indigo-600 hover:underline" onClick={() => setShowAll(v => !v)}>
              {showAll ? 'Show fewer' : `Show all ${bills.length} bills`}
            </button>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500"><MessageSquareWarning className="h-3.5 w-3.5 text-violet-600"/>Payment query to the Viewer Counselor</div>
          {openQuery ? (
            <div className="space-y-2 rounded-lg border border-violet-200 bg-violet-50/50 px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-violet-900">Open query</span>
                <span className="text-slate-700">since {fmtDt(openQuery.createdAt)}{openQuery.raisedBy?.name ? ` · ${openQuery.raisedBy.name}` : ''}</span>
                {openQuery.centreBill && <span className="rounded bg-indigo-50 px-1.5 text-xs font-semibold text-indigo-700">bill on it: {openQuery.centreBill.billNo} · {money(openQuery.centreBill.grandDue)} due</span>}
                <EtaChip etaAt={openQuery.etaAt} etaNote={openQuery.etaNote}/>
                {openQuery.requeryCount > 0 && <span className="rounded bg-red-600 px-1.5 text-[11px] font-bold text-white">Re-queried{openQuery.requeryCount > 1 ? ` ×${openQuery.requeryCount}` : ''} {fmtDt(openQuery.requeriedAt)}</span>}
                {canBill && <RequeryButton queryId={openQuery._id} subject={center?.name} count={openQuery.requeryCount || 0} onDone={reload} className="ml-auto h-8 bg-white"/>}
              </div>
              {canBill && bill && String(openQuery.centreBill?._id || '') !== bill._id && (
                <div className="flex flex-wrap items-center gap-2">
                  <Input value={attachNote} onChange={e => setAttachNote(e.target.value)} maxLength={500} placeholder="Message with the new bill (optional)" className="h-9 flex-1 basis-56 bg-white"/>
                  <Button size="sm" className="h-9 bg-violet-600 hover:bg-violet-700" disabled={!!busy} onClick={attach}>
                    {busy === 'attach' ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin"/> : <Paperclip className="mr-1.5 h-3.5 w-3.5"/>}Send {bill.billNo} on this query
                  </Button>
                </div>
              )}
              <p className="text-xs text-slate-500">One query per centre: a new bill is sent on this same query (it shows there as an update and the Viewer Counselor is told). Still not paid? <b>Re-query</b> — it goes to the top of the Viewer Counselor's list. Once it is closed, a new query can be sent.</p>
            </div>
          ) : !canBill ? (
            <p className="text-sm text-slate-500">No open payment query for this centre.</p>
          ) : !viewers.length ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">No Viewer Counselor is assigned to this centre — ask Admin to assign one.</p>
          ) : !bill ? (
            <p className="text-sm text-slate-500">Generate a bill first — it is sent with the query.</p>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-slate-500">Goes to <b className="text-slate-700">{viewers.map(v => v.name).join(', ')}</b> (Viewer Counselor of the centre) with bill <b className="text-slate-700">{bill.billNo}</b> attached.</p>
              <Textarea value={shownMessage} onChange={e => { setEdited(true); setMessage(e.target.value); }} rows={3} maxLength={1000}/>
              <Button className="bg-violet-600 hover:bg-violet-700" disabled={!!busy || !shownMessage.trim()} onClick={sendQuery}>
                {busy === 'query' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin"/> : <Send className="mr-1.5 h-4 w-4"/>}Send query with {bill.billNo}
              </Button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
