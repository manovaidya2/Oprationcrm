import { X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

// From / To payment dates of the Bank Reconciliation pages ('' = no limit)
export function BankDateRange({ from, to, onChange }) {
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="text-xs font-medium text-slate-600">From
        <Input type="date" value={from} max={to || undefined} onChange={e => onChange(e.target.value, to)} className="mt-1 h-9 w-40 bg-white"/>
      </label>
      <label className="text-xs font-medium text-slate-600">To
        <Input type="date" value={to} min={from || undefined} onChange={e => onChange(from, e.target.value)} className="mt-1 h-9 w-40 bg-white"/>
      </label>
      {(from || to) && <Button variant="outline" size="sm" className="h-9" onClick={() => onChange('', '')}><X className="mr-1 h-3.5 w-3.5"/>All dates</Button>}
    </div>
  );
}
