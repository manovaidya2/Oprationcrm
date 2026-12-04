import { TabsList, TabsTrigger } from '@/components/ui/tabs';

// The tabs of a work page (Counselor, Accountant): an even grid of tiles, each with its icon, name and how many wait
// there; the open one filled — so they read as separate tabs, in neat rows. Use inside a <Tabs>.
// tabs: [{ val, label, icon, count, dot (the count's colour class), badge (shown instead of count) }]
export function PanelTabsList({ tabs, label }) {
  return (
    <TabsList aria-label={label} className="grid h-auto w-full grid-cols-2 gap-2.5 bg-transparent p-0 sm:grid-cols-3 lg:grid-cols-5">
      {tabs.map(({ val, label: name, icon: Icon, count, dot, badge }) => (
        <TabsTrigger key={val} value={val} title={name}
          className="group h-auto min-h-[52px] w-full justify-start gap-2.5 whitespace-normal rounded-xl border border-slate-200 bg-white px-3 py-2 text-left text-[13px] font-semibold leading-tight text-slate-700 shadow-sm transition-colors hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-700 data-[state=active]:border-indigo-600 data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-md">
          {Icon && (
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 group-hover:bg-indigo-100 group-hover:text-indigo-600 group-data-[state=active]:bg-white/20 group-data-[state=active]:text-white">
              <Icon className="h-4 w-4"/>
            </span>
          )}
          <span className="line-clamp-2 min-w-0 flex-1">{name}</span>
          {count > 0 && (
            <span className={`shrink-0 min-w-[22px] rounded-full px-1.5 text-center text-[11px] font-bold leading-[22px] tabular-nums ${dot ? `${dot} text-white` : 'bg-slate-100 text-slate-600'} group-data-[state=active]:bg-white group-data-[state=active]:text-indigo-700`}>
              {badge !== undefined ? badge : count}
            </span>
          )}
        </TabsTrigger>
      ))}
    </TabsList>
  );
}
