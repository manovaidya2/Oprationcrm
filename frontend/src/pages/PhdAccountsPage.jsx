import { useCallback, useEffect, useState } from 'react';
import { Ban, ChevronRight, ClipboardCheck, IndianRupee, Loader2, PauseCircle, Search, Send, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { phdTeamApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { phdDate, phdMoney, phdStatus, rupee, phdWorkPastCoordinator } from '@/lib/phd';
import { PhdMoneyBar } from '@/components/phd/accountant/PhdMoneyBar';
import PhdTeamScholar from '@/components/phd/PhdTeamScholar';

// the tabs: which statuses each one holds
const TABS = [
  { key: 'check',     label: 'To check',   statuses: ['With_Accountant'],                 empty: 'Nothing is waiting for your check' },
  { key: 'hold',      label: 'On hold',    statuses: ['On_Hold'],                         empty: 'Nothing is on hold' },
  { key: 'approved',  label: 'Approved',   statuses: ['Sent_To_University', 'Enrolled'],  empty: 'No admission is approved yet' },
  { key: 'cancelled', label: 'Cancelled',  statuses: ['Cancelled'],                       empty: 'No admission is cancelled' },
  { key: 'all',       label: 'All',        statuses: null,                                empty: 'No PhD admission is sent to you yet' },
];

// The PhD Accountant's first page: every PhD admission the PhD Coordinator sent on, with its fee and how much of it has
// come. "To check" waits for the accountant's decision; a row opens the scholar.
export default function PhdAccountsPage() {
  const [rows, setRows] = useState(null);   // null while the first load runs
  const [openId, setOpenId] = useState(null);
  const [tab, setTab] = useState('check');
  const [search, setSearch] = useState('');
  const [centre, setCentre] = useState('all');

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    phdTeamApi.students()
      .then(list => { if (alive) setRows(list || []); })
      .catch(e => { if (alive) { toast.error(e.message || 'Problem loading PhD accounts'); setRows(prev => prev || []); } });
    return () => { alive = false; };
  }, [tick]);
  useLiveRefresh(['phd'], load);

  if (openId) return <PhdTeamScholar scholarId={openId} backLabel="PhD Admissions" onBack={() => { setOpenId(null); load(); }} />;

  const list = rows || [];
  const running = list.filter(s => s.status !== 'Cancelled');
  const inTab = key => { const t = TABS.find(x => x.key === key); return t.statuses ? list.filter(s => t.statuses.includes(s.status)) : list; };
  const centres = [...new Map(list.filter(s => s.center?._id).map(s => [s.center._id, s.center])).values()]
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const q = search.trim().toLowerCase();
  const filtered = inTab(tab)
    .filter(s => (centre === 'all' || s.center?._id === centre)
      && (!q || [s.name, s.phone, s.subject, s.universityName, s.enrollmentNumber, s.center?.name].some(v => String(v || '').toLowerCase().includes(q))))
    // the one waiting longest first where a decision is due; the newest first elsewhere
    .sort((a, b) => (tab === 'check' || tab === 'hold' ? 1 : -1) * (new Date(a.coordinatorCheck?.at || a.submittedAt || 0) - new Date(b.coordinatorCheck?.at || b.submittedAt || 0)));
  const filtering = q || centre !== 'all';

  // the money of every running (not cancelled) admission
  const sum = key => running.reduce((n, s) => n + (Number(s.fees?.[key]) || 0), 0);
  const all = { total: sum('total'), verified: sum('verified'), pending: sum('pending') };
  const money = phdMoney(all);
  const waitingPayments = list.reduce((n, s) => n + (s.waitingPayments || 0), 0);
  const waitingAmount = list.reduce((n, s) => n + (Number(s.fees?.pending) || 0) + (phdWorkPastCoordinator(s) ? Number(s.fees?.work?.pending) || 0 : 0), 0);
  const tiles = [
    { label: 'To check',            caption: 'Waiting for your decision',                      icon: ClipboardCheck, tone: 'bg-teal-50 text-teal-700',     value: inTab('check').length },
    { label: 'Payments to check',   caption: waitingPayments ? `${rupee(waitingAmount)} entered by centres` : 'No payment is waiting', icon: IndianRupee, tone: 'bg-amber-50 text-amber-700', value: waitingPayments },
    { label: 'On hold',             caption: 'Held by you',                                    icon: PauseCircle,    tone: 'bg-orange-50 text-orange-700', value: inTab('hold').length },
    { label: 'Approved',            caption: 'Sent to the university',                         icon: Send,           tone: 'bg-emerald-50 text-emerald-700', value: inTab('approved').length },
  ];

  return (
    <div className="space-y-5">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-slate-800">PhD Admissions</h1>
          <span className="rounded-full bg-teal-700 px-2.5 py-0.5 text-xs font-bold text-white">PhD</span>
        </div>
        <p className="mt-1 text-sm text-slate-500">PhD admissions the PhD Coordinator sent to you. Check the details and every payment, then approve for the university.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {tiles.map(card => { const { label, caption, icon: Icon, tone, value } = card; return (
          <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-medium text-slate-500">{label}</span>
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone}`}><Icon className="h-4 w-4" /></span>
            </div>
            <div className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-slate-900">{rows ? value : '–'}</div>
            <div className="mt-0.5 truncate text-[11px] text-slate-500" title={caption}>{caption}</div>
          </div>
        ); })}
      </div>

      <section aria-labelledby="phd-accounts-money" className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="phd-accounts-money" className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Wallet className="h-4 w-4 text-teal-700" />Fee of all running admissions</h2>
          <p className="text-sm text-slate-600">
            <span className="text-lg font-bold tabular-nums text-slate-900">{rows ? rupee(money.verified) : '–'}</span> verified of {rows ? rupee(money.total) : '–'}
            <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-700">{money.percent}%</span>
          </p>
        </div>
        <PhdMoneyBar fees={all} className="mt-3" />
      </section>

      <div className="flex flex-col gap-3">
        <div role="tablist" aria-label="PhD admissions by stage" className="flex flex-wrap gap-1.5">
          {TABS.map(t => {
            const on = tab === t.key;
            return (
              <button key={t.key} type="button" role="tab" aria-selected={on} onClick={() => setTab(t.key)}
                className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${on ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'}`}>
                {t.label}
                <span className={`rounded-full px-1.5 text-xs font-semibold tabular-nums ${on ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'}`}>{rows ? inTab(t.key).length : '–'}</span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-col gap-2 lg:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input aria-label="Search PhD accounts" className="h-10 border-slate-200 bg-white pl-10 text-sm placeholder:text-slate-400"
              placeholder="Search by student, phone, enrollment number or centre…" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <Select value={centre} onValueChange={setCentre}>
            <SelectTrigger className="h-10 border-slate-200 bg-white lg:w-56" aria-label="Centre"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All centres</SelectItem>
              {centres.map(c => <SelectItem key={c._id} value={c._id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {!rows ? (
        <div className="flex h-40 items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-teal-600" /></div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 py-14 text-center">
          <p className="text-sm font-semibold text-slate-600">{filtering ? 'No results found' : TABS.find(t => t.key === tab).empty}</p>
          <p className="mt-1 text-xs text-slate-500">{filtering ? 'Change the search or the centre' : tab === 'check' ? 'An admission shows here when the PhD Coordinator checks it and sends it to you' : 'Look in the other tabs'}</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[940px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-500">
                <th scope="col" className="px-4 py-2.5 font-semibold">Student and centre</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Stage</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">Admission fee</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">Verified</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">Waiting</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">Not paid</th>
                <th scope="col" className="w-10 px-2 py-2.5"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(s => {
                const st = phdStatus(s.status);
                const m = phdMoney(s.fees);
                return (
                  <tr key={s._id} onClick={() => setOpenId(s._id)} className="cursor-pointer border-b border-slate-100 align-top last:border-0 hover:bg-teal-50/40">
                    <td className="px-4 py-3">
                      <button type="button" onClick={e => { e.stopPropagation(); setOpenId(s._id); }} className="text-left font-semibold text-slate-900 hover:text-teal-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600">{s.name}</button>
                      <div className="text-xs text-slate-600">{s.center?.name || 'Centre not found'}{s.subject ? ` · PhD in ${s.subject}` : ''}</div>
                      <div className="text-xs text-slate-500">{s.coordinatorCheck?.at ? `Sent to you on ${phdDate(s.coordinatorCheck.at)}` : ''}{s.phdWork?.selected ? `${s.coordinatorCheck?.at ? ' · ' : ''}Research Work asked` : ''}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span>
                      {s.waitingPayments > 0 && <div className="mt-1.5 whitespace-nowrap text-xs font-semibold text-amber-700">{s.waitingPayments} payment{s.waitingPayments === 1 ? '' : 's'} to check</div>}
                      {s.status === 'On_Hold' && s.holdReason && <div className="mt-1.5 max-w-56 truncate text-xs text-orange-700" title={s.holdReason}>{s.holdReason}</div>}
                      {s.status === 'Cancelled' && <div className="mt-1.5 flex items-center gap-1 text-xs text-red-600"><Ban className="h-3 w-3" />{phdDate(s.cancelledAt)}</div>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="font-semibold tabular-nums text-slate-900">{rupee(m.total)}</div>
                      <PhdMoneyBar fees={s.fees} legend={false} thin className="ml-auto mt-1.5 w-24" />
                    </td>
                    <td className={`whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${m.verified > 0 ? 'text-emerald-700' : 'text-slate-400'}`}>{rupee(m.verified)}</td>
                    <td className={`whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${m.waiting > 0 ? 'text-amber-700' : 'text-slate-400'}`}>{rupee(m.waiting)}</td>
                    <td className={`whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${m.notPaid > 0 ? 'text-slate-900' : 'text-slate-400'}`}>{rupee(m.notPaid)}</td>
                    <td className="px-2 py-3 text-slate-300"><ChevronRight className="h-4 w-4" /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
