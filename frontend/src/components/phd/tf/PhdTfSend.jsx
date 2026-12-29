import { useState } from 'react';
import { toast } from 'sonner';
import { PHD_TF_SEND } from '@/lib/phdTfSend';
import { PhdNoteDialog } from './PhdNoteDialog';
import { PhdRequestFilled } from './PhdRequestParts';

// The window of one of them, with its list to tick (or only to read, when they go together). what: its key; onDone(request)
export function PhdTfSend({ what, open, scholar, onClose, onDone }) {
  const { title, about, action, noteLabel, all, can, hint, run, done } = PHD_TF_SEND[what];
  const list = scholar.work.list.filter(can);
  const [off, setOff] = useState([]);   // all are ticked at first: these are taken off
  const items = list.map(w => w.item).filter(i => !off.includes(i));
  const toggle = item => setOff(prev => (prev.includes(item) ? prev.filter(i => i !== item) : [...prev, item]));
  return (
    <PhdNoteDialog open={open} onClose={onClose} title={title} about={`${scholar.name}. ${about}`} noteLabel={noteLabel} ready={items.length > 0}
      action={!all && items.length > 1 ? `${action} (${items.length})` : action}
      onDone={async note => { onDone(await run(scholar._id, items, note)); setOff([]); toast.success(done); }}>
      <fieldset>
        <legend className="sr-only">Demands</legend>
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {list.map(w => (
            <li key={w.item}>
              {all ? <span className="flex min-h-10 items-center px-4 py-2 text-sm font-semibold text-slate-900">{w.name}</span> : (
                <label className="flex min-h-11 cursor-pointer items-center gap-3 px-4 py-2 hover:bg-slate-50">
                  <input type="checkbox" checked={items.includes(w.item)} onChange={() => toggle(w.item)} className="h-5 w-5 shrink-0 accent-violet-700" />
                  <span className="min-w-0 flex-1 break-words text-sm font-semibold text-slate-900">{w.name}</span>
                  {hint && <span className="max-w-40 truncate text-xs text-slate-600">{hint(w)}</span>}
                </label>
              )}
            </li>
          ))}
        </ul>
      </fieldset>
      {what === 'rwc' && <details className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5"><summary className="cursor-pointer text-sm font-medium text-slate-800">Topics, guide and meeting that go with it</summary><div className="mt-3"><PhdRequestFilled scholar={scholar} /></div></details>}
    </PhdNoteDialog>
  );
}
