import { CalendarClock } from 'lucide-react';

// The Viewer Counselor's expected settle date on a payment query: "Expected by 10 Dec · in 3 days", amber when it
// is today / tomorrow, red once it has passed and the query is still open.
const dayStart = d => new Date(`${new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })}T00:00:00+05:30`).getTime();
const fmt = d => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
// whole days from today (India) to the date: 0 today, 1 tomorrow, -2 two days ago
const daysFromToday = d => Math.round((dayStart(d) - dayStart(Date.now())) / 86400000);

export function EtaChip({ etaAt, etaNote, compact = false, className = '' }) {
  if (!etaAt) return null;
  const days = daysFromToday(etaAt);
  const when = days > 1 ? `in ${days} days` : days === 1 ? 'tomorrow' : days === 0 ? 'today' : `${-days} day${days === -1 ? '' : 's'} late`;
  const tone = days < 0 ? 'border-red-200 bg-red-50 text-red-700' : days <= 1 ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800';
  return (
    <span title={etaNote ? `Viewer Counselor: ${etaNote}` : 'Expected settle date from the Viewer Counselor'}
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${tone} ${className}`}>
      <CalendarClock className="h-3 w-3 shrink-0"/>
      {compact ? `${fmt(etaAt).slice(0, 6)} · ${when}` : `Expected by ${fmt(etaAt)} · ${when}`}
    </span>
  );
}
