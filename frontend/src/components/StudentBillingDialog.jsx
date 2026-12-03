import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, FileText, Loader2, MessageSquareWarning, Paperclip, Receipt, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { paymentQueriesApi, studentBillingApi } from '@/lib/api';
import { openBill } from '@/lib/billPrint';
import { refreshNavCounts } from '@/lib/navCounts';
import { RequeryButton } from '@/components/RequeryButton';
import { EtaChip } from '@/components/EtaChip';

// A student's billing, opened from the Admission Timeline: what is still due (verified payments only), the bills
// made so far, and the payment query to the centre's Viewer Counselor with a bill attached.
// A payment still waiting for verification can be ticked to count as paid on the next bill (it stays unverified
// everywhere else). One open query per student: a newer bill is attached to that same query (re-bill), not sent as
// another query. Once it is closed, a new query can be sent.

const money = v => `₹${(Number(v) || 0).toLocaleString('en-IN')}`;
const fmtDt = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const sumOf = list => list.reduce((s, p) => s + (Number(p.amount) || 0), 0);

function queryMessage(data, bill) {
  const s = data.student;
  const details = [s.enrollmentNumber, [s.courseName, s.courseYear].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
  const split = bill.docDue > 0 ? ` (course fee ${money(bill.course?.due)} + document charges ${money(bill.docDue)})` : '';
  return `${s.name}${details ? ` (${details})` : ''} · ${s.center?.name || ''}: Bill ${bill.billNo} — ${money(bill.grandDue)} due${split}. Please talk to the centre and get it paid.`;
}

function Tile({ label, total, paid, due, strong }) {
  return (
    <div className={`rounded-xl border p-3 ${strong ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-slate-50'}`}>
      <div className="text-xs font-semibold text-slate-500">{label}</div>
      <div className={`mt-0.5 text-lg font-bold tabular-nums ${due > 0 ? 'text-amber-800' : 'text-emerald-700'}`}>{due > 0 ? `${money(due)} due` : 'Nothing due'}</div>
      <div className="text-xs tabular-nums text-slate-500">paid {money(paid)} of {money(total)}</div>
    </div>
  );
}

// a payment: verified, or waiting for verification with a tick to count it as paid on the bill
function PaymentRow({ p, pending, ticked, onTick }) {
  const text = `${fmtDt(p.paidAt)} · ${p.mode || '—'}${p.utrRef ? ` · ${p.utrRef}` : ''}`;
  if (!pending) {
    return (
      <li className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <span className="text-slate-600">{text}</span>
        <span className="font-semibold tabular-nums text-emerald-700">{money(p.amount)}</span>
      </li>
    );
  }
  return (
    <li className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 ${ticked ? 'bg-blue-50/60' : ''}`}>
      <span className={ticked ? 'text-slate-700' : 'text-slate-400'}>
        {text}
        <span className="ml-1.5 rounded bg-blue-50 px-1.5 text-[11px] font-semibold text-blue-700">waiting for verification</span>
      </span>
      <span className="flex items-center gap-3">
        <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">
          <input type="checkbox" checked={ticked} onChange={e => onTick(e.target.checked)} className="h-4 w-4 accent-indigo-600"/>
          Count as paid in the bill
        </label>
        <span className={`tabular-nums ${ticked ? 'font-semibold text-blue-700' : 'text-slate-400 line-through'}`}>{money(p.amount)}</span>
      </span>
    </li>
  );
}

export function StudentBillingDialog({ studentId, onClose }) {
  const [data, setData] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [billId, setBillId] = useState('');       // the bill to send with a query
  const [include, setInclude] = useState([]);     // payments waiting for verification to count as paid on the next bill
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [edited, setEdited] = useState(false);    // the query message follows the chosen bill until it is edited
  const [sendOnQuery, setSendOnQuery] = useState(true);   // a new bill goes on the open query at once
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    studentBillingApi.get(studentId)
      .then(d => {
        if (!alive) return;
        setData(d);
        setBillId(prev => (d.bills.find(b => b._id === prev) || d.bills[0])?._id || '');   // keep the chosen bill, else the newest
        const waiting = new Set([...d.course.pendingPayments, ...d.documents.flatMap(x => x.pendingPayments)].map(p => p._id));
        setInclude(prev => prev.filter(x => waiting.has(x)));
      })
      .catch(e => { if (alive) setError(e.message || 'Could not load the billing'); });
    return () => { alive = false; };
  }, [studentId, reloadKey]);
  const reload = () => setReloadKey(k => k + 1);
  const tick = (paymentId, on) => setInclude(prev => (on ? [...new Set([...prev, paymentId])] : prev.filter(x => x !== paymentId)));

  const bill = data?.bills.find(b => b._id === billId) || null;
  const openQueries = data?.openQueries || [];   // one per student (older data may have more)
  const openQuery = openQueries[0] || null;
  const shownMessage = edited ? message : (data && bill ? queryMessage(data, bill) : '');

  // what the next bill will say, with the ticked payments counted as paid
  const picked = list => list.filter(p => include.includes(p._id));
  const course = data?.course;
  const courseTicked = data ? sumOf(picked(course.pendingPayments)) : 0;
  const docsTicked = data ? data.documents.reduce((s, d) => s + sumOf(picked(d.pendingPayments)), 0) : 0;
  const nextDue = data
    ? Math.max(0, course.netFee - course.paid - courseTicked)
      + data.documents.reduce((s, d) => s + Math.max(0, d.chargeFee - d.paid - sumOf(picked(d.pendingPayments))), 0)
    : 0;
  const ticked = courseTicked + docsTicked;

  async function makeBill() {
    setBusy('bill');
    try {
      const made = await studentBillingApi.createBill(studentId, { note: note.trim(), includePending: include });
      const madeText = `Bill ${made.billNo} made — ${money(made.grandDue)} due${made.unverifiedIncluded > 0 ? ` (${money(made.unverifiedIncluded)} not yet verified counted as paid)` : ''}`;
      if (openQuery && sendOnQuery) {
        // re-bill: the new bill goes on the same open query
        try {
          await paymentQueriesApi.attachBill(openQuery._id, made._id, note.trim());
          toast.success(`${madeText} · sent on the open payment query`);
        } catch (e) { toast.error(`${madeText}, but it could not be attached to the query: ${e.message}`); }
      } else {
        toast.success(madeText);
      }
      setNote('');
      setInclude([]);
      setBillId(made._id);
      setEdited(false);
      reload();
    } catch (e) { toast.error(e.message); } finally { setBusy(''); }
  }

  async function sendQuery() {
    setBusy('query');
    try {
      await paymentQueriesApi.create({ studentId, billId, message: shownMessage.trim() });
      toast.success(`Query sent to ${data.viewers.map(v => v.name).join(', ')} with bill ${bill.billNo}`);
      setEdited(false);
      refreshNavCounts();
      reload();
    } catch (e) { toast.error(e.message); } finally { setBusy(''); }
  }

  async function attachTo(query) {
    setBusy(`attach:${query._id}`);
    try {
      await paymentQueriesApi.attachBill(query._id, billId);
      toast.success(`Bill ${bill.billNo} sent on the open query (since ${fmtDt(query.createdAt)})`);
      reload();
    } catch (e) { toast.error(e.message); } finally { setBusy(''); }
  }

  const s = data?.student;
  const pendingTotal = (course?.pending || 0) + (data?.docPending || 0);

  return (
    <Dialog open onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Receipt className="h-5 w-5 text-indigo-600"/>Billing{s ? ` — ${s.name}` : ''}</DialogTitle>
        </DialogHeader>

        {error ? (
          <p className="rounded-lg bg-red-50 px-3 py-6 text-center text-sm text-red-700">{error}</p>
        ) : !data ? (
          <div className="flex h-48 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-slate-400"/></div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2 text-sm text-slate-600">
              <div>
                <div>{[s.enrollmentNumber || 'No enrollment no. yet', [s.courseName, s.courseYear].filter(Boolean).join(' '), s.universityName].filter(Boolean).join(' · ')}</div>
                <div className="text-xs text-slate-500">{[s.center?.name, s.counselorName && `Counselor: ${s.counselorName}`, s.phone].filter(Boolean).join(' · ')}</div>
              </div>
              <Button asChild variant="outline" size="sm"><Link to={`/students/${s._id}`}><ExternalLink className="mr-1.5 h-4 w-4"/>Student page</Link></Button>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Tile label="Course fee" total={course.netFee} paid={course.paid} due={course.due}/>
              <Tile label="Document charges" total={data.docTotal} paid={data.docPaid} due={data.docDue}/>
              <Tile label="Total" total={data.grandTotal} paid={data.grandPaid} due={data.grandDue} strong={data.grandDue > 0}/>
            </div>
            {!course.feeSet && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">The course fee is not set for this student — set it on the student page first.</p>}
            {pendingTotal > 0 && (
              <p className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800">
                {money(pendingTotal)} paid but still waiting for verification — not counted above, and not in the ledger until it is verified.
                To count one as paid on the bill anyway, tick <b>Count as paid in the bill</b> next to it.
              </p>
            )}

            {(course.payments.length > 0 || course.pendingPayments.length > 0) && (
              <div>
                <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Course fee payments</h3>
                <ul className="divide-y rounded-xl border border-slate-200 text-sm">
                  {course.payments.map((p, i) => <PaymentRow key={p._id || `p${i}`} p={p}/>)}
                  {course.pendingPayments.map(p => <PaymentRow key={p._id} p={p} pending ticked={include.includes(p._id)} onTick={on => tick(p._id, on)}/>)}
                </ul>
              </div>
            )}

            {data.documents.length > 0 && (
              <div>
                <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Document charges</h3>
                <ul className="divide-y rounded-xl border border-slate-200 text-sm">
                  {data.documents.map(d => (
                    <li key={d._id}>
                      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        <span className="font-medium text-slate-800">{d.name}<span className="ml-1.5 text-xs font-normal text-slate-500">{d.requestType}</span></span>
                        <span className="text-xs tabular-nums text-slate-600">charge {money(d.chargeFee)} · paid {money(d.paid)} · <b className={d.due > 0 ? 'text-amber-800' : 'text-emerald-700'}>{d.due > 0 ? `${money(d.due)} due` : 'paid'}</b></span>
                      </div>
                      {d.pendingPayments.length > 0 && (
                        <ul className="divide-y border-t border-dashed border-slate-200 pl-4 text-xs">
                          {d.pendingPayments.map(p => <PaymentRow key={p._id} p={p} pending ticked={include.includes(p._id)} onTick={on => tick(p._id, on)}/>)}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* 1. the bill */}
            <section className="space-y-2 rounded-xl border border-slate-200 p-3">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900"><FileText className="h-4 w-4 text-indigo-600"/>Bill</h3>
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-[220px] flex-1">
                  <Label className="text-xs text-slate-500">Note on the bill (optional)</Label>
                  <Input value={note} onChange={e => setNote(e.target.value)} maxLength={500} placeholder="e.g. Second instalment" className="mt-1"/>
                </div>
                <Button className="h-10 bg-indigo-600 hover:bg-indigo-700" disabled={!!busy || !(nextDue > 0)} onClick={makeBill}>
                  {busy === 'bill' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin"/> : <Receipt className="mr-1.5 h-4 w-4"/>}Generate bill — {money(nextDue)}
                </Button>
              </div>
              {openQuery && nextDue > 0 && (
                <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900">
                  <input type="checkbox" checked={sendOnQuery} onChange={e => setSendOnQuery(e.target.checked)} className="h-4 w-4 accent-violet-600"/>
                  Send the new bill on the open payment query (since {fmtDt(openQuery.createdAt)}) — no new query is made
                </label>
              )}
              {ticked > 0 && (
                <p className="text-xs text-blue-700">{money(ticked)} waiting for verification will be counted as paid on this bill — the bill is for the rest, {money(nextDue)}.</p>
              )}
              {!(nextDue > 0) && <p className="text-xs text-emerald-700">Nothing is due{ticked > 0 ? ' with the ticked payments counted' : ''} — no bill to make.</p>}
              {data.bills.length > 0 && (
                <ul className="space-y-1.5" aria-label="Bills">
                  {data.bills.map(b => (
                    <li key={b._id}>
                      <label className={`flex cursor-pointer flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm ${b._id === billId ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'}`}>
                        <input type="radio" name="bill" checked={b._id === billId} onChange={() => { setBillId(b._id); setEdited(false); }} className="accent-indigo-600"/>
                        <span className="font-semibold text-slate-900">{b.billNo}</span>
                        <span className="text-xs text-slate-500">{fmtDt(b.createdAt)}{b.createdBy?.name ? ` · ${b.createdBy.name}` : ''}{b.note ? ` · ${b.note}` : ''}</span>
                        <span className="font-semibold tabular-nums text-amber-800">{money(b.grandDue)} due</span>
                        {b.unverifiedIncluded > 0 && <span className="rounded bg-blue-50 px-1.5 text-[11px] font-semibold text-blue-700">incl. {money(b.unverifiedIncluded)} not yet verified</span>}
                        {b.query && <span className="rounded bg-violet-50 px-1.5 text-[11px] font-semibold text-violet-700">sent with a query</span>}
                        <Button type="button" variant="ghost" size="sm" className="ml-auto h-7" onClick={e => { e.preventDefault(); openBill(b._id); }}>Open</Button>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* 2. the payment query to the centre's Viewer Counselor — one open query; a newer bill goes on it */}
            <section className="space-y-3 rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900"><MessageSquareWarning className="h-4 w-4 text-violet-600"/>Payment query to the Viewer Counselor</h3>
                <Button asChild variant="outline" size="sm"><Link to="/payment-queries">Open Payment Queries</Link></Button>
              </div>

              {openQueries.length > 0 ? (
                <div className="space-y-2">
                  <ul className="space-y-1.5">
                    {openQueries.map(q => (
                      <li key={q._id} className="flex flex-wrap items-center gap-2 rounded-lg border border-violet-200 bg-violet-50/50 px-3 py-2 text-sm">
                        <span className="font-semibold text-violet-900">Open query</span>
                        <span className="text-slate-700">since {fmtDt(q.createdAt)}{q.raisedBy?.name ? ` · ${q.raisedBy.name}` : ''}</span>
                        {q.bill
                          ? <span className="rounded bg-indigo-50 px-1.5 text-xs font-semibold text-indigo-700">bill on it: {q.bill.billNo} · {money(q.bill.grandDue)} due</span>
                          : <span className="text-xs text-slate-400">no bill on it yet</span>}
                        <EtaChip etaAt={q.etaAt} etaNote={q.etaNote}/>
                        {q.requeryCount > 0 && <span className="rounded bg-red-600 px-1.5 text-[11px] font-bold text-white">Re-queried{q.requeryCount > 1 ? ` ×${q.requeryCount}` : ''} {fmtDt(q.requeriedAt)}</span>}
                        <RequeryButton queryId={q._id} subject={s.name} count={q.requeryCount || 0} onDone={reload} className="h-8"/>
                        {bill && String(q.bill?._id || '') !== bill._id && (
                          <Button size="sm" className="ml-auto h-8 bg-violet-600 hover:bg-violet-700" disabled={!!busy} onClick={() => attachTo(q)}>
                            {busy === `attach:${q._id}` ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin"/> : <Paperclip className="mr-1.5 h-3.5 w-3.5"/>}Send {bill.billNo} on this query
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-slate-500">
                    One query per student: a new bill is sent on this same query (it shows there as an update and the Viewer Counselor is told).
                    Still no fee? <b>Re-query</b> — it goes to the top of the Viewer Counselor's list (their Re-query tab). Once the query is closed, a new one can be sent.
                  </p>
                </div>
              ) : !data.viewers.length ? (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">No Viewer Counselor is assigned to {s.center?.name || 'this centre'} — ask Admin to assign one.</p>
              ) : !bill ? (
                <p className="text-sm text-slate-500">Generate a bill first — it is attached to the query.</p>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs text-slate-500">Goes to <b className="text-slate-700">{data.viewers.map(v => v.name).join(', ')}</b> (Viewer Counselor of {s.center?.name}) with bill <b className="text-slate-700">{bill.billNo}</b> attached.</p>
                  <Textarea value={shownMessage} onChange={e => { setEdited(true); setMessage(e.target.value); }} rows={3} maxLength={1000}/>
                  <Button className="bg-violet-600 hover:bg-violet-700" disabled={!!busy || !shownMessage.trim()} onClick={sendQuery}>
                    {busy === 'query' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin"/> : <Send className="mr-1.5 h-4 w-4"/>}Send query with {bill.billNo}
                  </Button>
                </div>
              )}
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
