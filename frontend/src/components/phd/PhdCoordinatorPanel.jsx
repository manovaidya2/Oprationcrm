import { useState } from 'react';
import { CalendarClock, Loader2, Pencil, Send, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { phdTeamApi } from '@/lib/api';
import { PHD_TIMELINE_STATUSES, digitsOnly, phdDate, phdDayInput, phdPhaseDates, rupee } from '@/lib/phd';
import { PhdTimelineView } from './PhdTimelineView';

const QUICK_DAYS = [10, 15, 20];
const EMPTY_PHASES = () => [1, 2, 3, 4].map(() => ({ documents: '', amount: '' }));

// The PhD Coordinator's part of a scholar's page.
//  - a submitted admission: tick what was checked, then send it to the PhD Accountant, or send it back to the centre
//  - after that: make (or change) the work and payment timeline, always 4 phases
// canAct false (Admin): the timeline is shown, nothing can be changed.
export function PhdCoordinatorPanel({ scholar, apply, canAct }) {
  const [checks, setChecks] = useState({});
  const [busy, setBusy] = useState('');            // '' | 'send' | 'back' | 'timeline'
  const [backOpen, setBackOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [tlOpen, setTlOpen] = useState(false);
  const [form, setForm] = useState({ startDate: '', phaseDays: '15', phases: EMPTY_PHASES() });

  const fees = scholar.fees || {};
  const timeline = scholar.timeline?.startDate ? scholar.timeline : null;
  const parts = [
    ['details', 'Scholar details, contact and qualifications are correct'],
    ['payment', 'Payment and its screenshot are correct'],
    ['documents', 'Documents PDF is complete and readable'],
    ...(scholar.phdWork?.selected ? [['phdWork', 'PhD Work and its fee are correct']] : []),
  ];

  async function sendToAccountant() {
    if (!parts.every(([key]) => checks[key])) return toast.error('Tick every part after you check it, then send');
    setBusy('send');
    try { apply(await phdTeamApi.sendToAccountant(scholar._id, checks)); toast.success('Sent to the PhD Accountant. You can now make the timeline.'); }
    catch (e) { toast.error(e.message || 'Could not send'); }
    finally { setBusy(''); }
  }
  async function sendBack() {
    if (reason.trim().length < 3) return toast.error('Write what the centre has to correct');
    setBusy('back');
    try { apply(await phdTeamApi.sendBack(scholar._id, reason.trim())); toast.success('Sent back to the centre'); setBackOpen(false); setReason(''); }
    catch (e) { toast.error(e.message || 'Could not send back'); }
    finally { setBusy(''); }
  }

  function openTimeline() {
    if (timeline) {
      setForm({
        startDate: phdDayInput(timeline.startDate), phaseDays: String(timeline.phaseDays),
        phases: timeline.phases.map(p => ({ documents: (p.documents || []).join('\n'), amount: p.amount ? String(p.amount) : '' })),
      });
    } else {
      // the balance split over the 4 phases to start with; the coordinator changes it as needed
      const due = fees.due || 0;
      const each = Math.floor(due / 4);
      setForm({ startDate: phdDayInput(new Date()), phaseDays: '15', phases: EMPTY_PHASES().map((p, i) => ({ ...p, amount: due > 0 ? String(i === 3 ? due - each * 3 : each) : '' })) });
    }
    setTlOpen(true);
  }
  const setPhase = (i, key, value) => setForm(f => ({ ...f, phases: f.phases.map((p, n) => (n === i ? { ...p, [key]: value } : p)) }));
  const dates = phdPhaseDates(form.startDate, form.phaseDays);
  const planned = form.phases.reduce((n, p) => n + (Number(p.amount) || 0), 0);
  const gap = (fees.due || 0) - planned;

  async function saveTimeline() {
    if (!form.startDate) return toast.error('Choose the start date');
    if (!dates) return toast.error('Enter the days in a phase');
    setBusy('timeline');
    try {
      apply(await phdTeamApi.saveTimeline(scholar._id, {
        startDate: form.startDate, phaseDays: Number(form.phaseDays),
        phases: form.phases.map(p => ({ documents: p.documents.split(/[\n,]/).map(x => x.trim()).filter(Boolean), amount: Number(p.amount) || 0 })),
      }));
      toast.success(timeline ? 'Timeline changed' : 'Work and timeline made');
      setTlOpen(false);
    } catch (e) { toast.error(e.message || 'Could not save the timeline'); }
    finally { setBusy(''); }
  }

  const showCheck = canAct && scholar.status === 'Submitted';
  const showTimeline = PHD_TIMELINE_STATUSES.includes(scholar.status) || (scholar.status === 'Cancelled' && timeline);
  if (!showCheck && !showTimeline) return null;

  return (
    <>
      {showCheck && (
        <section className="rounded-xl border-2 border-teal-600 bg-white">
          <div className="border-b border-slate-200 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-800">Check this request</h2>
            <p className="mt-0.5 text-xs text-slate-500">Read the details, open the payment screenshot and the documents PDF below. Tick each part after you check it.</p>
          </div>
          <div className="space-y-3 p-4">
            <div className="grid gap-2 sm:grid-cols-2">
              {parts.map(([key, label]) => (
                <label key={key} className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm ${checks[key] ? 'border-teal-300 bg-teal-50 text-teal-900' : 'border-slate-200 text-slate-700'}`}>
                  <input type="checkbox" checked={!!checks[key]} onChange={e => setChecks(c => ({ ...c, [key]: e.target.checked }))} className="h-4 w-4 shrink-0 accent-teal-700" />
                  {label}
                </label>
              ))}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => setBackOpen(true)} disabled={!!busy} className="border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800">
                <Undo2 className="mr-1.5 h-4 w-4" />Send back to centre
              </Button>
              <Button onClick={sendToAccountant} disabled={!!busy} className="bg-teal-700 text-white hover:bg-teal-800">
                {busy === 'send' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}Send to PhD Accountant
              </Button>
            </div>
          </div>
        </section>
      )}

      {showTimeline && (
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800"><CalendarClock className="h-4 w-4 text-teal-700" />Work and timeline</h2>
            {canAct && timeline && scholar.status !== 'Cancelled' && (
              <Button size="sm" variant="outline" onClick={openTimeline} className="border-slate-200"><Pencil className="mr-1.5 h-3.5 w-3.5" />Change</Button>
            )}
          </div>
          <div className="p-4">
            {timeline ? (
              <PhdTimelineView timeline={timeline} now={scholar.timelineNow} fees={fees} cancelled={scholar.status === 'Cancelled'} />
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-slate-600">
                  {canAct ? 'This admission is sent to the PhD Accountant. Now make its work and payment timeline: 4 phases, the documents and the money to take in each.' : 'The PhD Coordinator has not made the timeline yet.'}
                </p>
                {canAct && <Button onClick={openTimeline} className="shrink-0 bg-teal-700 text-white hover:bg-teal-800"><CalendarClock className="mr-1.5 h-4 w-4" />Make work and timeline</Button>}
              </div>
            )}
          </div>
        </section>
      )}

      <Dialog open={backOpen} onOpenChange={v => { if (!busy) setBackOpen(v); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Send back to centre</DialogTitle>
            <DialogDescription>{scholar.name}: the centre corrects the form and sends it to you again.</DialogDescription>
          </DialogHeader>
          <div>
            <Label htmlFor="phd-back-reason" className="text-xs font-semibold text-slate-600">What has the centre to correct? *</Label>
            <Textarea id="phd-back-reason" rows={4} value={reason} onChange={e => setReason(e.target.value)} maxLength={500} className="mt-1 border-slate-200" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBackOpen(false)} disabled={!!busy} className="border-slate-200">Cancel</Button>
            <Button onClick={sendBack} disabled={!!busy} className="bg-red-600 text-white hover:bg-red-700">
              {busy === 'back' && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Send back to centre
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={tlOpen} onOpenChange={v => { if (!busy) setTlOpen(v); }}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{timeline ? 'Change work and timeline' : 'Make work and timeline'}</DialogTitle>
            <DialogDescription>{scholar.name} · total fee {rupee(fees.total)} · paid {rupee(fees.paid)} · balance {rupee(fees.due)}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="phd-tl-start" className="text-xs font-semibold text-slate-600">Start date *</Label>
                <Input id="phd-tl-start" type="date" value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} className="mt-1 h-10 border-slate-200" />
              </div>
              <div>
                <Label htmlFor="phd-tl-days" className="text-xs font-semibold text-slate-600">Days in a phase *</Label>
                <div className="mt-1 flex items-center gap-2">
                  <Input id="phd-tl-days" type="text" inputMode="numeric" value={form.phaseDays} onChange={e => setForm(f => ({ ...f, phaseDays: digitsOnly(e.target.value).slice(0, 3) }))} className="h-10 w-20 border-slate-200" />
                  {QUICK_DAYS.map(d => (
                    <button key={d} type="button" aria-pressed={form.phaseDays === String(d)} onClick={() => setForm(f => ({ ...f, phaseDays: String(d) }))}
                      className={`h-10 rounded-lg border px-3 text-sm font-semibold ${form.phaseDays === String(d) ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>{d} days</button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-3">
              {form.phases.map((p, i) => (
                <fieldset key={i} className="rounded-lg border border-slate-200 p-3">
                  <legend className="px-1 text-sm">
                    <span className="font-semibold text-teal-800">Phase {i + 1}</span>
                    {dates && <span className="text-slate-500"> · {phdDate(dates.phases[i].start)} to {phdDate(dates.phases[i].end)}</span>}
                  </legend>
                  <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
                    <div>
                      <Label htmlFor={`phd-tl-docs-${i}`} className="text-xs font-semibold text-slate-600">Documents to take (one on each line)</Label>
                      <Textarea id={`phd-tl-docs-${i}`} rows={2} value={p.documents} onChange={e => setPhase(i, 'documents', e.target.value)} className="mt-1 border-slate-200" />
                    </div>
                    <div>
                      <Label htmlFor={`phd-tl-amount-${i}`} className="text-xs font-semibold text-slate-600">Amount to take (₹)</Label>
                      <Input id={`phd-tl-amount-${i}`} type="text" inputMode="numeric" value={p.amount} onChange={e => setPhase(i, 'amount', digitsOnly(e.target.value).slice(0, 8))} className="mt-1 h-10 border-slate-200" />
                    </div>
                  </div>
                </fieldset>
              ))}
            </div>

            <div className="space-y-1.5 rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
              <p className={gap === 0 ? 'font-medium text-emerald-700' : 'font-medium text-amber-800'}>
                In the 4 phases: {rupee(planned)} · balance of the scholar: {rupee(fees.due)}
                {gap === 0 ? ' · matches' : gap > 0 ? ` · ${rupee(gap)} is not in any phase` : ` · ${rupee(-gap)} more than the balance`}
              </p>
              {dates && <p className="text-xs text-slate-600">Last phase ends on {phdDate(dates.phases[3].end)}. If the fee is not complete, the admission is cancelled automatically on {phdDate(dates.cancelOn)} (5 days later).</p>}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTlOpen(false)} disabled={!!busy} className="border-slate-200">Cancel</Button>
            <Button onClick={saveTimeline} disabled={!!busy} className="bg-teal-700 text-white hover:bg-teal-800">
              {busy === 'timeline' && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{timeline ? 'Save changes' : 'Save timeline'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
