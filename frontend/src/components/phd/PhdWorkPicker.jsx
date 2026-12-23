import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PHD_WORK_ITEMS, digitsOnly } from '@/lib/phd';

// PhD Work: a tick list of what the scholar needs, "Other" with a name, and ONE fee for the whole of it.
// `optional`: shows the switch "Add PhD Work" first (the admission form); without it the list is open (applying later).
export function PhdWorkPicker({ value, onChange, optional = true }) {
  const work = value || {};
  const items = work.items || [];
  const set = patch => onChange({ ...work, ...patch });
  const toggle = key => set({ items: items.includes(key) ? items.filter(k => k !== key) : [...items, key] });
  const allTicked = PHD_WORK_ITEMS.filter(i => i.key !== 'other').every(i => items.includes(i.key));
  const tickAll = () => set({ items: allTicked ? items.filter(k => k === 'other') : [...PHD_WORK_ITEMS.filter(i => i.key !== 'other').map(i => i.key), ...items.filter(k => k === 'other')] });
  const open = !optional || !!work.selected;

  return (
    <div className="space-y-4">
      {optional && (
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
          <input type="checkbox" checked={!!work.selected} onChange={e => set({ selected: e.target.checked })}
            className="mt-0.5 h-4 w-4 shrink-0 accent-teal-700" />
          <span>
            <span className="block text-sm font-semibold text-slate-800">Add PhD Work</span>
            <span className="block text-xs text-slate-500">Work our PhD team does for the scholar. It has one fee for all of it, separate from the admission fee.</span>
          </span>
        </label>
      )}

      {open && (
        <>
          <fieldset>
            <div className="mb-2 flex items-center justify-between gap-3">
              <legend className="text-xs font-semibold uppercase tracking-wide text-slate-600">What is needed in the PhD Work *</legend>
              <button type="button" onClick={tickAll} className="text-xs font-medium text-teal-700 hover:text-teal-900 hover:underline">
                {allTicked ? 'Clear all' : 'Tick all'}
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {PHD_WORK_ITEMS.map(item => {
                const on = items.includes(item.key);
                return (
                  <label key={item.key}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors ${on ? 'border-teal-300 bg-teal-50 text-teal-900' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'} ${item.key === 'research_papers' ? 'sm:col-span-2' : ''}`}>
                    <input type="checkbox" checked={on} onChange={() => toggle(item.key)} className="mt-0.5 h-4 w-4 shrink-0 accent-teal-700" />
                    <span className="min-w-0">{item.label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {items.includes('other') && (
            <div>
              <Label htmlFor="phd-work-other" className="text-xs font-semibold text-slate-600">Name of the other work *</Label>
              <Input id="phd-work-other" value={work.otherName || ''} onChange={e => set({ otherName: e.target.value })} maxLength={120}
                placeholder="Write what is needed" className="mt-1 h-10 border-slate-200" />
            </div>
          )}

          <div className="sm:max-w-xs">
            <Label htmlFor="phd-work-fee" className="text-xs font-semibold text-slate-600">PhD Work fee (₹) *</Label>
            <Input id="phd-work-fee" type="text" inputMode="numeric" autoComplete="off" value={work.fee ?? ''} onChange={e => set({ fee: digitsOnly(e.target.value) })}
              className="mt-1 h-11 border-slate-200 text-base font-semibold" />
            <p className="mt-1 text-xs text-slate-400">One fee for the whole PhD Work, not for each work.</p>
          </div>
        </>
      )}
    </div>
  );
}
