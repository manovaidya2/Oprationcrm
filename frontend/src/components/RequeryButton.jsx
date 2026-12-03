import { useState } from 'react';
import { Loader2, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { paymentQueriesApi } from '@/lib/api';
import { refreshNavCounts } from '@/lib/navCounts';

// Re-query: the counselor asks again about a payment query (the fee has still not come in). It moves to the Viewer
// Counselor's Re-query tab — their most important one — until it is closed, and they are told. A closed query is
// opened again. Used wherever queries are raised: Admission Timeline billing, Centre Billing, Request Marksheets and
// Payment Queries.
export function RequeryButton({ queryId, subject, count = 0, closed = false, onDone, size = 'sm', className = '' }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function requery() {
    setBusy(true);
    try {
      const q = await paymentQueriesApi.requery(queryId, note.trim());
      toast.success(`Re-queried${subject ? ` — ${subject}` : ''}: it is in the Viewer Counselor's Re-query tab${closed ? ' (opened again)' : ''}`);
      setOpen(false);
      setNote('');
      refreshNavCounts();
      onDone?.(q);
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  }

  return (
    <>
      <Button type="button" size={size} variant="outline" className={`border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800 ${className}`}
        onClick={e => { e.stopPropagation(); setOpen(true); }}>
        <RotateCcw className="mr-1.5 h-3.5 w-3.5"/>{closed ? 'Re-query (open again)' : count > 0 ? 'Re-query again' : 'Re-query'}
      </Button>
      <Dialog open={open} onOpenChange={v => { if (!busy) setOpen(v); }}>
        <DialogContent className="max-w-md" onClick={e => e.stopPropagation()}>
          <DialogHeader><DialogTitle>Re-query{subject ? ` — ${subject}` : ''}</DialogTitle></DialogHeader>
          <p className="text-sm text-slate-600">
            Ask the Viewer Counselor again. The query moves to their <b className="text-red-700">Re-query</b> tab (the top of their list) and they are told.
            {closed && ' It was closed — it is opened again.'}
            {count > 0 && ` It has been re-queried ${count} time${count === 1 ? '' : 's'} before.`}
          </p>
          <div>
            <Label className="text-xs font-semibold text-slate-600">Message (optional)</Label>
            <Textarea value={note} onChange={e => setNote(e.target.value)} rows={3} maxLength={500} className="mt-1"
              placeholder="e.g. The centre promised by 5 Dec — still not paid"/>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
            <Button className="bg-red-600 hover:bg-red-700" disabled={busy} onClick={requery}>
              {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin"/> : <RotateCcw className="mr-1.5 h-4 w-4"/>}Re-query
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
