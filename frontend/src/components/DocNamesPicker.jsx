import { useState } from 'react';
import { Check, Plus, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { requestOptions } from '@/lib/documentOptions';

// Choose one or several documents of a tab (Marksheet / Other) — the same lists as DocNameField — plus names typed by
// hand. selected: the chosen names; onChange(names). taken: name key -> why it cannot be chosen (e.g. "in inventory").
const nameKey = n => String(n || '').trim().toLowerCase().replace(/\s+/g, ' ');

export function DocNamesPicker({ section, selected, onChange, taken = new Map() }) {
  const isMarksheet = section === 'Marksheet';
  const noun = isMarksheet ? 'marksheet' : 'document';
  const options = requestOptions(section);
  const [find, setFind] = useState('');
  const [custom, setCustom] = useState('');
  const chosen = new Set(selected.map(nameKey));
  const customChosen = selected.filter(n => !options.some(o => nameKey(o) === nameKey(n)));
  const shown = options.filter(o => !find.trim() || o.toLowerCase().includes(find.trim().toLowerCase()));
  const free = options.filter(o => !taken.has(nameKey(o)));

  const toggle = name => onChange(chosen.has(nameKey(name)) ? selected.filter(n => nameKey(n) !== nameKey(name)) : [...selected, name]);
  function addCustom() {
    const name = custom.trim().replace(/\s+/g, ' ');
    if (!name || chosen.has(nameKey(name))) { setCustom(''); return; }
    onChange([...selected, name.slice(0, 120)]);
    setCustom('');
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs font-semibold text-slate-600">{isMarksheet ? 'Marksheets' : 'Documents'} * <span className="font-normal text-slate-400">— one or several</span></Label>
        {selected.length > 0
          ? <button type="button" className="text-xs font-semibold text-slate-500 hover:text-slate-800" onClick={() => onChange([])}>Clear ({selected.length})</button>
          : free.length > 1 && free.length <= 10 && <button type="button" className="text-xs font-semibold text-indigo-600 hover:underline" onClick={() => onChange(free)}>Select all</button>}
      </div>
      {options.length > 10 && (
        <label className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 text-slate-400">
          <Search className="h-3.5 w-3.5"/>
          <input value={find} onChange={e => setFind(e.target.value)} placeholder={`Find a ${noun}`} className="flex-1 bg-transparent text-sm text-slate-900 outline-none" aria-label={`Find a ${noun}`}/>
        </label>
      )}
      <ul className="max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200" aria-label={`${isMarksheet ? 'Marksheets' : 'Documents'} to choose`}>
        {shown.map(o => {
          const why = taken.get(nameKey(o));
          const on = chosen.has(nameKey(o));
          return (
            <li key={o}>
              <label className={`flex items-center gap-2.5 px-3 py-2 text-sm ${why ? 'cursor-not-allowed bg-slate-50 text-slate-400' : `cursor-pointer hover:bg-slate-50 ${on ? 'bg-indigo-50/60 text-slate-900' : 'text-slate-700'}`}`}>
                <input type="checkbox" checked={on} disabled={!!why} onChange={() => toggle(o)} className="h-4 w-4 accent-indigo-600"/>
                <span className="flex-1">{o}</span>
                {why && <span className="rounded bg-slate-200 px-1.5 text-[10px] font-semibold text-slate-600">{why}</span>}
                {on && <Check className="h-4 w-4 text-indigo-600"/>}
              </label>
            </li>
          );
        })}
        {shown.length === 0 && <li className="px-3 py-3 text-center text-xs text-slate-400">No {noun} matches “{find}”</li>}
      </ul>
      <div className="flex gap-2">
        <Input value={custom} maxLength={120} onChange={e => setCustom(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }}
          placeholder={isMarksheet ? 'Not in the list? e.g. Semester 3 Marksheet' : 'Not in the list? e.g. Name Correction Letter'} className="h-9 border-slate-200"/>
        <Button type="button" variant="outline" size="sm" className="h-9" disabled={!custom.trim()} onClick={addCustom}><Plus className="mr-1 h-3.5 w-3.5"/>Add</Button>
      </div>
      {customChosen.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {customChosen.map(n => (
            <span key={n} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
              {n}<button type="button" aria-label={`Remove ${n}`} onClick={() => toggle(n)} className="text-indigo-400 hover:text-indigo-700"><X className="h-3 w-3"/></button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
