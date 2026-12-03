import { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer, BarChart, Bar, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts';
import {
  BellRing, CheckCircle2, ClipboardCheck, Clock, Flame, Gauge, ListChecks, Loader2, RefreshCw, Search, Send,
  Timer, TriangleAlert, Truck, Users, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { PagerBar } from '@/components/PagerBar';
import { toast } from 'sonner';
import { monitoringApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { useTheme } from '@/lib/theme';

// Inventory Monitoring / Dispatch Monitoring (one page per team): a senior's view of the team — what is pending with it
// (by stage, how long each has waited, the late ones first), what it did (per day, per person), how long the steps take,
// and a reminder to the team or one person (it reaches their bell). View only: the work stays on the team's own pages.

const TEAM_UI = {
  Inventory: { icon: ClipboardCheck, title: 'Inventory team', tone: 'text-violet-700', chip: 'border-violet-200 bg-violet-50 text-violet-700',
    sub: 'Documents from the university: request, receive, correction check and scan — and the old students\' marksheets.' },
  Dispatch:  { icon: Truck,          title: 'Dispatch team',  tone: 'text-teal-700',   chip: 'border-teal-200 bg-teal-50 text-teal-700',
    sub: 'Payment-verified documents: courier them to the centres and get the receipt confirmed.' },
};
const PERIODS = [7, 30, 90];
const PAGE = 25;

// chart colours: the validated categorical order (light / dark steps), a neutral for "Other", the status steps for age
const SERIES = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17'],
  dark:  ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23'],
};
const CHROME = {
  light: { other: '#b0b0b0', grid: '#e7e7e7', axis: '#c2c2c2', ink2: '#666666', surface: '#ffffff' },
  dark:  { other: '#5c6270', grid: '#2a3040', axis: '#474c5a', ink2: '#9c9c9c', surface: '#111826' },
};
const AGE_COLOR = { d0: '#0aac23', d3: '#fbb315', d8: '#f18a59', d16: '#dc3c3d' };

const fmtDay = k => new Date(`${k}T00:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const fmtDate = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—');
const fmtTime = d => (d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '—');
const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
// a duration in days, in words (under a day: hours)
const fmtDays = d => (d === null || d === undefined ? '—' : d < 1 ? `${Math.max(1, Math.round(d * 24))} h` : `${d} ${d === 1 ? 'day' : 'days'}`);
// how long ago, from the server's time of the overview (no clock read while rendering)
function ago(at, now) {
  if (!at) return 'No activity yet';
  const mins = Math.max(0, Math.round((new Date(now) - new Date(at)) / 60000));
  if (mins < 60) return mins <= 1 ? 'Just now' : `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${pl(Math.round(hours / 24), 'day')} ago`;
}

function useChartColors() {
  const mode = useTheme() === 'dark' ? 'dark' : 'light';
  return { series: SERIES[mode], ...CHROME[mode] };
}
// each kind of work keeps its colour (the order is fixed per team; "Other" is neutral)
function kindColors(kinds, c) {
  let i = 0;
  return Object.fromEntries(kinds.map(k => [k, k === 'other' ? c.other : c.series[i++ % c.series.length]]));
}

// ── small pieces ──
function Segmented({ value, options, onChange, label }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
      {options.map(o => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)} aria-pressed={value === o.value}
          className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${value === o.value ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Card({ title, icon: Icon, sub, right, children, className = '' }) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white shadow-sm ${className}`}>
      {(title || right) && (
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">{Icon && <Icon className="h-4 w-4 text-slate-500"/>}{title}</h2>
            {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
          </div>
          {right}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

function Stat({ label, value, tone = 'text-slate-900', note, icon: Icon }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-slate-500">{Icon && <Icon className="h-3 w-3"/>}{label}</div>
      <div className={`mt-0.5 text-2xl font-semibold ${tone}`}>{value}</div>
      {note && <div className="text-[11px] text-slate-500">{note}</div>}
    </div>
  );
}

// how long the documents in a stage have waited: one bar in four parts (0-2 / 3-7 / 8-15 / over 15 days)
function AgeBar({ ages, buckets, total }) {
  if (!total) return <span className="text-xs text-slate-400">—</span>;
  return (
    <div className="flex h-2.5 w-full min-w-[110px] gap-[2px] overflow-hidden rounded-full" role="img"
      aria-label={buckets.map(b => `${b.label}: ${ages[b.key] || 0}`).join(', ')}>
      {buckets.filter(b => ages[b.key] > 0).map(b => (
        <div key={b.key} title={`${b.label}: ${ages[b.key]}`} style={{ width: `${(ages[b.key] / total) * 100}%`, background: AGE_COLOR[b.key] }} className="h-full"/>
      ))}
    </div>
  );
}

function AgeLegend({ buckets }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
      <span>Waiting:</span>
      {buckets.map(b => (
        <span key={b.key} className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm" style={{ background: AGE_COLOR[b.key] }}/>{b.label}</span>
      ))}
    </div>
  );
}

// ── charts ──
// a stacked segment: a 2px gap above it, the top one of the column rounded
function Segment({ x, y, width, height, fill, top }) {
  if (!height || height <= 0 || !width) return null;
  const gap = height > 3 ? 2 : 0;
  const t = y + gap;
  const h = height - gap;
  if (!top) return <rect x={x} y={t} width={width} height={h} fill={fill}/>;
  const r = Math.min(4, width / 2, h);
  return <path fill={fill} d={`M${x},${t + h} L${x},${t + r} Q${x},${t} ${x + r},${t} L${x + width - r},${t} Q${x + width},${t} ${x + width},${t + r} L${x + width},${t + h} Z`}/>;
}

function WorkTip({ active, payload, kinds, names, colors }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  const total = kinds.reduce((s, k) => s + (row[k] || 0), 0);
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <div className="mb-1 font-semibold text-slate-800">{row.label}</div>
      {[...kinds].reverse().filter(k => row[k] > 0).map(k => (
        <div key={k} className="flex items-center justify-between gap-6">
          <span className="flex items-center gap-1.5 text-slate-600"><span className="h-2 w-2 rounded-sm" style={{ background: colors[k] }}/>{names[k]}</span>
          <b className="tabular-nums text-slate-900">{row[k]}</b>
        </div>
      ))}
      <div className="mt-1 flex justify-between gap-6 border-t border-slate-100 pt-1"><span className="text-slate-500">Total</span><b className="tabular-nums text-slate-900">{total}</b></div>
    </div>
  );
}

function WorkChart({ team, o, c }) {
  const kinds = o.teamKinds[team];
  const colors = kindColors(kinds, c);
  const data = o.daily.map(d => ({ label: fmtDay(d.day), ...d[team] }));
  const totals = o.totals[team].kinds;
  const isTop = (row, k) => !kinds.slice(kinds.indexOf(k) + 1).some(n => row[n] > 0);
  return (
    <div>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, left: -18, bottom: 0 }} barCategoryGap="22%">
            <CartesianGrid vertical={false} stroke={c.grid}/>
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: c.ink2 }} tickLine={false} axisLine={{ stroke: c.axis }} minTickGap={18}/>
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: c.ink2 }} tickLine={false} axisLine={false} width={44}/>
            <Tooltip cursor={{ fill: c.grid, opacity: 0.6 }} content={<WorkTip kinds={kinds} names={o.kinds} colors={colors}/>}/>
            {kinds.map(k => (
              <Bar key={k} dataKey={k} stackId="work" fill={colors[k]} maxBarSize={24} isAnimationActive={false}
                shape={props => <Segment {...props} top={isTop(props.payload, k)}/>}/>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      {/* the legend, with each kind's total in the period (the numbers behind the colours) */}
      <ul className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
        {kinds.map(k => (
          <li key={k} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-slate-600"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: colors[k] }}/>{o.kinds[k]}</span>
            <b className="tabular-nums text-slate-900">{totals[k]}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TrendTip({ active, payload, team }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <div className="font-semibold text-slate-800">{row.label}</div>
      <div className="text-slate-600"><b className="tabular-nums text-slate-900">{row[team]}</b> pending with the {team} team at the end of the day</div>
    </div>
  );
}

function TrendChart({ team, o, c }) {
  const data = o.trend.map(d => ({ label: fmtDay(d.day), [team]: d[team] }));
  const color = c.series[0];
  const first = data[0]?.[team] || 0;
  const last = data[data.length - 1]?.[team] || 0;
  const diff = last - first;
  return (
    <div>
      <div className="mb-1 text-xs text-slate-500">
        Now <b className="text-slate-900">{last}</b>
        {' · '}{diff === 0 ? 'same as' : <b className={diff > 0 ? 'text-red-700' : 'text-emerald-700'}>{diff > 0 ? `${diff} more than` : `${-diff} fewer than`}</b>} {o.days} days ago
      </div>
      <div className="h-44">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={c.grid}/>
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: c.ink2 }} tickLine={false} axisLine={{ stroke: c.axis }} minTickGap={18}/>
            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: c.ink2 }} tickLine={false} axisLine={false} width={44}/>
            <Tooltip cursor={{ stroke: c.axis, strokeWidth: 1 }} content={<TrendTip team={team}/>}/>
            <Area type="linear" dataKey={team} stroke={color} strokeWidth={2} fill={color} fillOpacity={0.1} isAnimationActive={false}
              dot={false} activeDot={{ r: 5, fill: color, stroke: c.surface, strokeWidth: 2 }}/>
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ── the remind dialog ──
function RemindDialog({ open, onClose, team, message, people }) {
  const [to, setTo] = useState('');
  const [text, setText] = useState(message);
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    try {
      const r = await monitoringApi.remind({ team, message: text, ...(to ? { userId: to } : {}) });
      toast.success(`Reminder sent to ${r.to}${r.sent > 1 ? ` (${r.sent} people)` : ''}`);
      onClose(true);
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  }
  return (
    <Dialog open={open} onOpenChange={v => { if (!v && !busy) onClose(false); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><BellRing className="h-4 w-4"/>Remind the {team} team</DialogTitle>
          <DialogDescription>It reaches their notification bell at once.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block text-xs font-medium text-slate-600">
            To
            <select value={to} onChange={e => setTo(e.target.value)}
              className="mt-1 block h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm text-slate-900">
              <option value="">Whole {team} team ({people.length === 1 ? '1 person' : `${people.length} people`})</option>
              {people.map(p => <option key={p._id} value={p._id}>{p.name}</option>)}
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-600">
            Message
            <Textarea className="mt-1 min-h-[110px] text-sm" maxLength={500} value={text} onChange={e => setText(e.target.value)}/>
            <span className="mt-0.5 block text-right text-[11px] text-slate-400">{text.length}/500</span>
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => onClose(false)}>Cancel</Button>
          <Button disabled={busy || !text.trim()} onClick={send}>
            {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin"/> : <Send className="mr-1.5 h-4 w-4"/>}Send reminder
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// the reminder written for a stage (can be changed before sending)
function stageMessage(s) {
  const parts = [`${pl(s.count, 'document')} in "${s.label}"`];
  if (s.urgent) parts.push(`${s.urgent} urgent`);
  if (s.lateCount) parts.push(`${s.lateCount} waiting over ${pl(s.late, 'day')}`);
  if (s.oldestDays) parts.push(`the oldest for ${pl(s.oldestDays, 'day')}`);
  return `${parts.join(', ')}. ${s.followUp ? 'Please follow these up today.' : 'Please clear them today, urgent ones first.'}`;
}

// ── sections ──
function TeamSummary({ team, o }) {
  const stages = o.stages.filter(s => s.team === team);
  const work = stages.filter(s => !s.followUp);
  const follow = stages.filter(s => s.followUp);
  const pending = work.reduce((n, s) => n + s.count, 0);
  const late = work.reduce((n, s) => n + s.lateCount, 0);
  const urgent = stages.reduce((n, s) => n + s.urgent, 0);
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Gauge className="h-4 w-4 text-slate-500"/>At a glance</h2>
      <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Pending now" value={pending} note={urgent ? `${urgent} urgent` : 'none urgent'}/>
        <Stat label="Late" icon={late ? TriangleAlert : undefined} value={late} tone={late ? 'text-red-700' : 'text-emerald-700'} note={late ? 'past the days allowed' : 'nothing late'}/>
        <Stat label="Done today" value={o.totals[team].today}/>
        <Stat label={`Done in ${o.days} days`} value={o.totals[team].total}/>
      </div>
      {follow.map(s => (
        <div key={s.key} className="mt-3 flex items-center gap-1.5 border-t border-slate-100 pt-2 text-xs text-slate-600">
          <Clock className="h-3.5 w-3.5 text-slate-400"/>
          <span><b className="text-slate-900">{s.count}</b> {s.label.toLowerCase()}{s.lateCount ? <> — <b className="text-red-700">{s.lateCount} over {s.late} days</b>, follow up</> : ''}</span>
        </div>
      ))}
    </section>
  );
}

function StageTable({ team, o, onRemind, onOpen }) {
  const stages = o.stages.filter(s => s.team === team);
  const om = o.oldMarksheets;
  const allOld = om ? om.students + om.done : 0;
  return (
    <Card title="What is pending, by stage" icon={TEAM_UI[team].icon} right={<AgeLegend buckets={o.ages}/>}>
      <div className="relative -mx-4 overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 pb-2">Stage</th>
              <th className="px-2 pb-2 text-right">Pending</th>
              <th className="px-2 pb-2 text-right">Urgent</th>
              <th className="px-2 pb-2 text-right">Late</th>
              <th className="px-2 pb-2 text-right">Oldest</th>
              <th className="w-[28%] px-3 pb-2">How long waiting</th>
              <th className="px-4 pb-2 text-right"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {stages.map(s => (
              <tr key={s.key} className="border-t border-slate-100">
                <td className="px-4 py-2.5">
                  <button type="button" onClick={() => onOpen(s.key)} disabled={!s.count}
                    className="text-left font-medium text-slate-900 hover:text-indigo-700 hover:underline disabled:no-underline disabled:hover:text-slate-900">
                    {s.label}
                  </button>
                  <div className="text-[11px] text-slate-500">{s.followUp ? `Follow up after ${s.late} days` : `Late after ${pl(s.late, 'day')}`}</div>
                </td>
                <td className="px-2 py-2.5 text-right text-base font-semibold tabular-nums text-slate-900">{s.count}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{s.urgent ? <span className="font-semibold text-red-700">{s.urgent}</span> : <span className="text-slate-400">0</span>}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{s.lateCount ? <span className="inline-flex items-center gap-1 font-semibold text-red-700"><TriangleAlert className="h-3.5 w-3.5"/>{s.lateCount}</span> : <span className="text-slate-400">0</span>}</td>
                <td className="px-2 py-2.5 text-right tabular-nums text-slate-700">{!s.count ? '—' : s.oldestDays ? pl(s.oldestDays, 'day') : 'Today'}</td>
                <td className="px-3 py-2.5"><AgeBar ages={s.ages} buckets={o.ages} total={s.count}/></td>
                <td className="px-4 py-2.5 text-right">
                  <Button size="sm" variant="outline" className="h-8 text-xs" disabled={!s.count} onClick={() => onRemind(stageMessage(s))}>
                    <BellRing className="mr-1.5 h-3.5 w-3.5"/>Remind
                  </Button>
                </td>
              </tr>
            ))}
            {team === 'Inventory' && om && (
              <tr className="border-t border-slate-100">
                <td className="px-4 py-2.5">
                  <div className="font-medium text-slate-900">Old students' marksheets</div>
                  <div className="text-[11px] text-slate-500">Inventory Pending List — not in the New Inventory yet</div>
                </td>
                <td className="px-2 py-2.5 text-right text-base font-semibold tabular-nums text-slate-900" title="Marksheets pending">{om.marksheetsPending}</td>
                <td colSpan={3} className="px-2 py-2.5 text-right text-xs text-slate-500">{pl(om.students, 'student')} pending · {om.done} done</td>
                <td className="px-3 py-2.5">
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${om.done} of ${allOld} students done`}>
                    <div className="h-full rounded-full" style={{ width: `${allOld ? (om.done / allOld) * 100 : 0}%`, background: AGE_COLOR.d0 }}/>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">{allOld ? Math.round((om.done / allOld) * 100) : 0}% of old students done</div>
                </td>
                <td className="px-4 py-2.5 text-right">
                  <Button size="sm" variant="outline" className="h-8 text-xs" disabled={!om.students}
                    onClick={() => onRemind(`${pl(om.marksheetsPending, 'marksheet')} of ${pl(om.students, 'old student')} are not in the New Inventory yet (Inventory Pending List). Please add them or mark the ones not needed.`)}>
                    <BellRing className="mr-1.5 h-3.5 w-3.5"/>Remind
                  </Button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function PendingList({ o, team, stage, setStage }) {
  const [search, setSearch] = useState('');
  const [lateOnly, setLateOnly] = useState(false);
  const [page, setPage] = useState(1);
  const stageName = Object.fromEntries(o.stages.map(s => [s.key, s.label]));
  const inTeam = o.items.filter(i => i.team === team);
  const q = search.trim().toLowerCase();
  const list = inTeam.filter(i => (!stage || i.stage === stage) && (!lateOnly || i.late)
    && (!q || [i.name, i.student?.name, i.student?.enrollmentNumber, i.centre].some(v => String(v || '').toLowerCase().includes(q))));
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const at = Math.min(page, pages);
  const rows = list.slice((at - 1) * PAGE, at * PAGE);
  const stageChips = o.stages.filter(s => s.team === team);
  const chip = active => `rounded-full border px-2.5 py-1 text-xs font-medium ${active ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`;
  return (
    <Card title="Every pending document" icon={ListChecks} sub="Urgent first, then the late ones, then the longest waiting.">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
          <Input className="h-9 pl-9 pr-9" placeholder="Search document, student, centre…" value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}/>
          {search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="h-4 w-4"/></button>}
        </div>
        <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
          <input type="checkbox" checked={lateOnly} onChange={e => { setLateOnly(e.target.checked); setPage(1); }} className="h-3.5 w-3.5 accent-red-600"/>Late only
        </label>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <button type="button" className={chip(!stage)} onClick={() => { setStage(''); setPage(1); }}>All ({inTeam.length})</button>
        {stageChips.map(s => (
          <button key={s.key} type="button" className={chip(stage === s.key)} onClick={() => { setStage(stage === s.key ? '' : s.key); setPage(1); }}>
            {s.label} ({s.count})
          </button>
        ))}
      </div>
      {!rows.length ? (
        <div className="mt-3 rounded-lg border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500">
          <CheckCircle2 className="mx-auto mb-2 h-7 w-7 text-emerald-500"/>{inTeam.length ? 'Nothing matches' : 'Nothing pending'}
        </div>
      ) : (
        <div className="relative -mx-4 mt-3 overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2">Document</th>
                <th className="px-3 py-2">Student</th>
                <th className="px-3 py-2">Centre</th>
                <th className="px-3 py-2">Stage</th>
                <th className="px-4 py-2 text-right">Waiting</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(i => (
                <tr key={`${i.kind}:${i.id}`} className="border-t border-slate-100 align-top">
                  <td className="px-4 py-2">
                    <div className="font-medium text-slate-900">{i.name}</div>
                    <div className="mt-0.5 flex flex-wrap gap-1 text-[10px] font-semibold">
                      {i.urgent && <span className="inline-flex items-center gap-0.5 rounded bg-red-50 px-1.5 py-0.5 text-red-700"><Flame className="h-2.5 w-2.5"/>Urgent</span>}
                      {i.correction && <span className="rounded bg-orange-50 px-1.5 py-0.5 text-orange-700">Correction</span>}
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">{i.section}</span>
                      {i.copy && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">{i.copy}</span>}
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-500">{i.desk}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <div className="text-slate-800">{i.student?.name || '—'}</div>
                    <div className="font-mono text-xs text-emerald-700">{i.student?.enrollmentNumber}</div>
                  </td>
                  <td className="px-3 py-2 text-slate-700">{i.centre || '—'}</td>
                  <td className="px-3 py-2 text-xs text-slate-700">{stageName[i.stage]}</td>
                  <td className="px-4 py-2 text-right">
                    <div className={`inline-flex items-center gap-1 font-semibold tabular-nums ${i.late ? 'text-red-700' : 'text-slate-800'}`}>
                      {i.late && <TriangleAlert className="h-3.5 w-3.5"/>}{i.days ? pl(i.days, 'day') : 'Today'}
                    </div>
                    <div className="text-[11px] text-slate-500">since {fmtDate(i.since)}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && <div className="mt-3"><PagerBar page={at} pages={pages} total={list.length} onPage={setPage}/></div>}
    </Card>
  );
}

function PeopleTable({ team, o, c }) {
  const people = o.people.filter(p => p.team === team);
  const kinds = o.teamKinds[team].filter(k => k !== 'other');
  const max = Math.max(1, ...people.map(p => p.total));
  return (
    <Card title="Work by person" icon={Users} sub={`Last ${o.days} days, from what each person did on the CRM`}>
      {!people.length ? <div className="text-sm text-slate-500">No login in this team.</div> : (
        <div className="relative -mx-4 overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 pb-2">Person</th>
                <th className="px-2 pb-2 text-right">Today</th>
                <th className="w-[22%] px-3 pb-2">{o.days} days</th>
                {kinds.map(k => <th key={k} className="px-2 pb-2 text-right" title={o.kinds[k]}>{o.kinds[k]}</th>)}
                <th className="px-2 pb-2 text-right" title="Average on the days the person worked">Per day</th>
                <th className="px-4 pb-2 text-right">Last active</th>
              </tr>
            </thead>
            <tbody>
              {people.map(p => (
                <tr key={p._id} className="border-t border-slate-100">
                  <td className="px-4 py-2">
                    <div className="font-medium text-slate-900">{p.name}{!p.isActive && <span className="ml-1 text-[11px] font-normal text-slate-400">(inactive)</span>}</div>
                    <div className="text-[11px] text-slate-500">{pl(p.activeDays, 'day')} worked</div>
                  </td>
                  <td className="px-2 py-2 text-right font-semibold tabular-nums text-slate-900">{p.today}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full" style={{ width: `${(p.total / max) * 100}%`, background: c.series[0] }}/>
                      </div>
                      <b className="w-10 text-right tabular-nums text-slate-900">{p.total}</b>
                    </div>
                  </td>
                  {kinds.map(k => <td key={k} className="px-2 py-2 text-right tabular-nums text-slate-700">{p.kinds[k] || <span className="text-slate-300">0</span>}</td>)}
                  <td className="px-2 py-2 text-right tabular-nums text-slate-700">{p.perDay}</td>
                  <td className="px-4 py-2 text-right text-xs text-slate-600" title={p.lastAt ? fmtTime(p.lastAt) : ''}>{ago(p.lastAt, o.now)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function StepTiles({ team, o }) {
  const steps = o.steps.filter(s => s.team === team);
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {steps.map(s => (
        <div key={s.key} className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5">
          <div className="text-xs font-medium text-slate-600">{s.label}</div>
          {s.count ? (
            <>
              <div className="mt-0.5 text-xl font-semibold text-slate-900">{fmtDays(s.medianDays)} <span className="text-xs font-normal text-slate-500">usually</span></div>
              <div className="text-[11px] text-slate-500">Average {fmtDays(s.avgDays)} · slowest {fmtDays(s.slowestDays)} · {pl(s.count, 'document')}</div>
            </>
          ) : <div className="mt-1 text-xs text-slate-400">No document finished this step in the period</div>}
        </div>
      ))}
    </div>
  );
}

// ── the page (one per team: /monitoring/inventory, /monitoring/dispatch) ──
export default function MonitoringPage({ team = 'Inventory' }) {
  const ui = TEAM_UI[team];
  const [days, setDays] = useState(30);
  const [tab, setTab] = useState('pending');
  const [stage, setStage] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [remind, setRemind] = useState(null);   // the reminder being written: { message }
  const c = useChartColors();

  useEffect(() => {
    let off = false;
    monitoringApi.overview(team, days)
      .then(r => { if (!off) setData(r); })
      .catch(e => { if (!off) toast.error(e.message || 'Failed to load'); })
      .finally(() => { if (!off) setLoading(false); });
    return () => { off = true; };
  }, [team, days, tick]);
  // the team's work changes it: refresh quietly
  useLiveRefresh(['documents'], () => setTick(t => t + 1));

  const people = useMemo(() => (data?.people || []).filter(p => p.team === team && p.isActive), [data, team]);
  const openStage = key => { setStage(key); setTab('pending'); setTimeout(() => document.getElementById('pending-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); };
  const reload = () => { setLoading(true); setTick(t => t + 1); };

  if (!data) {
    return <div className="flex h-64 items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground"/></div>;
  }
  const o = data;
  const tabs = [
    { value: 'pending', label: 'What is pending' },
    { value: 'work', label: 'Work & performance' },
    { value: 'reminders', label: `Reminders sent (${o.reminders.length})` },
  ];
  return (
    <div className={`space-y-4 ${loading ? 'opacity-70' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h1 className="flex items-center gap-2 text-xl font-semibold"><ui.icon className={`h-5 w-5 ${ui.tone}`}/>{team} Monitoring</h1>
          <p className="text-xs text-muted-foreground">
            {ui.sub} What is pending and for how long, what each person did, and how long each step takes. Send a reminder from any stage.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented label="Period" value={days} onChange={v => { setLoading(true); setDays(v); }} options={PERIODS.map(d => ({ value: d, label: `${d} days` }))}/>
          <Button variant="outline" size="sm" className="h-9" onClick={reload} title={`Updated ${fmtTime(o.now)}`}>
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}/>Refresh
          </Button>
        </div>
      </div>

      <TeamSummary team={team} o={o}/>

      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        {tabs.map(t => (
          <button key={t.value} type="button" onClick={() => setTab(t.value)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === t.value ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'pending' && (
        <div className="space-y-4">
          <StageTable team={team} o={o} onOpen={openStage} onRemind={message => setRemind({ message })}/>
          <div id="pending-list" className="scroll-mt-4">
            <PendingList o={o} team={team} stage={stage} setStage={setStage}/>
          </div>
        </div>
      )}

      {tab === 'work' && (
        <div className="space-y-4">
          <div className="grid gap-4 xl:grid-cols-2">
            <Card title="Work done per day" icon={ui.icon} sub={`What the team did on the CRM, last ${o.days} days`}>
              <WorkChart team={team} o={o} c={c}/>
            </Card>
            <Card title="Pending at the end of each day" icon={Clock}
              sub={team === 'Inventory' ? 'Requests to ask the university for, to check or to scan' : 'Requests ready to dispatch'}>
              <TrendChart team={team} o={o} c={c}/>
            </Card>
          </div>
          <PeopleTable team={team} o={o} c={c}/>
          <Card title="Time taken" icon={Timer} sub={`Steps finished in the last ${o.days} days`}>
            <StepTiles team={team} o={o}/>
          </Card>
        </div>
      )}

      {tab === 'reminders' && (
        <Card title="Reminders sent" icon={BellRing} sub="The last 10, newest first">
          {!o.reminders.length ? <div className="text-sm text-slate-500">No reminder sent yet. Use Remind on a stage under “What is pending”.</div> : (
            <ul className="divide-y divide-slate-100">
              {o.reminders.map((r, i) => (
                <li key={i} className="py-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    {r.team && <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${TEAM_UI[r.team]?.chip || ''}`}>{r.to}</span>}
                    <span>{fmtTime(r.at)}</span>{r.by && <span>· by {r.by}</span>}{r.sent > 1 && <span>· {r.sent} people</span>}
                  </div>
                  <div className="mt-0.5 text-sm text-slate-800">{r.message}</div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {remind && (
        <RemindDialog open team={team} message={remind.message} people={people}
          onClose={sent => { setRemind(null); if (sent) setTick(t => t + 1); }}/>
      )}
    </div>
  );
}
