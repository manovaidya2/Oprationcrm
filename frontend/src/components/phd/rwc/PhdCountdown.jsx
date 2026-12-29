import { AlarmClock, AlertTriangle } from 'lucide-react';
import { phdDateTime, phdTimeLeft } from '@/lib/phd';
import { useNow } from '@/lib/useNow';

// The time left for a work, running on the screen; red with how late it is after that. big: with days, hours, minutes and seconds
export function PhdCountdown({ dueAt, big = false }) {
  const now = useNow(big ? 1000 : 15000);
  const t = phdTimeLeft(dueAt, now);
  const tone = t.late ? 'red' : t.days === 0 ? 'amber' : 'emerald';   // the last 24 hours are amber
  if (!big) {
    const look = { red: 'bg-red-100 text-red-800', amber: 'bg-amber-100 text-amber-900', emerald: 'bg-emerald-100 text-emerald-800' }[tone];
    return <span title={`Due: ${phdDateTime(dueAt)}`} className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${look}`}>{t.text}</span>;
  }
  const look = { red: 'border-red-300 bg-red-50 text-red-800', amber: 'border-amber-300 bg-amber-50 text-amber-900', emerald: 'border-emerald-300 bg-emerald-50 text-emerald-900' }[tone];
  const Icon = t.late ? AlertTriangle : AlarmClock;
  return (
    <div role="timer" className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border px-4 py-2.5 ${look}`}>
      <span className="flex items-center gap-2 text-sm font-semibold"><Icon className="h-5 w-5 shrink-0" />{t.late ? 'Overdue by' : 'Time left'}</span>
      <span className="flex gap-3">
        {[[t.days, 'days'], [t.hours, 'hours'], [t.minutes, 'min'], [t.seconds, 'sec']].map(([n, unit]) => (
          <span key={unit} className="min-w-9 text-center"><span className="block text-xl font-bold leading-6 tabular-nums">{String(n).padStart(2, '0')}</span><span className="block text-[11px] font-medium">{unit}</span></span>
        ))}
      </span>
      <span className="text-xs font-medium">Due: {phdDateTime(dueAt)}</span>
    </div>
  );
}
