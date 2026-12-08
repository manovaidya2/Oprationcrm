import { CalendarDays } from 'lucide-react';
import { todayInIndia } from '@/lib/dayFilter';

// Today / All / a chosen day — value is 'today' | 'all' | 'YYYY-MM-DD' (the day as in India)
export function DayFilter({ value, onChange }) {
  const chosen = value !== 'today' && value !== 'all';
  const btn = active => `h-9 rounded-lg px-3.5 text-sm font-semibold transition-colors ${active
    ? 'bg-indigo-600 text-white shadow-sm'
    : 'border border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50'}`;
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Which day">
      <button type="button" className={btn(value === 'today')} aria-pressed={value === 'today'} onClick={() => onChange('today')}>Today</button>
      <button type="button" className={btn(value === 'all')} aria-pressed={value === 'all'} onClick={() => onChange('all')}>All</button>
      <label className={`flex h-9 items-center gap-2 rounded-lg px-3 text-sm ${chosen ? 'bg-indigo-600 text-white shadow-sm' : 'border border-slate-200 bg-white text-slate-700'}`}>
        <CalendarDays className="h-4 w-4 shrink-0"/>
        <span className="sr-only">Pick a day</span>
        <input type="date" max={todayInIndia()} value={chosen ? value : ''}
          onChange={e => onChange(e.target.value || 'today')}
          className={`bg-transparent text-sm outline-none ${chosen ? '[color-scheme:dark]' : ''}`}/>
      </label>
    </div>
  );
}
