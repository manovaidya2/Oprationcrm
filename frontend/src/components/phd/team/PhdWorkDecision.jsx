import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Pencil, Send, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { phdTeamApi } from '@/lib/api';
import { PHD_TIMELINE_STATUSES, phdDate, phdOrcid, phdWorkProblem, rupee } from '@/lib/phd';

const digitsOnly = v => String(v || '').replace(/\D/g, '').slice(0, 9);

// Where the Research Work request is, on top of the PhD team's Research Work side.
// With the PhD Coordinator (canDecide) it is the place to act: send it on to the PhD Accountant, send it back to the
// centre with what to correct (the charge, more money …), or correct the charge and the ORCID iD here.
// onChanged(fresh scholar) after each of them.
export function PhdWorkDecision({ scholar, canDecide = false, onChanged }) {
  const work = scholar.phdWork || {};
  const stage = scholar.workStage;
  const [busy, setBusy] = useState('');       // '' | 'forward' | 'back' | 'edit'
  const [open, setOpen] = useState('');       // '' | 'back' | 'edit'
  const [reason, setReason] = useState('');
  const [draft, setDraft] = useState({ fee: '', orcidId: '' });

  if (!stage || scholar.status === 'Cancelled') return null;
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
  if (stage === 'forwarded') {
    return (
      <div className={`${box} border-emerald-200 bg-emerald-50 text-emerald-900`}>
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
        <div><p className="font-semibold">Checked and sent to the PhD Accountant</p>
          <p className="mt-0.5">{work.forwardedAt ? `Sent on ${phdDate(work.forwardedAt)}. ` : ''}The PhD Accountant checks the Research Work payments.</p></div>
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
  const run = async (key, call, done) => {
    setBusy(key);
    try { onChanged?.(await call()); toast.success(done); setOpen(''); }
    catch (e) { toast.error(e.message || 'Could not save'); }
    finally { setBusy(''); }
  };
  const forward = () => run('forward', () => phdTeamApi.forwardWork(scholar._id), 'Research Work sent to the PhD Accountant');
  const sendBack = () => {
    if (reason.trim().length < 3) return toast.error('Write what the centre has to correct');
    run('back', () => phdTeamApi.sendBackWork(scholar._id, reason.trim()), 'Research Work sent back to the centre');
  };
  const saveEdit = () => {
    const problem = phdWorkProblem({ ...draft, selected: true });
    if (problem) return toast.error(problem);
    run('edit', () => phdTeamApi.editWork(scholar._id, { fee: Number(draft.fee), orcidId: draft.orcidId }), 'Research Work corrected');
  };

  return (
    <section className="rounded-2xl border border-teal-200 bg-white">
      <div className="border-b border-teal-100 bg-teal-50/60 px-5 py-3.5">
        <h2 className="text-sm font-semibold text-slate-900">Check this Research Work request</h2>
        <p className="mt-0.5 text-xs text-slate-600">Charge {rupee(work.fee)} · {rupee(scholar.fees?.work?.paid)} paid. Send it on, send it back to the centre, or correct it yourself.</p>
      </div>
      <div className="flex flex-col gap-2 p-5 sm:flex-row sm:flex-wrap">
        <Button onClick={forward} disabled={!!busy || !admissionSent} className="h-10 bg-teal-700 text-white hover:bg-teal-800">
          {busy === 'forward' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}Send to PhD Accountant
        </Button>
        <Button variant="outline" onClick={() => { setReason(''); setOpen('back'); }} disabled={!!busy} className="h-10 border-slate-300 text-slate-800">
          <Undo2 className="mr-1.5 h-4 w-4" />Send back to centre
        </Button>
        <Button variant="outline" onClick={() => { setDraft({ fee: String(work.fee || ''), orcidId: work.orcidId || '' }); setOpen('edit'); }} disabled={!!busy} className="h-10 border-slate-300 text-slate-800">
          <Pencil className="mr-1.5 h-4 w-4" />Edit charge
        </Button>
      </div>
      {!admissionSent && <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-600">Send the admission to the PhD Accountant first. Then this request can be sent on.</p>}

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
              <Label htmlFor="phd-work-edit-orcid" className="text-xs font-semibold text-slate-600">ORCID iD <span className="font-normal text-slate-500">(optional)</span></Label>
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
