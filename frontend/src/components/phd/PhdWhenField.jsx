import { Clock } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { phdTimeInput } from '@/lib/phd';

// A date and time of something that already happened: typed, or filled with "Now". value: as the box has it (phdTimeInput);
// from: it cannot be before this time
export function PhdWhenField({ id, label, value, onChange, from }) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium text-slate-900">{label}</label>
      <div className="mt-1 flex gap-2">
        <Input id={id} type="datetime-local" required min={from ? phdTimeInput(from) : undefined} max={phdTimeInput()} value={value} onChange={e => onChange(e.target.value)} className="h-10 min-w-0 flex-1 border-slate-200 bg-white" />
        <button type="button" onClick={() => onChange(phdTimeInput())}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-violet-300 bg-white px-3 text-sm font-semibold text-violet-800 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600"><Clock className="h-4 w-4" />Now</button>
      </div>
    </div>
  );
}
