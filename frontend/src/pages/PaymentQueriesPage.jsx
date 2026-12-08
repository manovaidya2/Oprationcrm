import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Building2, CalendarClock, CheckCircle2, Clock, FileText, GraduationCap, Loader2, MessageSquareWarning, RotateCcw, Search, Send, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { paymentQueriesApi } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { refreshNavCounts } from '@/lib/navCounts';
import { useLiveRefresh } from '@/lib/realtime';
import { openBill, openCentreBill } from '@/lib/billPrint';
import { RequeryButton } from '@/components/RequeryButton';
import { EtaChip } from '@/components/EtaChip';

// Payment queries: a counselor asks the centre's Viewer Counselor to get the fee from the centre — about one student
// (with the student's bill), or about many students of a centre (with a centre bill from Centre Billing). A newer bill
// is sent on the same open query. Both sides write what happened; it is closed once confirmed.
// Re-query: the counselor asks again — the query leaves Open for the Re-query tab (the most important) until closed.
// Layout: the queries on the left; the chosen one on the right — who / what is due, the bills sent on it, and the
// conversation (the first message, the updates, each new bill), with the reply box at the bottom.

const fmtDt = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const fmtTime = d => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true }) : '');
const money = v => `₹${Number(v || 0).toLocaleString('en-IN')}`;
const daysSince = d => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 86400000));
const students = n => `${n} student${n === 1 ? '' : 's'}`;
const isCentre = x => x.kind === 'centre';
const titleOf = x => (isCentre(x) ? `${x.center?.name || 'Centre'}${x.center?.city ? ` (${x.center.city})` : ''}` : x.student?.name || 'Student');
const dueOf = x => (isCentre(x) ? Number(x.centreNow?.due || 0) : Number(x.fee?.dueAmount || 0));
const lastAt = x => x.updates?.length ? x.updates[x.updates.length - 1].at : x.createdAt;
const openAnyBill = b => (b.kind === 'centre' || b.studentCount != null ? openCentreBill(b._id) : openBill(b._id));
const initials = name => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();

function AgeChip({ x }) {
  const age = daysSince(x.createdAt);
  const tone = age >= 7 ? 'bg-red-50 text-red-700' : age >= 3 ? 'bg-orange-50 text-orange-700' : 'bg-slate-100 text-slate-600';
  return <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${tone}`}>{age === 0 ? 'today' : `${age} d open`}</span>;
}

// one query in the list
function QueryRow({ x, active, onClick, closed }) {
  const centre = isCentre(x);
  const due = dueOf(x);
  const bill = centre ? x.centreBill : x.bill;
  return (
    <li>
      <button type="button" onClick={onClick}
        className={`w-full rounded-xl border px-3 py-2.5 text-left transition-colors ${active ? 'border-indigo-300 bg-indigo-50/70 ring-1 ring-indigo-200' : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${centre ? 'bg-indigo-100 text-indigo-700' : 'bg-sky-100 text-sky-700'}`}>
              {centre ? <Building2 className="h-4 w-4"/> : <GraduationCap className="h-4 w-4"/>}
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-slate-900">{titleOf(x)}</div>
              <div className="truncate text-xs text-slate-500">
                {centre ? `Centre · ${students(x.centreBill?.studentCount || 0)}` : [x.student?.enrollmentNumber, x.center?.name].filter(Boolean).join(' · ')}
              </div>
            </div>
          </div>
          <div className={`shrink-0 text-right text-sm font-bold tabular-nums ${due > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>{due > 0 ? money(due) : 'Paid'}</div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
          {closed ? <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 font-bold text-emerald-700">Closed {fmtDt(x.closedAt)}</span> : <AgeChip x={x}/>}
          {x.requeryCount > 0 && <span className="inline-flex items-center gap-1 rounded-md bg-red-600 px-1.5 py-0.5 font-bold text-white"><RotateCcw className="h-3 w-3"/>Re-query{x.requeryCount > 1 ? ` ×${x.requeryCount}` : ''}</span>}
          {!closed && <EtaChip etaAt={x.etaAt} etaNote={x.etaNote} compact/>}
          {bill && <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 font-semibold text-indigo-700">{bill.billNo}</span>}
          {x.updates?.length > 0 && <span>{x.updates.length} update{x.updates.length === 1 ? '' : 's'}</span>}
          <span className="ml-auto">{fmtTime(lastAt(x))}</span>
        </div>
      </button>
    </li>
  );
}

// a bill card (in the "Bills" list and in the conversation)
function BillCard({ b, current, compact }) {
  const centre = b.kind === 'centre' || b.studentCount != null;
  const split = b.docDue > 0 ? `course fee ${money(centre ? b.feeDue : b.course?.due)} + documents ${money(b.docDue)}` : '';
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-3 py-2 ${current ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200 bg-white'}`}>
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${current ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500'}`}><FileText className="h-4 w-4"/></span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold text-slate-900">{b.billNo}</span>
          {current && <span className="rounded bg-indigo-600 px-1.5 text-[10px] font-bold uppercase tracking-wide text-white">Latest</span>}
          <span className="font-semibold tabular-nums text-amber-800">{money(b.grandDue)} due</span>
        </div>
        {!compact && (
          <div className="text-xs text-slate-500">
            {[centre ? `${b.studentCount} student${b.studentCount === 1 ? '' : 's'}` : '', split, fmtDt(b.createdAt), b.createdBy?.name].filter(Boolean).join(' · ')}
          </div>
        )}
      </div>
      <Button variant="outline" size="sm" className="h-8 bg-white" onClick={() => openAnyBill(b)}>Open bill</Button>
    </div>
  );
}

// the conversation: the first message, then each update; a new bill shows as a bill card
function Thread({ x, me }) {
  const items = [
    { _id: 'first', by: x.raisedBy, at: x.createdAt, text: x.message || '', first: true },
    ...(x.updates || []),
  ];
  return (
    <ol className="space-y-3">
      {items.map(u => {
        const mine = String(u.by?._id || '') === String(me || '');
        const bill = u.centreBill ? { ...u.centreBill, kind: 'centre' } : u.bill ? { ...u.bill, kind: 'student' } : null;
        if (bill) {
          const note = (u.text.match(/new bill attached\.\s*(.+)$/) || [])[1];
          return (
            <li key={u._id} className="flex justify-center">
              <div className="w-full max-w-lg space-y-1.5 rounded-xl border border-dashed border-indigo-300 bg-indigo-50/40 p-2.5">
                <div className="text-center text-xs text-slate-500"><b className="text-slate-700">{u.by?.name || '—'}</b> sent a new bill · {fmtTime(u.at)}</div>
                <BillCard b={bill} compact/>
                {note && <p className="px-1 text-sm text-slate-700">{note}</p>}
              </div>
            </li>
          );
        }
        if (u.eta) {
          return (
            <li key={u._id} className="flex justify-center">
              <div className="w-full max-w-lg rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                <div className="mb-0.5 flex items-center gap-1.5 text-xs text-amber-700"><CalendarClock className="h-3.5 w-3.5"/><b>{mine ? 'You' : u.by?.name || '—'}</b> · {fmtTime(u.at)}</div>
                {u.text}
              </div>
            </li>
          );
        }
        if (u.requery) {
          return (
            <li key={u._id} className="flex justify-center">
              <div className="w-full max-w-lg rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
                <div className="mb-0.5 flex items-center gap-1.5 text-xs text-red-700"><RotateCcw className="h-3.5 w-3.5"/><b>{mine ? 'You' : u.by?.name || '—'}</b> re-queried · {fmtTime(u.at)}</div>
                {u.text}
              </div>
            </li>
          );
        }
        return (
          <li key={u._id} className={`flex items-end gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${mine ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-700'}`}>{initials(u.by?.name)}</span>
            <div className={`max-w-[78%] ${mine ? 'text-right' : ''}`}>
              <div className="mb-0.5 text-[11px] text-slate-500">
                <b className="text-slate-700">{mine ? 'You' : u.by?.name || '—'}</b>{u.by?.role ? ` · ${u.by.role === 'ViewerCounselor' ? 'Viewer Counselor' : u.by.role}` : ''} · {fmtTime(u.at)}{u.first ? ' · raised the query' : ''}
              </div>
              <div className={`inline-block whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-left text-sm ${mine ? 'rounded-br-md bg-indigo-600 text-white' : 'rounded-bl-md bg-slate-100 text-slate-800'}`}>{u.text || '—'}</div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// the Viewer Counselor's expected settle date: set / change / remove it (Admin too); the counselor sees it
function EtaBox({ x, canSet, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  function start() {
    setDate(x.etaAt ? new Date(x.etaAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) : '');
    setNote(x.etaNote || '');
    setEditing(true);
  }
  async function save(remove = false) {
    setBusy(remove ? 'remove' : 'save');
    try {
      await paymentQueriesApi.setEta(x._id, remove ? '' : date, note.trim());
      toast.success(remove ? 'Expected date removed — the counselor is told' : 'Expected date saved — the counselor is told');
      setEditing(false);
      onSaved?.();
    } catch (e) { toast.error(e.message); } finally { setBusy(''); }
  }
  if (editing) {
    return (
      <div className="mt-3 space-y-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
        <div className="flex items-center gap-1.5 text-sm font-semibold text-amber-900"><CalendarClock className="h-4 w-4"/>By when will the centre settle it?</div>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <Label className="text-xs text-slate-600">Expected date *</Label>
            <Input type="date" min={today} value={date} onChange={e => setDate(e.target.value)} className="mt-1 h-9 w-44 bg-white"/>
          </div>
          <div className="min-w-[200px] flex-1">
            <Label className="text-xs text-slate-600">Note (optional)</Label>
            <Input value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder="e.g. Centre will pay after the 5th" className="mt-1 h-9 bg-white"/>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" className="bg-amber-600 hover:bg-amber-700" disabled={!!busy || !date} onClick={() => save(false)}>{busy === 'save' && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin"/>}Save</Button>
          {x.etaAt && <Button size="sm" variant="outline" className="text-red-600" disabled={!!busy} onClick={() => save(true)}>{busy === 'remove' && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin"/>}Remove date</Button>}
          <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => setEditing(false)}>Cancel</Button>
        </div>
      </div>
    );
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm">
      <CalendarClock className="h-4 w-4 shrink-0 text-slate-500"/>
      {x.etaAt ? (
        <>
          <EtaChip etaAt={x.etaAt} etaNote={x.etaNote}/>
          {x.etaNote && <span className="text-slate-700">“{x.etaNote}”</span>}
          <span className="text-xs text-slate-400">{x.etaBy?.name ? `by ${x.etaBy.name} · ` : ''}{fmtTime(x.etaSetAt)}</span>
        </>
      ) : (
        <span className="text-slate-500">{canSet ? 'No expected date yet — tell the counselor by when it will be settled.' : 'The Viewer Counselor has not given an expected date yet.'}</span>
      )}
      {canSet && <Button size="sm" variant="outline" className="ml-auto h-8 bg-white" onClick={start}>{x.etaAt ? 'Change date' : 'Set expected date'}</Button>}
    </div>
  );
}

function Detail({ x, me, isViewer, canRequery, onRequeried, canSetEta, onEtaSaved, draft, setDraft, busy, onSend, onClose, onBack }) {
  const centre = isCentre(x);
  const due = dueOf(x);
  const currentBill = centre ? x.centreBill : x.bill;
  const bills = x.bills?.length ? x.bills : (currentBill ? [{ ...currentBill, kind: centre ? 'centre' : 'student' }] : []);
  // the conversation box opens at its newest message (only the box scrolls, not the page)
  const boxRef = useRef(null);
  const updateCount = x.updates?.length || 0;
  useEffect(() => { const el = boxRef.current; if (el) el.scrollTop = el.scrollHeight; }, [updateCount]);
  return (
    <section className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
      {/* who / what is due */}
      <header className="border-b border-slate-100 p-4">
        <button type="button" onClick={onBack} className="mb-2 flex items-center gap-1 text-xs font-semibold text-indigo-600 lg:hidden"><ArrowLeft className="h-3.5 w-3.5"/>All queries</button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {centre ? (
                <h2 className="flex items-center gap-1.5 text-lg font-bold text-slate-900"><Building2 className="h-5 w-5 text-indigo-600"/>{titleOf(x)}</h2>
              ) : (
                <Link to={`/students/${x.student?._id}`} className="text-lg font-bold text-slate-900 hover:text-indigo-700 hover:underline">{titleOf(x)}</Link>
              )}
              <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${centre ? 'bg-indigo-50 text-indigo-700' : 'bg-sky-50 text-sky-700'}`}>{centre ? 'Centre query' : 'Student query'}</span>
              {x.status === 'Open' ? <AgeChip x={x}/> : <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-bold text-emerald-700">Closed</span>}
            </div>
            <div className="mt-0.5 text-xs text-slate-500">
              {centre ? `${students(x.centreBill?.studentCount || 0)} on the bill` : [x.student?.enrollmentNumber, [x.student?.courseName, x.student?.courseYear].filter(Boolean).join(' '), x.center?.name, x.student?.phone].filter(Boolean).join(' · ')}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
              <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5"/>Raised {fmtDt(x.createdAt)} by <b className="text-slate-700">{x.raisedBy?.name}</b></span>
              {x.viewers?.length > 0 && <span className="flex items-center gap-1"><Users className="h-3.5 w-3.5"/>To {x.viewers.map(v => v.name).join(', ')}</span>}
            </div>
          </div>
          <div className="flex items-start gap-2">
            <div className={`rounded-xl px-3 py-2 text-right ${due > 0 ? 'bg-amber-50' : 'bg-emerald-50'}`}>
              <div className={`text-lg font-bold tabular-nums ${due > 0 ? 'text-amber-800' : 'text-emerald-700'}`}>{due > 0 ? `${money(due)} due now` : centre ? 'All paid' : 'Course fee paid'}</div>
              <div className="text-[11px] text-slate-600">
                {centre
                  ? `${x.centreNow?.stillDue || 0} of ${x.centreNow?.students || 0} students still owe`
                  : `paid ${money(x.fee?.paidAmount)} of ${money(x.fee?.netFee)}`}
                {(centre ? x.centreNow?.pending : x.fee?.pendingAmount) > 0 ? ` · ${money(centre ? x.centreNow.pending : x.fee.pendingAmount)} to verify` : ''}
              </div>
              <div className="text-[11px] text-slate-500">when raised: {money(x.feeAtRaise?.dueAmount)}</div>
            </div>
          </div>
        </div>
        {x.requeryCount > 0 && x.status === 'Open' && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
            <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-red-600"/>
            <div>
              <b>Re-query{x.requeryCount > 1 ? ` ×${x.requeryCount}` : ''}</b> — asked again by {x.requeriedBy?.name || 'the counselor'} on {fmtTime(x.requeriedAt)}.
              {x.requeryNote ? <span> “{x.requeryNote}”</span> : <span> The fee has still not come in.</span>}
            </div>
          </div>
        )}
        {x.status === 'Open' && <EtaBox x={x} canSet={canSetEta} onSaved={onEtaSaved}/>}
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          {canRequery && (
            <RequeryButton queryId={x._id} subject={titleOf(x)} count={x.requeryCount || 0} closed={x.status === 'Closed'} onDone={onRequeried}/>
          )}
          {x.status === 'Open' && (
            <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" disabled={!!busy} onClick={onClose}><CheckCircle2 className="mr-1.5 h-4 w-4"/>Close query</Button>
          )}
        </div>
      </header>

      {/* bills sent on this query */}
      {bills.length > 0 && (
        <div className="border-b border-slate-100 px-4 py-3">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Bills on this query ({bills.length})</h3>
          <div className="space-y-1.5">
            {[...bills].reverse().map(b => <BillCard key={b._id} b={b} current={String(b._id) === String(currentBill?._id)}/>)}
          </div>
        </div>
      )}

      {/* the conversation */}
      <div className="px-4 py-3">
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Conversation</h3>
        <div ref={boxRef} className="max-h-[52vh] overflow-y-auto pr-1">
          <Thread x={x} me={me}/>
        </div>
      </div>

      {x.status === 'Open' ? (
        <div className="mt-auto border-t border-slate-100 p-3">
          <div className="flex items-end gap-2">
            <Textarea value={draft} onChange={e => setDraft(e.target.value)} rows={2}
              onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && draft.trim()) onSend(); }}
              placeholder={isViewer ? 'What happened — talked to the centre, promised date…' : 'Write to the Viewer Counselor…'} className="min-h-[44px] flex-1 resize-none"/>
            <Button className="h-11 bg-indigo-600 hover:bg-indigo-700" disabled={!!busy || !draft.trim()} onClick={onSend}>
              {busy === 'send' ? <Loader2 className="h-4 w-4 animate-spin"/> : <Send className="h-4 w-4"/>}<span className="ml-1.5 hidden sm:inline">Send</span>
            </Button>
          </div>
          <p className="mt-1 text-[11px] text-slate-400">Ctrl + Enter to send. {isViewer ? 'The counselor is told.' : 'The Viewer Counselor is told.'}</p>
        </div>
      ) : (
        <div className="mt-auto border-t border-emerald-100 bg-emerald-50/60 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="mr-1.5 inline h-4 w-4"/>Closed {fmtDt(x.closedAt)}{x.closedBy?.name ? ` by ${x.closedBy.name}` : ''}{x.closeNote ? ` — “${x.closeNote}”` : ''}
        </div>
      )}
    </section>
  );
}

export default function PaymentQueriesPage() {
  const { user } = useAuth();
  const me = user?.id || user?._id;
  const isViewer = user?.role === 'ViewerCounselor';
  const [status, setStatus] = useState('Open');   // Open | Requery | Closed
  const [tabChosen, setTabChosen] = useState(false);   // until a tab is clicked, open on Re-query when there are any
  const [data, setData] = useState({ queries: [], counts: { Open: 0 } });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('all');          // all | student | centre
  const [selectedId, setSelectedId] = useState('');
  const [showDetail, setShowDetail] = useState(false);   // small screens: the list or the chosen query
  const [drafts, setDrafts] = useState({});        // query id -> message being written
  const [closing, setClosing] = useState(null);    // query being closed
  const [closeNote, setCloseNote] = useState('');
  const [busy, setBusy] = useState('');

  const [reloadKey, setReloadKey] = useState(0);
  const load = () => setReloadKey(k => k + 1);
  useEffect(() => {
    let alive = true;
    let switching = false;
    paymentQueriesApi.list(status)
      .then(d => {
        if (!alive) return;
        if (!tabChosen && status === 'Open' && d.counts?.Requery > 0) { switching = true; setTabChosen(true); setStatus('Requery'); return; }   // the most important first
        setData(d); refreshNavCounts();
      })
      .catch(e => toast.error(e.message || 'Failed to load'))
      .finally(() => { if (alive && !switching) setLoading(false); });
    return () => { alive = false; };
  }, [status, reloadKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  useLiveRefresh(['payment-queries', 'payments'], load);   // a query raised / updated / closed, or a fee paid, anywhere

  const q = search.trim().toLowerCase();
  const shown = data.queries
    .filter(x => kind === 'all' || (kind === 'centre' ? isCentre(x) : !isCentre(x)))
    .filter(x => !q || [x.student?.name, x.student?.enrollmentNumber, x.center?.name, x.raisedBy?.name, x.centreBill?.billNo, x.bill?.billNo].some(v => String(v || '').toLowerCase().includes(q)))
    .sort((a, b) => new Date(lastAt(b)) - new Date(lastAt(a)));   // latest activity first
  const selected = shown.find(x => x._id === selectedId) || shown[0] || null;
  const counts = { all: data.queries.length, student: data.queries.filter(x => !isCentre(x)).length, centre: data.queries.filter(isCentre).length };

  async function send() {
    const x = selected;
    const text = (drafts[x._id] || '').trim();
    if (!text) return;
    setBusy('send');
    try {
      await paymentQueriesApi.addUpdate(x._id, text);
      setDrafts(d => ({ ...d, [x._id]: '' }));
      load();
    } catch (e) { toast.error(e.message); } finally { setBusy(''); }
  }

  async function close() {
    setBusy('close');
    try {
      await paymentQueriesApi.close(closing._id, closeNote.trim());
      toast.success(`Query for ${titleOf(closing)} closed`);
      setClosing(null);
      load();
    } catch (e) { toast.error(e.message); } finally { setBusy(''); }
  }

  if (loading) return <div className="flex h-64 items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground"/></div>;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Payment Queries</h1>
          <p className="text-sm text-slate-500">
            {isViewer
              ? 'Fee not received — talk to the centre, write what happened, and close the query once the fee is confirmed. Re-query: the counselor asked again — do these first.'
              : user?.role === 'Accountant'
                ? 'Centre fee queries (with a centre bill from Centre Billing) sent to the Viewer Counselors.'
                : 'Fee queries (one student, or a whole centre with a centre bill) sent to the Viewer Counselors of your centres.'}
          </p>
        </div>
        <div role="tablist" aria-label="Status" className="inline-flex rounded-xl bg-slate-100 p-1">
          {[['Requery', 'Re-query', data.counts?.Requery], ['Open', 'Open', data.counts?.Open], ['Closed', 'Closed', null]].map(([k, label, n]) => {
            const red = k === 'Requery';
            return (
              <button key={k} type="button" role="tab" aria-selected={status === k} onClick={() => { setTabChosen(true); setLoading(true); setStatus(k); setSelectedId(''); setShowDetail(false); }}
                className={`flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-sm font-semibold ${status === k ? (red ? 'bg-red-600 text-white shadow-sm' : 'bg-white text-slate-900 shadow-sm') : red && n > 0 ? 'text-red-700 hover:text-red-800' : 'text-slate-500 hover:text-slate-800'}`}>
                {red && <RotateCcw className="h-3.5 w-3.5"/>}{label}
                {n > 0 && <span className={`rounded-full px-1.5 text-[11px] leading-4 tabular-nums ${status === k ? (red ? 'bg-white/25 text-white' : 'bg-amber-100 text-amber-800') : red ? 'bg-red-600 text-white' : 'bg-slate-200 text-slate-600'}`}>{n}</span>}
              </button>
            );
          })}
        </div>
      </header>

      {data.queries.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white px-6 py-16 text-center text-sm text-slate-500">
          <MessageSquareWarning className="mx-auto mb-2 h-8 w-8 text-slate-300"/>{status === 'Requery' ? 'No re-queries — nothing was asked again' : `No ${status.toLowerCase()} payment queries`}
        </div>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(300px,380px)_1fr]">
          {/* the list */}
          <aside className={`space-y-2 ${showDetail ? 'hidden lg:block' : ''}`}>
            <label className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-400">
              <Search className="h-4 w-4"/>
              <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search student, centre, bill no."
                aria-label="Search" className="flex-1 bg-transparent text-sm text-slate-900 outline-none"/>
            </label>
            <div className="flex gap-1">
              {[['all', 'All'], ['student', 'Students'], ['centre', 'Centres']].map(([k, label]) => (
                <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${kind === k ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}>
                  {label} <span className="tabular-nums opacity-70">{counts[k]}</span>
                </button>
              ))}
            </div>
            {shown.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 bg-white px-3 py-8 text-center text-sm text-slate-500">{q ? `Nothing matches "${search}"` : 'Nothing here'}</p>
            ) : (
              <ul className="max-h-[calc(100vh-260px)] space-y-1.5 overflow-y-auto pr-1" aria-label="Queries">
                {shown.map(x => (
                  <QueryRow key={x._id} x={x} closed={x.status === 'Closed'} active={selected?._id === x._id}
                    onClick={() => { setSelectedId(x._id); setShowDetail(true); }}/>
                ))}
              </ul>
            )}
          </aside>

          {/* the chosen query */}
          <div className={showDetail ? '' : 'hidden lg:block'}>
            {selected ? (
              <Detail key={selected._id} x={selected} me={me} isViewer={isViewer}
                canRequery={['Admin', 'Accountant', 'Counselor'].includes(user?.role)}
                canSetEta={['Admin', 'ViewerCounselor'].includes(user?.role)} onEtaSaved={load} onRequeried={() => { setTabChosen(true); setSelectedId(selected._id); if (status === 'Requery') load(); else { setLoading(true); setStatus('Requery'); } }}
                draft={drafts[selected._id] || ''} setDraft={v => setDrafts(d => ({ ...d, [selected._id]: v }))}
                busy={busy} onSend={send} onBack={() => setShowDetail(false)}
                onClose={() => { setClosing(selected); setCloseNote(dueOf(selected) <= 0 ? (isCentre(selected) ? 'Centre paid the bill' : 'Course fee received') : ''); }}/>
            ) : (
              <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white px-6 py-16 text-center text-sm text-slate-500">Choose a query</div>
            )}
          </div>
        </div>
      )}

      <Dialog open={!!closing} onOpenChange={open => { if (!open) setClosing(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Close the payment query?</DialogTitle></DialogHeader>
          <p className="text-sm text-slate-600">
            {closing && titleOf(closing)} · {closing && isCentre(closing)
              ? (closing.centreNow?.due > 0 ? <b className="text-amber-800">{money(closing.centreNow.due)} still due in the system for the students on the bill</b> : <b className="text-emerald-700">all paid</b>)
              : (closing?.fee?.dueAmount > 0 ? <b className="text-amber-800">{money(closing.fee.dueAmount)} still due in the system</b> : <b className="text-emerald-700">course fee paid</b>)}.
            Close it only once it is confirmed — the counselor{isViewer ? '' : ' and the Viewer Counselor'} will be told.
          </p>
          <div>
            <Label className="text-xs font-semibold text-slate-600">Note</Label>
            <Textarea value={closeNote} onChange={e => setCloseNote(e.target.value)} rows={2} placeholder="e.g. Centre paid ₹10,000 on 2 Dec" className="mt-1"/>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setClosing(null)}>Cancel</Button>
            <Button className="bg-emerald-600 hover:bg-emerald-700" disabled={!!busy} onClick={close}>{busy === 'close' && <Loader2 className="mr-1.5 h-4 w-4 animate-spin"/>}Confirm and close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
