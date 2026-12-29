import { useEffect, useState } from 'react';
import { CalendarCheck, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Textarea } from '@/components/ui/textarea';
import { phdTfApi } from '@/lib/api';
import { phdDateTime, phdTimeInput } from '@/lib/phd';
import { PhdWhenField } from '../PhdWhenField';

const valuesOf = m => ({ at: m ? phdTimeInput(m.at) : '', notes: m?.notes || '' });

// The meeting the TF Panel held on this Research Work: when, and what was said (optional). onDirty(bool): something is typed
// here that is not saved
export function PhdTfMeeting({ scholar, onSaved, onDirty }) {
  const { meeting } = scholar.work;
  const [base, setBase] = useState(meeting);           // the saved meeting these boxes started from
  const [values, setValues] = useState(() => valuesOf(meeting));
  const [busy, setBusy] = useState(false);
  const was = valuesOf(base);
  const dirty = values.at !== was.at || values.notes.trim() !== was.notes;
  // another login saved: the boxes follow, unless something is being typed here
  if (!dirty && (meeting?.savedAt || null) !== (base?.savedAt || null)) { setBase(meeting); setValues(valuesOf(meeting)); }
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const fresh = await phdTfApi.saveMeeting(scholar._id, { at: new Date(values.at).toISOString(), notes: values.notes, savedAt: base?.savedAt || null });
      setBase(fresh.work.meeting); setValues(valuesOf(fresh.work.meeting)); onSaved(fresh);
      toast.success('Meeting saved');
    } catch (err) { toast.error(err.message || 'Could not save the meeting'); }
    finally { setBusy(false); }
  }

  if (scholar.cancelled) return <p className="text-sm text-slate-700">{meeting ? `Held on ${phdDateTime(meeting.at)}` : 'Not marked'}</p>;
  return (
    <form onSubmit={save}>
      <p className="text-xs text-slate-600">{meeting ? `Meeting held on ${phdDateTime(meeting.at)}${meeting.byName ? `, marked by ${meeting.byName}` : ''}.` : 'Mark the date and time after the meeting is held.'}</p>
      <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
        <PhdWhenField id="phd-tf-meeting" label="Meeting date and time" value={values.at} onChange={at => setValues(v => ({ ...v, at }))} />
        <div>
          <label htmlFor="phd-tf-meeting-notes" className="text-sm font-medium text-slate-900">Meeting notes <span className="font-normal text-slate-500">(optional)</span></label>
          <Textarea id="phd-tf-meeting-notes" rows={2} maxLength={3000} value={values.notes} onChange={e => setValues(v => ({ ...v, notes: e.target.value }))} className="mt-1 border-slate-200 bg-white" />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy || !dirty || !values.at}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-violet-700 px-4 text-sm font-semibold text-white hover:bg-violet-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 disabled:opacity-50">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarCheck className="h-4 w-4" />}Save meeting
        </button>
        {dirty && <span className="text-xs font-medium text-amber-800">Not saved yet</span>}
      </div>
    </form>
  );
}
