import { TabsList, TabsTrigger } from '@/components/ui/tabs';

// The tabs of a work page (Counselor, Accountant): each one a button with its icon and how many wait there; the open
// one filled, so they read as tabs. Use inside a <Tabs>.
// tabs: [{ val, label, icon, count, dot (the count's colour class), badge (shown instead of count) }]
export function PanelTabsList({ tabs, label }) {
  return (
    <TabsList aria-label={label} className="flex h-auto w-full flex-wrap justify-start gap-2 bg-transparent p-0">
      {tabs.map(({ val, label: name, icon: Icon, count, dot, badge }) => (
        <TabsTrigger key={val} value={val}
          className="group h-9 gap-2 rounded-lg border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-600 shadow-sm transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 data-[state=active]:border-indigo-600 data-[state=active]:bg-indigo-600 data-[state=active]:text-white data-[state=active]:shadow-md">
          {Icon && <Icon className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-indigo-500 group-data-[state=active]:text-white"/>}
          {name}
          {count > 0 && (
            <span className={`min-w-[20px] rounded-full px-1.5 text-center text-[11px] font-bold leading-5 tabular-nums ${dot ? `${dot} text-white` : 'bg-slate-100 text-slate-600'} group-data-[state=active]:bg-white group-data-[state=active]:text-indigo-700`}>
              {badge !== undefined ? badge : count}
            </span>
          )}
        </TabsTrigger>
      ))}
    </TabsList>
  );
}
