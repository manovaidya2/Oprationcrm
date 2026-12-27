import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { phdTeamApi } from '@/lib/api';
import { PHD_PHASES, PHD_WORK_PHASES, digitsOnly, phdDate, phdDayInput, phdPhaseDates } from '@/lib/phd';

const QUICK_DAYS = [10, 15, 20];
const TONE = {
  admission: { button: 'bg-teal-700 text-white hover:bg-teal-800', quick: 'border-teal-700 bg-teal-700 text-white', dot: 'bg-teal-50 text-teal-800' },
  work:      { button: 'bg-violet-700 text-white hover:bg-violet-800', quick: 'border-violet-700 bg-violet-700 text-white', dot: 'bg-violet-50 text-violet-800' },
};

function FormBody({ kind, scholar, busy, setBusy, onClose, onSaved }) {
  const isWork = kind === 'work';
  const from = isWork ? scholar.workTimeline : scholar.timeline;
  const saved = from?.startDate ? from : null;
  const [startDate, setStartDate] = useState(() => phdDayInput(saved?.startDate || new Date()));
  const [phaseDays, setPhaseDays] = useState(() => String(saved?.phaseDays || 15));
  const tone = TONE[kind];
  const count = isWork ? PHD_WORK_PHASES : PHD_PHASES;
  const dates = phdPhaseDates(startDate, phaseDays, count);

  async function save() {
    if (!startDate) return toast.error('Choose the start date');
    if (!dates) return toast.error('Enter the days in a phase');
    setBusy(true);
    try {
      onSaved(await (isWork ? phdTeamApi.saveWorkTimeline : phdTeamApi.saveTimeline)(scholar._id, { startDate, phaseDays: Number(phaseDays) }));
      toast.success(`${isWork ? 'Research Work' : 'Admission'} timeline ${saved ? 'changed' : 'made'}`);
      onClose();
    } catch (e) { toast.error(e.message || 'Could not save the timeline'); }
    finally { setBusy(false); }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{saved ? 'Change' : 'Make'} {isWork ? 'Research Work' : 'admission'} timeline</DialogTitle>
        <DialogDescription>{scholar.name} · {count} phases</DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="phd-tl-start" className="text-xs font-semibold text-slate-600">Start date *</Label>
            <Input id="phd-tl-start" type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="mt-1 h-10 border-slate-200" />
          </div>
          <div>
            <Label htmlFor="phd-tl-days" className="text-xs font-semibold text-slate-600">Days in a phase *</Label>
            <div className="mt-1 flex items-center gap-1.5">
              <Input id="phd-tl-days" type="text" inputMode="numeric" value={phaseDays} onChange={e => setPhaseDays(digitsOnly(e.target.value).slice(0, 3))} className="h-10 w-14 shrink-0 border-slate-200" />
              {QUICK_DAYS.map(d => (
                <button key={d} type="button" aria-label={`${d} days`} aria-pressed={phaseDays === String(d)} onClick={() => setPhaseDays(String(d))}
                  className={`h-10 flex-1 rounded-lg border px-2 text-sm font-semibold tabular-nums ${phaseDays === String(d) ? tone.quick : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>{d}</button>
              ))}
            </div>
          </div>
        </div>

        {dates && (
          <ol className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {dates.phases.map((p, i) => (
              <li key={i} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${tone.dot}`}>{i + 1}</span>
                <span className="font-semibold text-slate-900">Phase {i + 1}</span>
                <span className="ml-auto text-right tabular-nums text-slate-600">{phdDate(p.start)} to {phdDate(p.end)}</span>
              </li>
            ))}
          </ol>
        )}
        {dates && !isWork && <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-xs text-slate-600">If the fee is not complete, the admission is cancelled automatically on {phdDate(dates.cancelOn)}, 5 days after the last phase.</p>}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={busy} className="border-slate-200">Go back</Button>
        <Button onClick={save} disabled={busy} className={tone.button}>
          {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{saved ? 'Save changes' : 'Save timeline'}
        </Button>
      </DialogFooter>
    </>
  );
}

// Make or change a timeline: the start date and the days in a phase, nothing else (documents and money are not tied to a phase).
// kind: 'admission' (4 phases) | 'work' (2 phases) | '' = closed. The two are filled and saved apart.
export function PhdTimelineFormDialog({ kind, scholar, onClose, onSaved }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={!!kind} onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        {kind && <FormBody key={kind} kind={kind} scholar={scholar} busy={busy} setBusy={setBusy} onClose={onClose} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}
