import { useState } from 'react';
import { AlertTriangle, CalendarClock, CheckCircle2, CircleAlert, Loader2, Pencil, Send, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { phdAccountantApi, phdTeamApi } from '@/lib/api';
import { PHD_TIMELINE_STATUSES, phdDate, phdOrcid, phdOrcidOk, phdPaymentCheckable, phdWorkCameBack, phdWorkProblem, rupee } from '@/lib/phd';

const digitsOnly = v => String(v || '').replace(/\D/g, '').slice(0, 9);

// one line of "can it be sent on": a tick, or a mark with what is left
function Line({ ok, title, children }) {
  return (
    <li className="flex items-start gap-3 px-5 py-3.5">
      {ok ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" /> : <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />}
      <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-slate-900">{title}</p>{children}</div>
    </li>
  );
}

// The PhD Accountant's step: every payment that is with him checked, at least one verified, then on to the TF Panel.
function SendToTf({ scholar, busy, onSend }) {
  const work = scholar.phdWork || {};
  const paid = scholar.fees?.work || {};
  const waiting = (scholar.payments || []).filter(p => p.purpose === 'work' && phdPaymentCheckable(p) && p.status === 'pending').length;
  const sentOn = PHD_TIMELINE_STATUSES.includes(scholar.status);
  const checked = waiting === 0 && paid.verified > 0;
  const left = waiting > 0 ? 'First check the waiting payment below. Then this request can be sent to the TF Panel.'
    : !checked ? 'No payment is verified yet. The request can be sent to the TF Panel after one is verified.'
    : !sentOn ? 'The admission is with the centre or the PhD Coordinator again. Send the Research Work when it comes back to you.' : '';
  return (
    <section className="overflow-hidden rounded-2xl border border-violet-200 bg-white">
      <div className="border-b border-violet-100 bg-violet-50/60 px-5 py-3.5">
        <h2 className="text-sm font-semibold text-slate-900">Verify, then send to the TF Panel</h2>
        <p className="mt-0.5 text-xs text-slate-600">Sent to you by the PhD Coordinator{work.forwardedAt ? ` on ${phdDate(work.forwardedAt)}` : ''}.</p>
      </div>
      <ul className="divide-y divide-slate-100">
        <Line ok={!!work.orcidId} title="ORCID iD is filled"><p className="mt-0.5 text-sm tabular-nums text-slate-700">{work.orcidId}</p></Line>
        <Line ok={checked} title={waiting > 0 ? `${waiting} payment${waiting === 1 ? ' waits' : 's wait'} for your check` : checked ? 'Payment is verified' : 'No payment is verified yet'}>
          <p className="mt-0.5 text-sm text-slate-700">{rupee(paid.verified)} verified of {rupee(work.fee)}{paid.due > 0 ? `. ${rupee(paid.due)} is not paid yet.` : ''}</p>
        </Line>
      </ul>
      <div className="border-t border-slate-100 p-5">
        <Button onClick={onSend} disabled={busy || !!left} className="h-10 w-full bg-violet-700 text-white hover:bg-violet-800 sm:w-auto">
          {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}Send to TF Panel
        </Button>
      </div>
      {left && <p className="border-t border-slate-100 bg-amber-50 px-5 py-3 text-sm text-amber-900">{left}</p>}
    </section>
  );
}

// Where the Research Work request is, on top of the PhD team's Research Work side.
// With the PhD Coordinator (canDecide) it is the place to act: fill the ORCID iD the centre left empty, make the Research
// Work timeline (onMake), then send the request on to the PhD Accountant (not possible without these two); or send it back
// to the centre with what to correct (the charge, more money …), or correct the charge and the ORCID iD here.
// mine: the one looking is the PhD Accountant, who checks its payments and then sends the request to the TF Panel. onChanged(fresh scholar) after each action.
export function PhdWorkDecision({ scholar, canDecide = false, mine = false, onMake, onChanged }) {
  const work = scholar.phdWork || {};
  const stage = scholar.workStage;
  const [busy, setBusy] = useState('');       // '' | 'forward' | 'back' | 'edit' | 'orcid'
  const [orcid, setOrcid] = useState('');     // the ORCID iD being filled
  const [open, setOpen] = useState('');       // '' | 'back' | 'edit'
  const [reason, setReason] = useState('');
  const [draft, setDraft] = useState({ fee: '', orcidId: '' });

  if (!stage || scholar.status === 'Cancelled') return null;
  const run = async (key, call, done) => {
    setBusy(key);
    try { onChanged?.(await call()); toast.success(done); setOpen(''); }
    catch (e) { toast.error(e.message || 'Could not save'); }
    finally { setBusy(''); }
  };
  const box = 'flex items-start gap-3 rounded-2xl border px-5 py-4 text-sm';
  if (stage === 'back') {
    return (
      <div className={`${box} border-rose-200 bg-rose-50 text-rose-900`}>
        <Undo2 className="mt-0.5 h-5 w-5 shrink-0" />
        <div className="min-w-0"><p className="font-semibold">Sent back to the centre to correct</p>
          <p className="mt-0.5 whitespace-pre-wrap break-words">{work.sentBackReason || 'No reason was written.'}</p>
          <p className="mt-1 text-xs text-rose-800">It comes to the PhD Coordinator again when the centre sends it.</p></div>
      </div>
    );
  }
  if (stage === 'tf') {
    return (
      <div className={`${box} border-violet-200 bg-violet-50 text-violet-900`}>
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
        <div><p className="font-semibold">Verified and sent to the TF Panel</p>
          <p className="mt-0.5">Sent on {phdDate(work.tf?.sentAt)}{work.tf?.sentBy?.name ? ` by ${work.tf.sentBy.name}` : ''}. The TF Panel sees the Research Work and the scholar's details, not the money.</p></div>
      </div>
    );
  }
  if (stage === 'verified') {   // what the PhD Coordinator is told of it
    return (
      <div className={`${box} border-emerald-200 bg-emerald-50 text-emerald-900`}>
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
        <div><p className="font-semibold">Verified by the PhD Accountant</p>
          <p className="mt-0.5">{work.forwardedAt ? `You sent it on ${phdDate(work.forwardedAt)}. ` : ''}Verified on {phdDate(work.verifiedAt)}{work.verifiedBy ? ` by ${work.verifiedBy}` : ''}.</p></div>
      </div>
    );
  }
  if (stage === 'forwarded' && mine) return <SendToTf scholar={scholar} busy={!!busy} onSend={() => run('tf', () => phdAccountantApi.sendWorkToTf(scholar._id), 'Research Work sent to the TF Panel')} />;
  if (stage === 'forwarded') {
    return (
      <div className={`${box} border-emerald-200 bg-emerald-50 text-emerald-900`}>
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
        <div><p className="font-semibold">Checked and sent to the PhD Accountant</p>
          <p className="mt-0.5">{work.forwardedAt ? `Sent on ${phdDate(work.forwardedAt)}. ` : ''}The PhD Accountant checks its payment and verifies it.</p></div>
      </div>
    );
  }
  if (!canDecide) {
    return (
      <div className={`${box} border-amber-200 bg-amber-50 text-amber-900`}>
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
        <div><p className="font-semibold">With the PhD Coordinator to check</p>
          <p className="mt-0.5">Its payments can be checked after the PhD Coordinator sends the request on.</p></div>
      </div>
    );
  }

  const admissionSent = PHD_TIMELINE_STATUSES.includes(scholar.status);
  const forward = () => run('forward', () => phdTeamApi.forwardWork(scholar._id), 'Research Work sent to the PhD Accountant');
  const sendBack = () => {
    if (reason.trim().length < 3) return toast.error('Write what the centre has to correct');
    run('back', () => phdTeamApi.sendBackWork(scholar._id, reason.trim()), 'Research Work sent back to the centre');
  };
  const saveOrcid = e => {
    e.preventDefault();
    if (!phdOrcidOk(orcid)) return toast.error('The ORCID iD has 16 digits, like 0000-0002-1825-0097');
    run('orcid', () => phdTeamApi.editWork(scholar._id, { orcidId: orcid }), 'ORCID iD saved');
  };
  const paid = scholar.fees?.work || {};
  const timeline = scholar.workTimeline?.startDate ? scholar.workTimeline : null;
  const steps = [!work.orcidId && 'fill the ORCID iD', !timeline && 'make the Research Work timeline', !admissionSent && 'send the admission to the PhD Accountant'].filter(Boolean);
  const left = steps.length ? `First ${steps.length > 1 ? `${steps.slice(0, -1).join(', ')} and ${steps.at(-1)}` : steps[0]}. Then this request can be sent on.` : '';
  const saveEdit = () => {
    const problem = phdWorkProblem({ ...draft, selected: true });
    if (problem) return toast.error(problem);
    run('edit', () => phdTeamApi.editWork(scholar._id, { fee: Number(draft.fee), orcidId: draft.orcidId }), 'Research Work corrected');
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-teal-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-teal-100 bg-teal-50/60 px-5 py-3.5">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900">Check this Research Work request</h2>
          <p className="mt-0.5 text-xs text-slate-600">It is with you: not sent to the PhD Accountant yet. Send it on, send it back to the centre, or correct it yourself.</p>
        </div>
        <span className="whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">Research Work not sent yet</span>
      </div>
      {phdWorkCameBack(scholar) && (
        <p className="flex items-start gap-2 border-b border-rose-100 bg-rose-50 px-5 py-3 text-sm text-rose-900">
          <Undo2 className="mt-0.5 h-4 w-4 shrink-0" />It came back to you: it was sent to the PhD Accountant without an ORCID iD.
        </p>
      )}
      <ul className="divide-y divide-slate-100">
        <Line ok={!!work.orcidId} title={work.orcidId ? 'ORCID iD is filled' : 'ORCID iD is not filled by the centre'}>
          {work.orcidId ? <p className="mt-0.5 text-sm tabular-nums text-slate-700">{work.orcidId}</p> : (
            <>
              <p className="mt-0.5 text-sm text-slate-700">Ask the scholar or the centre for it, then write it here.</p>
              <form onSubmit={saveOrcid} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="sm:w-64">
                  <Label htmlFor="phd-work-orcid-fill" className="text-xs font-semibold text-slate-600">ORCID iD *</Label>
                  <Input id="phd-work-orcid-fill" type="text" autoComplete="off" value={orcid} onChange={e => setOrcid(phdOrcid(e.target.value))}
                    placeholder="0000-0000-0000-0000" maxLength={19} className="mt-1 h-10 border-slate-300 text-base tabular-nums" />
                </div>
                <Button type="submit" disabled={!!busy || !orcid} className="h-10 bg-teal-700 text-white hover:bg-teal-800">
                  {busy === 'orcid' && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Save ORCID iD
                </Button>
              </form>
            </>
          )}
        </Line>
        <Line ok={paid.paid > 0} title={paid.paid > 0 ? `${rupee(paid.paid)} paid of ${rupee(work.fee)}` : 'No payment for the charge yet'}>
          <p className="mt-0.5 text-sm text-slate-700">{paid.due > 0 ? `${rupee(paid.due)} of the charge is not paid yet.` : 'The full charge is paid.'}</p>
        </Line>
        <Line ok={!!timeline} title={timeline ? 'Research Work timeline is made' : 'Research Work timeline is not made'}>
          {timeline ? <p className="mt-0.5 text-sm text-slate-700">2 phases of {timeline.phaseDays} days from {phdDate(timeline.startDate)}</p>
            : onMake && <Button onClick={onMake} disabled={!!busy} className="mt-2 h-10 bg-violet-700 text-white hover:bg-violet-800"><CalendarClock className="mr-1.5 h-4 w-4" />Make timeline</Button>}
        </Line>
        <Line ok={admissionSent} title={admissionSent ? 'Admission of this student is with the PhD Accountant already' : 'The admission is not sent to the PhD Accountant yet'}>
          <p className="mt-0.5 text-sm text-slate-700">{admissionSent ? 'The Research Work is sent apart from it, with the button below.' : 'The admission goes first, then the Research Work.'}</p>
        </Line>
      </ul>
      <div className="flex flex-col gap-2 border-t border-slate-100 p-5 sm:flex-row sm:flex-wrap">
        <Button onClick={forward} disabled={!!busy || !!left} className="h-10 bg-teal-700 text-white hover:bg-teal-800">
          {busy === 'forward' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}Send Research Work to PhD Accountant
        </Button>
        <Button variant="outline" onClick={() => { setReason(''); setOpen('back'); }} disabled={!!busy} className="h-10 border-slate-300 text-slate-800">
          <Undo2 className="mr-1.5 h-4 w-4" />Send back to centre
        </Button>
        <Button variant="outline" onClick={() => { setDraft({ fee: String(work.fee || ''), orcidId: work.orcidId || '' }); setOpen('edit'); }} disabled={!!busy} className="h-10 border-slate-300 text-slate-800">
          <Pencil className="mr-1.5 h-4 w-4" />{work.orcidId ? 'Edit charge or ORCID iD' : 'Edit charge'}
        </Button>
      </div>
      {left && <p className="border-t border-slate-100 bg-amber-50 px-5 py-3 text-sm text-amber-900">{left}</p>}

      <Dialog open={open === 'back'} onOpenChange={o => { if (!busy) setOpen(o ? 'back' : ''); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Send Research Work back to the centre</DialogTitle>
            <DialogDescription>{scholar.name}. The centre corrects the charge or adds a payment, and sends it to you again.</DialogDescription>
          </DialogHeader>
          <div>
            <Label htmlFor="phd-work-back-reason" className="text-xs font-semibold text-slate-600">What has the centre to correct? *</Label>
            <Textarea id="phd-work-back-reason" rows={4} value={reason} onChange={e => setReason(e.target.value)} maxLength={500} className="mt-1 border-slate-200" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen('')} disabled={!!busy} className="border-slate-200">Cancel</Button>
            <Button onClick={sendBack} disabled={!!busy} className="bg-rose-700 text-white hover:bg-rose-800">
              {busy === 'back' && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Send back to centre
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={open === 'edit'} onOpenChange={o => { if (!busy) setOpen(o ? 'edit' : ''); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Research Work</DialogTitle>
            <DialogDescription>{scholar.name}. The centre is told what you changed.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="phd-work-edit-fee" className="text-xs font-semibold text-slate-600">Research Work charge (₹) *</Label>
              <Input id="phd-work-edit-fee" type="text" inputMode="numeric" autoComplete="off" value={draft.fee} onChange={e => setDraft(d => ({ ...d, fee: digitsOnly(e.target.value) }))}
                className="mt-1 h-11 border-slate-200 text-base font-semibold" />
            </div>
            <div>
              <Label htmlFor="phd-work-edit-orcid" className="text-xs font-semibold text-slate-600">ORCID iD</Label>
              <Input id="phd-work-edit-orcid" type="text" autoComplete="off" value={draft.orcidId} onChange={e => setDraft(d => ({ ...d, orcidId: phdOrcid(e.target.value) }))}
                placeholder="0000-0000-0000-0000" maxLength={19} className="mt-1 h-11 border-slate-200 text-base tabular-nums" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen('')} disabled={!!busy} className="border-slate-200">Cancel</Button>
            <Button onClick={saveEdit} disabled={!!busy} className="bg-teal-700 text-white hover:bg-teal-800">
              {busy === 'edit' && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
