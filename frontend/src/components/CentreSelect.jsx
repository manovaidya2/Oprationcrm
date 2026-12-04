import { useState } from 'react';
import { Building2, Check, ChevronsUpDown } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';

// A centre filter for long lists: one dropdown with a search box (name or city), each centre with its count.
// centres: [{ _id, name, city, count }]; value: the chosen centre's id ('' = all); total: the count for all centres.
export function CentreSelect({ centres = [], value = '', onChange, total = 0, allLabel = 'All centres', className = '' }) {
  const [open, setOpen] = useState(false);
  const chosen = centres.find(c => String(c._id) === String(value)) || null;
  const pick = id => { onChange(id); setOpen(false); };
  const placeOf = c => `${c.name}${c.city ? `, ${c.city}` : ''}`;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" role="combobox" aria-expanded={open} aria-label="Centre"
          className={`flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-white px-3 text-left text-sm shadow-sm hover:bg-slate-50 ${className}`}>
          <span className="flex min-w-0 items-center gap-2">
            <Building2 className="h-4 w-4 shrink-0 text-muted-foreground"/>
            <span className={`truncate ${chosen ? 'font-medium text-slate-900' : 'text-slate-600'}`}>{chosen ? placeOf(chosen) : allLabel}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            <span className="rounded-full bg-slate-100 px-2 text-xs font-semibold tabular-nums leading-5 text-slate-600">{chosen ? chosen.count : total}</span>
            <ChevronsUpDown className="h-4 w-4 text-muted-foreground"/>
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="p-0" style={{ width: 'max(var(--radix-popover-trigger-width), 320px)' }}>
        <Command>
          <CommandInput placeholder="Search centre or city…"/>
          <CommandList className="max-h-[320px]">
            <CommandEmpty>No centre found</CommandEmpty>
            <CommandGroup>
              <CommandItem value={`all centres ${allLabel}`} onSelect={() => pick('')} className="gap-2">
                <Check className={`h-4 w-4 ${!chosen ? 'opacity-100' : 'opacity-0'}`}/>
                <span className="flex-1 font-medium">{allLabel}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{total}</span>
              </CommandItem>
              {centres.map(c => (
                <CommandItem key={c._id} value={`${placeOf(c)} ${c._id}`} onSelect={() => pick(String(c._id))} className="gap-2">
                  <Check className={`h-4 w-4 shrink-0 ${chosen && String(chosen._id) === String(c._id) ? 'opacity-100' : 'opacity-0'}`}/>
                  <span className="min-w-0 flex-1 truncate">{placeOf(c)}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">{c.count}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
