import { useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { phdTfApi } from '@/lib/api';
import { PHD_TOPICS, phdDate } from '@/lib/phd';

const valuesOf = s => ({ ...Object.fromEntries(PHD_TOPICS.map(([key]) => [key, s.topics?.[key] || ''])), guide: s.guideName || '' });
const line = v => v.trim().replace(/\s+/g, ' ');   // as the server saves it

// The TF Panel fills the four topics and the guide's name here. Any of them can stay empty and be filled later. The PhD
// Coordinator and PhD Inventory see what is saved.
export function PhdTfTopics({ scholar, onSaved }) {
  const [base, setBase] = useState(scholar);          // the saved version these boxes started from
  const [values, setValues] = useState(() => valuesOf(scholar));
  const [busy, setBusy] = useState(false);
  const was = valuesOf(base);
  const dirty = Object.keys(was).some(k => line(values[k]) !== was[k]);
  // another login saved: the boxes follow, unless something is being typed here
  if (!dirty && (scholar.topicsSaved?.at || null) !== (base.topicsSaved?.at || null)) { setBase(scholar); setValues(valuesOf(scholar)); }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const { guide, ...topics } = values;
      const fresh = await phdTfApi.saveTopics(scholar._id, { topics, guideName: guide, savedAt: base.topicsSaved?.at || null });
      setBase(fresh); setValues(valuesOf(fresh)); onSaved(fresh);
      toast.success('Topics and guide saved');
    } catch (e) { toast.error(e.message || 'Could not save'); }
    finally { setBusy(false); }
  }

  if (scholar.cancelled) {   // nothing is to be filled any more
    return (
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-2">
        {[...PHD_TOPICS, ['guide', 'Guide name']].map(([key, label]) => (
          <div key={key}><dt className="text-xs text-slate-500">{label}</dt><dd className="break-words text-sm font-medium text-slate-900">{was[key] || 'Not filled'}</dd></div>
        ))}
      </dl>
    );
  }
  const set = key => e => setValues(v => ({ ...v, [key]: e.target.value }));
  const saved = scholar.topicsSaved;
  return (
    <form onSubmit={save} className="rounded-xl border border-violet-200 bg-violet-50/50 p-4">
      <h3 className="text-sm font-semibold text-slate-900">Topics and guide</h3>
      <p className="mt-0.5 text-xs text-slate-600">{saved ? `Last saved on ${phdDate(saved.at)}${saved.byName ? ` by ${saved.byName}` : ''}` : 'Fill what you have now. The rest can be filled later.'}</p>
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
        <button type="submit" disabled={busy || !dirty}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-violet-700 px-4 text-sm font-semibold text-white hover:bg-violet-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 disabled:opacity-50">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Save topics and guide
        </button>
        {dirty && !busy && <span className="text-xs font-medium text-amber-800">Not saved yet</span>}
      </div>
    </form>
  );
}
