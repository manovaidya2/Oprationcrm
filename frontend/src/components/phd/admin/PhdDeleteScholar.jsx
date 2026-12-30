import { useState } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { phdApi } from '@/lib/api';
import { refreshNavCounts } from '@/lib/navCounts';

// Admin deletes a PhD student for good, at any stage: the forms, the payments, the timelines, the requests and the history go with it.
// It cannot be brought back, so the name has to be typed. onDeleted(): after it is gone
export function PhdDeleteScholar({ scholar, onDeleted }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const name = String(scholar.name || '').trim();
  const same = !name || typed.trim().toLowerCase() === name.toLowerCase();
  const payments = (scholar.payments || []).length;
  const close = () => { if (!busy) { setOpen(false); setTyped(''); } };
  async function remove(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await phdApi.remove(scholar._id, name);
      toast.success(`${name || 'The student'} is deleted`);
      refreshNavCounts();
      onDeleted();
    } catch (err) { toast.error(err.message || 'Could not delete it. Try again.'); setBusy(false); }
  }
  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)} className="h-9 border-red-300 text-red-700 hover:bg-red-50 hover:text-red-800"><Trash2 className="mr-1.5 h-4 w-4" />Delete student</Button>
      <Dialog open={open} onOpenChange={o => { if (!o) close(); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Delete {name || 'this student'} for good?</DialogTitle>
            <DialogDescription>
              The whole PhD admission is deleted: its forms and documents, {payments ? `its ${payments} payment${payments === 1 ? '' : 's'}, ` : ''}the timelines, the Research Work, every request and the history. It cannot be brought back.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={remove} className="space-y-4">
            {name && (
              <div>
                <label htmlFor="phd-delete-name" className="text-sm font-medium text-slate-900">Type the name of the student to confirm: <span className="font-semibold">{name}</span></label>
                <Input id="phd-delete-name" autoComplete="off" value={typed} onChange={e => setTyped(e.target.value)} className="mt-1 h-10 border-slate-200 bg-white" />
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy} onClick={close}>Keep the student</Button>
              <Button type="submit" disabled={busy || !same} className="bg-red-700 text-white hover:bg-red-800">{busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Trash2 className="mr-1.5 h-4 w-4" />}Delete for good</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
