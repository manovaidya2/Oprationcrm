import { useId, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';

// A window that asks before a step is done. noteLabel: with a note, which has to be written (noteOptional: it can stay empty); onDone(note) does the step and
// throws when it fails. children: what is shown above the note. ready: false keeps the button closed.
export function PhdNoteDialog({ open, onClose, title, about, noteLabel, noteOptional = false, action, tone = 'bg-violet-700 hover:bg-violet-800', ready = true, onDone, children }) {
  const id = useId();
  const [note, setNote] = useState('');   // stays when the window is closed and opened again
  const [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault();
    setBusy(true);
    try { await onDone(note.trim()); setNote(''); onClose(); }
    catch (err) { toast.error(err.message || 'Could not save. Try again.'); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={o => { if (!o && !busy) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{about}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          {children}
          {noteLabel && (
            <div>
              <label htmlFor={id} className="text-sm font-medium text-slate-900">{noteLabel}{noteOptional && <span className="font-normal text-slate-500"> (optional)</span>}</label>
              <Textarea id={id} autoFocus={!noteOptional} rows={4} maxLength={3000} value={note} onChange={e => setNote(e.target.value)} className="mt-1 border-slate-200 bg-white" />
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Go back</Button>
            <Button type="submit" disabled={busy || !ready || (!!noteLabel && !noteOptional && !note.trim())} className={`text-white ${tone}`}>
              {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{action}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
