import { useState } from 'react';
import { CalendarClock, Loader2, Send, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { phdTeamApi } from '@/lib/api';

// The PhD Coordinator's check of a submitted admission (inside the scholar page's decision card): tick what was checked,
// make the timeline (onMake opens its form), then send it to the PhD Accountant; or send it back to the centre with what
// has to be corrected. Without its timeline the admission cannot be sent on.
export function PhdCoordinatorCheck({ scholar, apply, onMake }) {
  const made = !!scholar.timeline?.startDate;
  const [checks, setChecks] = useState({});
  const [busy, setBusy] = useState('');            // '' | 'send' | 'back'
  const [backOpen, setBackOpen] = useState(false);
  const [reason, setReason] = useState('');

  const parts = [
    ['details', 'Details, contact and qualifications are correct'],
    ['payment', 'Payment and its screenshot are correct'],
    ['documents', 'Documents PDF is complete and readable'],
  ];
  const ticked = parts.filter(([key]) => checks[key]).length;

  async function sendToAccountant() {
    if (ticked < parts.length) return toast.error('Tick every part after you check it, then send');
    setBusy('send');
    try { apply(await phdTeamApi.sendToAccountant(scholar._id, checks)); toast.success('Sent to the PhD Accountant'); }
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

  return (
    <div className="mt-3 border-t border-slate-100 pt-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">Tick after you check</h3>
        <span className="text-xs tabular-nums text-slate-500">{ticked} of {parts.length}</span>
      </div>
      <div className="mt-2 space-y-2">
        {parts.map(([key, label]) => (
          <label key={key} className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm ${checks[key] ? 'border-teal-300 bg-teal-50 text-teal-900' : 'border-slate-200 text-slate-800'}`}>
            <input type="checkbox" checked={!!checks[key]} onChange={e => setChecks(c => ({ ...c, [key]: e.target.checked }))} className="h-4 w-4 shrink-0 accent-teal-700" />
            {label}
          </label>
        ))}
      </div>
      <div className="mt-3 space-y-2">
        {!made && (
          <Button onClick={onMake} disabled={!!busy} className="h-11 w-full bg-teal-700 text-white hover:bg-teal-800">
            <CalendarClock className="mr-1.5 h-4 w-4" />Make admission timeline
          </Button>
        )}
        <Button onClick={sendToAccountant} disabled={!!busy || !made} className="h-11 w-full bg-teal-700 text-white hover:bg-teal-800">
          {busy === 'send' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}Send to PhD Accountant
        </Button>
        {!made && <p className="text-xs text-slate-600">Make the timeline first. Then you can send it to the PhD Accountant.</p>}
        <Button variant="outline" onClick={() => setBackOpen(true)} disabled={!!busy} className="h-10 w-full border-slate-300 text-slate-800">
          <Undo2 className="mr-1.5 h-4 w-4" />Send back to centre
        </Button>
      </div>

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
            <Button variant="outline" onClick={() => setBackOpen(false)} disabled={!!busy} className="border-slate-200">Go back</Button>
            <Button onClick={sendBack} disabled={!!busy} className="bg-amber-600 text-white hover:bg-amber-700">
              {busy === 'back' && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Send back to centre
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
