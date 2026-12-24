import { useCallback, useEffect, useState } from 'react';
import { Building2, CalendarClock, ChevronRight, GraduationCap, IndianRupee, Loader2, Phone, Search, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { phdTeamApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { PHD_STATUS, PHD_TIMELINE_STATUSES, phdDate, phdStatus, rupee } from '@/lib/phd';
import PhdTeamScholar from '@/components/phd/PhdTeamScholar';

const STATUS_OPTIONS = [...PHD_TIMELINE_STATUSES, 'Cancelled'].map(key => [key, PHD_STATUS[key]]).filter(([, st]) => st);

// where the student is on the timeline today, in a few words
function phaseText(s) {
  if (s.status === 'Cancelled') return null;
  if (!s.timeline?.startDate) return { text: 'Timeline to make', tone: 'bg-amber-100 text-amber-800' };
  const phase = s.timelineNow?.phase;
  if (phase === 0) return { text: 'Phase 1 not started', tone: 'bg-slate-100 text-slate-700' };
  if (phase >= 1 && phase <= 4) return { text: `Phase ${phase}`, tone: 'bg-teal-50 text-teal-800' };
  return { text: 'All phases over', tone: 'bg-slate-100 text-slate-700' };
}

// PhD Students: every scholar the PhD Coordinator has checked and sent on. A request becomes a student here the moment
// it is sent to the PhD Accountant, and stays in this list from then on (also when it is cancelled later).
// embedded: shown as a tab of Admin's PhD page, which has the heading already.
export default function PhdStudentsPage({ embedded = false }) {
  const [rows, setRows] = useState(null);   // null while the first load runs
  const [openId, setOpenId] = useState(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [centre, setCentre] = useState('all');

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    phdTeamApi.students()
      .then(list => { if (alive) setRows(list || []); })
      .catch(e => { if (alive) { toast.error(e.message || 'Problem loading PhD students'); setRows(prev => prev || []); } });
    return () => { alive = false; };
  }, [tick]);
  useLiveRefresh(['phd'], load);

  if (openId) return <PhdTeamScholar scholarId={openId} backLabel="PhD Students" onBack={() => { setOpenId(null); load(); }} />;

  const list = rows || [];
  const running = list.filter(s => s.status !== 'Cancelled');
  const centres = [...new Map(list.filter(s => s.center?._id).map(s => [s.center._id, s.center])).values()]
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const q = search.trim().toLowerCase();
  const filtered = list.filter(s =>
    (status === 'all' || s.status === status)
    && (centre === 'all' || s.center?._id === centre)
    && (!q || [s.name, s.phone, s.subject, s.universityName, s.enrollmentNumber, s.center?.name].some(v => String(v || '').toLowerCase().includes(q))));
  const stats = [
    { label: 'PhD Students',     caption: 'Checked and sent on',          icon: Users,         tone: 'bg-teal-50 text-teal-700',       value: running.length },
    { label: 'Timeline to make', caption: 'Work and timeline not made',   icon: CalendarClock, tone: 'bg-amber-50 text-amber-600',     value: running.filter(s => !s.timeline?.startDate).length },
    { label: 'Fee pending',      caption: 'Balance still to come',        icon: IndianRupee,   tone: 'bg-sky-50 text-sky-700',         value: running.filter(s => s.fees?.due > 0).length },
    { label: 'Enrolled',         caption: 'Enrollment number received',   icon: GraduationCap, tone: 'bg-emerald-50 text-emerald-600', value: running.filter(s => s.status === 'Enrolled').length },
  ];
  const filtering = q || status !== 'all' || centre !== 'all';

  return (
    <div className="space-y-5">
      {!embedded && (
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-800">PhD Students</h1>
            <span className="rounded-full bg-teal-700 px-2.5 py-0.5 text-xs font-bold text-white">PhD</span>
          </div>
          <p className="mt-1 text-sm text-slate-500">Every PhD student of every centre. A request comes into this list when it is checked and sent to the PhD Accountant.</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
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
          <Input aria-label="Search PhD students" className="h-10 border-slate-200 bg-white pl-10 text-sm placeholder:text-slate-400"
            placeholder="Search by student, phone, enrollment number or centre…" value={search} onChange={e => setSearch(e.target.value)} />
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
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50"><Users className="h-7 w-7 text-teal-700" /></div>
          <p className="text-sm font-semibold text-slate-600">{filtering ? 'No results found' : 'No PhD student yet'}</p>
          <p className="mt-1 text-xs text-slate-400">{filtering ? 'Change the search or the filters' : 'A student shows here when the request is checked and sent to the PhD Accountant'}</p>
        </div>
      ) : (
        <>
          <p className="text-xs text-slate-500">{filtered.length} student{filtered.length === 1 ? '' : 's'}{filtering ? ` of ${list.length}` : ''}</p>
          <ul className="space-y-2">
            {filtered.map(s => {
              const st = phdStatus(s.status);
              const cancelled = s.status === 'Cancelled';
              const fees = s.fees || {};
              const phase = phaseText(s);
              return (
                <li key={s._id} className={`group relative rounded-xl border bg-white transition-all hover:shadow-md ${cancelled ? 'border-red-200 hover:border-red-300' : s.status === 'Enrolled' ? 'border-emerald-200 hover:border-emerald-300' : 'border-slate-200 hover:border-teal-300'}`}>
                  <div className="flex items-center justify-between gap-3 p-4">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${cancelled ? 'bg-red-50 text-red-700' : 'bg-teal-100 text-teal-800'}`}>
                        {s.name?.charAt(0)?.toUpperCase() || '?'}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {/* the whole row opens the student: the button's click area is stretched over it */}
                          <button type="button" onClick={() => setOpenId(s._id)}
                            className="text-left text-sm font-semibold text-slate-800 after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-teal-600">
                            {s.name}
                          </button>
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span>
                          {phase && <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${phase.tone}`}>{phase.text}</span>}
                          {s.phdWork?.selected && <span className="rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-700">PhD Work</span>}
                          {s.enrollmentNumber && <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-xs font-bold text-emerald-700">{s.enrollmentNumber}</span>}
                        </div>
                        <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
                          <span className="flex items-center gap-1 font-semibold text-slate-600"><Building2 className="h-3 w-3" />{s.center?.name || 'Centre not found'}</span>
                          {s.subject && <span>PhD in {s.subject}</span>}
                          {s.universityName && <span>{s.universityName}</span>}
                          {s.session && <span>Session {s.session}</span>}
                          {s.phone && <span className="flex items-center gap-1"><Phone className="h-3 w-3" />{s.phone}</span>}
                          {s.coordinatorCheck?.at && <span>Sent on {phdDate(s.coordinatorCheck.at)}</span>}
                        </div>
                        <div className="mt-1 text-xs text-slate-500">
                          Total <span className="font-semibold tabular-nums text-slate-700">{rupee(fees.total)}</span>
                          {' · '}Paid <span className="font-semibold tabular-nums text-slate-700">{rupee(fees.paid)}</span>
                          {' · '}Balance <span className={`font-semibold tabular-nums ${fees.due > 0 && !cancelled ? 'text-amber-700' : 'text-slate-700'}`}>{rupee(fees.due)}</span>
                        </div>
                        {cancelled && s.cancelReason && <div className="mt-1.5 text-xs font-medium text-red-700">{s.cancelReason}</div>}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition-colors group-hover:text-slate-500" />
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
