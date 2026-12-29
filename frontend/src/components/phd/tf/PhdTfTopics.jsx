import { useEffect, useState } from 'react';
import { BadgeCheck, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { phdTfApi } from '@/lib/api';
import { PHD_TF_PRINTED, PHD_TOPICS, phdDate, phdTopic } from '@/lib/phd';

const ROWS = [...PHD_TOPICS, ['guide', 'Guide name']];

const valuesOf = s => ({ ...Object.fromEntries(PHD_TOPICS.map(([key]) => [key, phdTopic(s, key)])), guide: s.guideName || '' });
const line = v => v.trim().replace(/\s+/g, ' ');   // as the server saves it

// The TF Panel fills the three topics (one for the synopsis and the thesis, one for each research paper) and the guide's name here. Any of them can stay empty and be filled later. It reads them
// once more and confirms them: from then on the letters print them. The PhD Coordinator and PhD Inventory see them too.
// onDirty(bool): something is typed here that is not saved
export function PhdTfTopics({ scholar, onSaved, onDirty }) {
  const [base, setBase] = useState(scholar);          // the saved version these boxes started from
  const [values, setValues] = useState(() => valuesOf(scholar));
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);        // the window "check and confirm" is open
  const was = valuesOf(base);
  const dirty = Object.keys(was).some(k => line(values[k]) !== was[k]);
  // another login saved: the boxes follow, unless something is being typed here
  if (!dirty && (scholar.topicsSaved?.at || null) !== (base.topicsSaved?.at || null)) { setBase(scholar); setValues(valuesOf(scholar)); }
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);

  async function save() {
    setBusy(true);
    try {
      const { guide, ...topics } = values;
      const fresh = await phdTfApi.saveTopics(scholar._id, { topics, guideName: guide, savedAt: base.topicsSaved?.at || null });
      setBase(fresh); setValues(valuesOf(fresh)); onSaved(fresh); setAsking(false);
      toast.success('Topics and guide confirmed. The letters take them now.');
    } catch (e) { toast.error(e.message || 'Could not save'); }
    finally { setBusy(false); }
  }

  if (scholar.cancelled) {   // nothing is to be filled any more
    return (
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-2">
        {ROWS.map(([key, label]) => (
          <div key={key}><dt className="text-xs text-slate-500">{label}</dt><dd className="break-words text-sm font-medium text-slate-900">{was[key] || 'Not filled'}</dd></div>
        ))}
      </dl>
    );
  }
  const set = key => e => setValues(v => ({ ...v, [key]: e.target.value }));
  const saved = scholar.topicsSaved;
  const confirmed = !!saved?.confirmedAt;
  const ready = dirty || (!confirmed && Object.values(was).some(Boolean));   // something new, or saved before and not confirmed
  const by = saved?.byName ? ` by ${saved.byName}` : '';
  return (
    <form onSubmit={e => { e.preventDefault(); if (ready) setAsking(true); }}>
      <p className="text-xs text-slate-600">{confirmed ? `Confirmed on ${phdDate(saved.confirmedAt)}${by}. The letters take them from here.`
        : saved ? `Saved on ${phdDate(saved.at)}${by}, not confirmed yet. The letters take them after you confirm.`
          : 'Fill what you have now. The rest can be filled later. The letters take them after you confirm.'}</p>
      <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
        {PHD_TOPICS.map(([key, label]) => (
          <div key={key}>
            <label htmlFor={`phd-tf-${key}`} className="text-sm font-medium text-slate-900">{label}</label>
            <Textarea id={`phd-tf-${key}`} rows={2} maxLength={300} value={values[key]} onChange={set(key)} className="mt-1 border-slate-200 bg-white" />
          </div>
        ))}
        <div>
          <label htmlFor="phd-tf-guide" className="text-sm font-medium text-slate-900">Guide name</label>
          <Input id="phd-tf-guide" maxLength={200} value={values.guide} onChange={set('guide')} className="mt-1 h-10 border-slate-200 bg-white" />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy || !ready}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-violet-700 px-4 text-sm font-semibold text-white hover:bg-violet-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 disabled:opacity-50">
          <BadgeCheck className="h-4 w-4" />Save and confirm
        </button>
        {ready && <span className="text-xs font-medium text-amber-800">{dirty ? 'Not saved yet' : 'Not confirmed yet'}</span>}
      </div>

      <Dialog open={asking} onOpenChange={open => { if (!busy) setAsking(open); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Check and confirm</DialogTitle>
            <DialogDescription>{scholar.name}. The letters print these exactly as they are written here.</DialogDescription>
          </DialogHeader>
          <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-4">
            {ROWS.map(([key, label]) => {
              const value = line(values[key]);
              return (
                <div key={key} className="py-2.5">
                  <dt className="text-xs text-slate-500">{label}</dt>
                  <dd className={`break-words text-sm font-semibold ${value ? 'text-slate-900' : 'text-slate-400'}`}>{value || 'Empty'}</dd>
                  {value && <dd className="mt-0.5 text-xs text-slate-600">{PHD_TF_PRINTED[key]}</dd>}
                </div>
              );
            })}
          </dl>
          <p className="text-xs text-slate-600">If a letter is already verified and its topic or guide changes, the PhD Accountant has to verify it again.</p>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setAsking(false)}>Go back</Button>
            <Button type="button" disabled={busy} onClick={save} className="bg-violet-700 text-white hover:bg-violet-800">
              {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <BadgeCheck className="mr-1.5 h-4 w-4" />}Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </form>
  );
}
