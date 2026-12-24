import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Building2, ChevronRight, ClipboardCheck, GraduationCap, Hourglass, Loader2, Phone, Search, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { phdTeamApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { PHD_STATUS, phdDate, phdStatus, rupee } from '@/lib/phd';
import PhdTeamScholar from '@/components/phd/PhdTeamScholar';

const IN_PROCESS = ['With_Accountant', 'On_Hold', 'Sent_To_University'];
// a centre's draft is not here, so "Draft" is not offered as a filter
const STATUS_OPTIONS = Object.entries(PHD_STATUS).filter(([key]) => key !== 'Draft');

// The PhD team's page (PhD Coordinator, Admin): the PhD admissions of every centre, once the centre has submitted them.
// A scholar opens as the centre's own page of it, without the centre's buttons and with the PhD Coordinator's part on top
// (check and send on, or send back; then the timeline).
// embedded: shown as a tab of Admin's PhD page, which has the heading already.
export default function PhdAdmissionsPage({ embedded = false }) {
  const [rows, setRows] = useState(null);   // null while the first load runs
  const [openId, setOpenId] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [centre, setCentre] = useState('all');

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    phdTeamApi.admissions()
      .then(list => { if (alive) setRows(list || []); })
      .catch(e => { if (alive) { toast.error(e.message || 'Problem loading PhD admissions'); setRows(prev => prev || []); } });
    return () => { alive = false; };
  }, [tick]);
  useLiveRefresh(['phd'], load);

  if (openId) {
    return <PhdTeamScholar scholarId={openId} backLabel="PhD Admissions" onBack={() => { setOpenId(null); load(); }} />;
  }

  const list = rows || [];
  const centres = [...new Map(list.filter(s => s.center?._id).map(s => [s.center._id, s.center])).values()]
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const q = search.trim().toLowerCase();
  const filtered = list.filter(s =>
    (status === 'all' || s.status === status)
    && (centre === 'all' || s.center?._id === centre)
    && (!q || [s.name, s.phone, s.subject, s.universityName, s.enrollmentNumber, s.center?.name].some(v => String(v || '').toLowerCase().includes(q))));
  const count = statuses => list.filter(s => statuses.includes(s.status)).length;
  const stats = [
    { label: 'PhD Admissions',  caption: 'All centres',                    icon: Users,          tone: 'bg-teal-50 text-teal-700',       value: list.length },
    { label: 'New to check',    caption: 'Submitted by the centre',        icon: ClipboardCheck, tone: 'bg-sky-50 text-sky-700',         value: count(['Submitted']) },
    { label: 'Sent back',       caption: 'Centre has to correct',          icon: AlertCircle,    tone: 'bg-amber-50 text-amber-600',     value: count(['Changes_Requested']) },
    { label: 'In Process',      caption: 'With accountant or university',  icon: Hourglass,      tone: 'bg-indigo-50 text-indigo-600',   value: count(IN_PROCESS) },
    { label: 'Enrolled',        caption: 'Enrollment number received',     icon: GraduationCap,  tone: 'bg-emerald-50 text-emerald-600', value: count(['Enrolled']) },
  ];
  const filtering = q || status !== 'all' || centre !== 'all';

  return (
    <div className="space-y-5">
      {!embedded && (
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-800">PhD Admissions</h1>
            <span className="rounded-full bg-teal-700 px-2.5 py-0.5 text-xs font-bold text-white">PhD</span>
          </div>
          <p className="mt-1 text-sm text-slate-500">PhD admissions of every centre, after the centre submits them. Regular admissions are not shown here.</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {stats.map(card => { const { label, caption, icon: Icon, tone, value } = card; return (
          <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-medium text-slate-500">{label}</span>
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone}`}><Icon className="h-4 w-4" /></span>
            </div>
            <div className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-slate-900">{rows ? value : '–'}</div>
            <div className="mt-0.5 truncate text-[11px] text-slate-400" title={caption}>{caption}</div>
          </div>
        ); })}
      </div>

      <div className="flex flex-col gap-2 lg:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input aria-label="Search PhD admissions" className="h-10 border-slate-200 bg-white pl-10 text-sm placeholder:text-slate-400"
            placeholder="Search by scholar, phone, subject or centre…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <Select value={centre} onValueChange={setCentre}>
          <SelectTrigger className="h-10 border-slate-200 bg-white lg:w-56" aria-label="Centre"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All centres</SelectItem>
            {centres.map(c => <SelectItem key={c._id} value={c._id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="h-10 border-slate-200 bg-white lg:w-56" aria-label="Status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {STATUS_OPTIONS.map(([key, st]) => <SelectItem key={key} value={key}>{st.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {!rows ? (
        <div className="flex h-40 items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-teal-600" /></div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 py-16 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50"><GraduationCap className="h-7 w-7 text-teal-700" /></div>
          <p className="text-sm font-semibold text-slate-600">{filtering ? 'No results found' : 'No PhD admission yet'}</p>
          <p className="mt-1 text-xs text-slate-400">{filtering ? 'Change the search or the filters' : 'A PhD admission shows here when a centre submits it'}</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {filtered.map(s => {
            const st = phdStatus(s.status);
            const sentBack = s.status === 'Changes_Requested';
            const fees = s.fees || {};
            return (
              <li key={s._id} className={`group relative rounded-xl border bg-white transition-all hover:shadow-md ${sentBack ? 'border-amber-300 hover:border-amber-400' : s.status === 'Enrolled' ? 'border-emerald-200 hover:border-emerald-300' : 'border-slate-200 hover:border-teal-300'}`}>
                <div className="flex items-center justify-between gap-3 p-4">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${sentBack ? 'bg-amber-100 text-amber-700' : 'bg-teal-100 text-teal-800'}`}>
                      {s.name?.charAt(0)?.toUpperCase() || '?'}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {/* the whole row opens the scholar: the button's click area is stretched over it */}
                        <button type="button" onClick={() => setOpenId(s._id)}
                          className="text-left text-sm font-semibold text-slate-800 after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-teal-600">
                          {s.name}
                        </button>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span>
                        {s.phdWork?.selected && <span className="rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-700">PhD Work</span>}
                        {s.enrollmentNumber && <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-xs font-bold text-emerald-700">{s.enrollmentNumber}</span>}
                      </div>
                      <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-400">
                        <span className="flex items-center gap-1 font-semibold text-slate-600"><Building2 className="h-3 w-3" />{s.center?.name || 'Centre not found'}</span>
                        {s.subject && <span className="font-medium text-slate-500">PhD in {s.subject}</span>}
                        {s.universityName && <span>{s.universityName}</span>}
                        {s.phone && <span className="flex items-center gap-1"><Phone className="h-3 w-3" />{s.phone}</span>}
                        {s.submittedAt && <span>Submitted {phdDate(s.submittedAt)}</span>}
                      </div>
                      {fees.total > 0 && (
                        <div className="mt-1 text-xs text-slate-500">
                          Total <span className="font-semibold tabular-nums text-slate-700">{rupee(fees.total)}</span>
                          {' · '}Paid <span className="font-semibold tabular-nums text-slate-700">{rupee(fees.paid)}</span>
                          {' · '}Balance <span className={`font-semibold tabular-nums ${fees.due > 0 ? 'text-amber-700' : 'text-slate-700'}`}>{rupee(fees.due)}</span>
                        </div>
                      )}
                      {sentBack && s.changesRequested && <div className="mt-1.5 truncate text-xs font-medium text-amber-700">Centre has to correct: {s.changesRequested}</div>}
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-slate-500" />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
