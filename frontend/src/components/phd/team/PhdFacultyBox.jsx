import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { phdTeamApi } from '@/lib/api';

// "Faculty of Registration" on the Entrance Exam Form: the centre leaves it empty, the PhD Coordinator writes it here.
export default function PhdFacultyBox({ scholar, apply }) {
  const saved = scholar.entranceForm?.faculty || '';
  const [value, setValue] = useState(saved);
  const [mode, setMode] = useState(scholar.registrationMode || '');
  const [number, setNumber] = useState(scholar.enrollmentNumber || '');
  const [busy, setBusy] = useState(false);
  const numberChanged = number.trim() !== (scholar.enrollmentNumber || '');
  const changed = value.trim() !== saved || mode !== (scholar.registrationMode || '') || numberChanged;

  async function save(e) {
    e.preventDefault();
    if (!value.trim()) return toast.error('Write the faculty of registration');
    setBusy(true);
    try {
      apply(await phdTeamApi.saveFaculty(scholar._id, value.trim(), mode || undefined, numberChanged ? number.trim() : undefined));
      toast.success('Registration details saved');
    }
    catch (err) { toast.error(err.message || 'Could not save'); }
    finally { setBusy(false); }
  }

  return (
    <form onSubmit={save} className={`mt-3 rounded-xl border px-3 py-3 ${saved ? 'border-slate-200' : 'border-amber-300 bg-amber-50'}`}>
      <Label htmlFor="phd-faculty" className="text-sm font-semibold text-slate-900">Faculty of Registration</Label>
      <p className="text-xs text-slate-600">{saved ? 'Shown on the Entrance Exam Form.' : 'The centre leaves this empty on the Entrance Exam Form. Fill it here.'}</p>
      <div className="mt-2 grid gap-2">
        <Input id="phd-faculty" value={value} onChange={e => setValue(e.target.value)} maxLength={120} autoComplete="off" className="h-10 border-slate-300 bg-white" />
        <Label htmlFor="phd-mode">Mode of registration</Label>
        <select id="phd-mode" value={mode} onChange={e => setMode(e.target.value)} className="h-10 rounded-md border border-slate-300 bg-white px-3">
          <option value="" disabled>Select mode</option>
          <option>Full-Time</option><option>Part-Time</option>
        </select>
        <Label htmlFor="phd-enrollment">University enrollment number</Label>
        <Input id="phd-enrollment" value={number} onChange={e => setNumber(e.target.value)} maxLength={80} placeholder="Enter when issued by the university" className="h-10 border-slate-300 bg-white" />
        <Button type="submit" disabled={busy || !changed} className="h-10 shrink-0 bg-teal-700 text-white hover:bg-teal-800">{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Save</Button>
      </div>
    </form>
  );
}
