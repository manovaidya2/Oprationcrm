import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Loader2, Send, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { searchText, matches, docFields } from '@/lib/tabSearch';
import { docsApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';

// The centres' corrections: a couriered document the centre marked "Need correction" (with what is wrong).
//  - counselor (Docs for Correction): sends it to the accountant;
//  - accountant (Corrections): sends it to the university (its Corrections tab).
// Then the usual way: the university sends the corrected copy, Inventory receives and checks it, Dispatch couriers it
// back to the centre. Below, the ones gone on and where each is now (until the centre has the corrected copy).
const fmtDt = d => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '—');
const DESK = {
  counselor: {
    hint: 'Documents a centre received by courier and needs corrected. Check the note, then send it to the accountant — the accountant sends it to the university.',
    act: 'Send to accountant', done: 'Sent to the accountant', empty: 'No correction waiting for you',
    ask: 'Send this correction to the accountant?', run: (id, note) => docsApi.correctionForward(id, { note }),
  },
  accountant: {
    hint: 'Corrections the centres asked for, sent by the counselor. Send them to the university — they also go to Inventory\'s "Waiting to receive from university". When Inventory marks the corrected copy received, the university\'s list shows it as sent, and after the check Dispatch couriers it to the centre.',
    act: 'Send to university', done: 'Sent to the university', empty: 'No correction waiting for you',
    ask: 'Send this correction to the university and Inventory?', run: (id, note) => docsApi.correctionToUniversity(id, { note }),
  },
};

function Row({ d, mode, children }) {
  return (
    <div className="rounded-xl border border-orange-200 bg-white px-4 py-3 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-900">{d.name}</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">{d.section}</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">{d.requestType || 'Soft Copy'}</span>
            {d.centreCorrectionCount > 1 && <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-semibold text-orange-700">Correction #{d.centreCorrectionCount}</span>}
          </div>
          <div className="mt-0.5 text-sm text-slate-700">
            {d.student?.name || '—'} <span className="font-mono text-xs text-emerald-700">{d.student?.enrollmentNumber}</span>
            <span className="text-slate-400"> · </span>{d.center?.name || '—'}{d.university?.shortName || d.university?.name ? <span className="text-slate-500"> · {d.university.shortName || d.university.name}</span> : null}
          </div>
          <div className="mt-1.5 rounded-lg border border-orange-200 bg-orange-50 px-3 py-1.5 text-sm text-orange-900">
            <span className="font-semibold">To correct:</span> {d.centreCorrectionNote}
            <div className="text-[11px] text-orange-700">Asked by {d.centreCorrectionBy?.name || 'the centre'} · {fmtDt(d.centreCorrectionAt)}{d.centreCorrectionFrom === 'Delivered' ? ' · after receiving it' : ''}</div>
          </div>
          {mode === 'accountant' && d.forwardedAt && (
            <div className="mt-1 text-xs text-slate-500">Sent by {d.forwardedBy || 'the counselor'} · {fmtDt(d.forwardedAt)}{d.forwardNote ? <> — <span className="text-slate-700">{d.forwardNote}</span></> : ''}</div>
          )}
        </div>
        <div className="flex flex-col items-end gap-1.5">{children}</div>
      </div>
    </div>
  );
}

// search: the page's search box (student name, enrollment no., centre, document)
export function CentreCorrectionsTab({ mode = 'counselor', readOnly = false, onCount, search = '' }) {
  const desk = DESK[mode];
  const [data, setData] = useState(null);
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState(null);   // the correction being sent
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let off = false;
    docsApi.centreCorrections({ mode })
      .then(r => { if (!off) { setData(r); onCount?.(r.pending.length); } })
      .catch(e => { if (!off) toast.error(e.message || 'Failed to load the corrections'); });
    return () => { off = true; };
  }, [mode, tick, onCount]);
  useLiveRefresh(['documents'], () => setTick(t => t + 1));

  async function send() {
    setBusy(true);
    try {
      await desk.run(open._id, note.trim());
      toast.success(`${desk.done}: ${open.name}`);
      setOpen(null); setNote(''); setTick(t => t + 1);
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  }

  if (!data) return <div className="flex h-32 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-slate-300"/></div>;
  const q = searchText(search);
  const pending = data.pending.filter(d => matches(q, ...docFields(d), d.centreCorrectionNote));
  const moving = data.moving.filter(d => matches(q, ...docFields(d), d.centreCorrectionNote));
  return (
    <div className="space-y-3">
      <p className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-2.5 text-xs text-orange-800">{desk.hint}</p>
      {!pending.length ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white py-10 text-center text-sm text-slate-500">
          {q ? `Nothing here matches "${search.trim()}"` : <><CheckCircle2 className="mx-auto mb-2 h-7 w-7 text-emerald-500"/>{desk.empty}</>}
        </div>
      ) : pending.map(d => (
        <Row key={d._id} d={d} mode={mode}>
          {!readOnly && (
            <Button size="sm" className="h-8 bg-orange-600 text-xs hover:bg-orange-700" onClick={() => { setOpen(d); setNote(''); }}>
              <Send className="mr-1.5 h-3.5 w-3.5"/>{desk.act}
            </Button>
          )}
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500"><Clock className="h-3 w-3"/>waiting since {fmtDt(d.since)}</span>
        </Row>
      ))}

      {moving.length > 0 && (
        <div className="pt-2">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Gone on — until the centre has the corrected copy ({moving.length})</div>
          <div className="space-y-2">
            {moving.map(d => (
              <Row key={d._id} d={d} mode={mode}>
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                  <Truck className="h-3 w-3"/>{d.where}
                </span>
                <span className="text-[11px] text-slate-500">since {fmtDt(d.since)}</span>
              </Row>
            ))}
          </div>
        </div>
      )}

      <Dialog open={!!open} onOpenChange={v => { if (!v && !busy) setOpen(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{desk.ask}</DialogTitle>
            <DialogDescription>{open?.name} — {open?.student?.name} ({open?.center?.name})</DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-orange-900"><b>To correct:</b> {open?.centreCorrectionNote}</div>
          <label className="block text-xs font-medium text-slate-600">
            Your remark (optional{mode === 'accountant' ? ' — the university sees it with the centre\'s note' : ''})
            <Textarea rows={3} maxLength={300} className="mt-1 resize-none text-sm" value={note} onChange={e => setNote(e.target.value)}/>
          </label>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setOpen(null)}>Cancel</Button>
            <Button disabled={busy} onClick={send} className="bg-orange-600 hover:bg-orange-700">
              {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin"/> : <Send className="mr-1.5 h-4 w-4"/>}{desk.act}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
