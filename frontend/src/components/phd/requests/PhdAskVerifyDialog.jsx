import { useState } from 'react';
import { BadgeCheck, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { phdAskApi } from '@/lib/api';
import { phdAskOf, phdDate } from '@/lib/phd';

// A deliverable the PhD Coordinator asked for that has no window of its own: one added for this student only (the PhD Accountant
// verifies it once it is ticked as sent), or a document that cannot be made yet (it says what is needed). onChanged(fresh scholar)
export function PhdAskVerifyDialog({ student, itemKey, onClose, onChanged }) {
  const [busy, setBusy] = useState(false);
  const ask = phdAskOf(student, itemKey);
  if (!ask) return null;
  const verified = ask.state === 'verified';
  async function verify() {
    setBusy(true);
    try { onChanged(await phdAskApi.verify(student._id, ask.item)); toast.success('Verified. The PhD Coordinator sees it now.'); onClose(); }
    catch (e) { toast.error(e.message || 'Could not verify it'); setBusy(false); }
  }
  return (
    <Dialog open onOpenChange={o => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{ask.name}</DialogTitle>
          <DialogDescription>{student.name}. Soft copy requested by {ask.requestedBy || 'the PhD Coordinator'} on {phdDate(ask.requestedAt)}.</DialogDescription>
        </DialogHeader>
        {verified ? <p className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"><BadgeCheck className="mt-0.5 h-4 w-4 shrink-0" />Verified{ask.verifiedBy ? ` by ${ask.verifiedBy}` : ''} on {phdDate(ask.verifiedAt)}.</p> : (
          <div className="space-y-3">
            <p className={`rounded-xl border px-4 py-3 text-sm ${ask.left || ask.changed ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-slate-200 bg-slate-50 text-slate-700'}`}>
              {ask.left ? `${ask.left}. It can be verified after that.` : ask.changed ? 'It changed after you verified it. Verify it again.' : 'It is ticked as sent in PhD Inventory. There is no document made in the CRM for it.'}
            </p>
            {!ask.letter && (
              <Button onClick={verify} disabled={busy || !!ask.left} className="h-11 w-full bg-emerald-700 text-white hover:bg-emerald-800">
                {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <BadgeCheck className="mr-1.5 h-4 w-4" />}Verify: everything is correct
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
