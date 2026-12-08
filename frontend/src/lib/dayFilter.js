// The day filter of the record pages: 'today' | 'all' | 'YYYY-MM-DD' (the day as in India)
export const todayInIndia = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

export function dayLabel(value) {
  if (value === 'all') return 'all days';
  if (value === 'today' || value === todayInIndia()) return 'today';
  const d = new Date(`${value}T00:00:00+05:30`);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}
