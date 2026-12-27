import { useCallback, useEffect, useState } from 'react';
import { Ban, CalendarClock, ChevronRight, GraduationCap, IndianRupee, Users } from 'lucide-react';
import { toast } from 'sonner';
import { phdTeamApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { phdDate, phdStatus, rupee } from '@/lib/phd';
import PhdTeamScholar from '@/components/phd/PhdTeamScholar';
import { PhdMoneyBar } from '@/components/phd/accountant/PhdMoneyBar';
import { PhdEmpty, PhdFilters, PhdLoading, PhdNameCell, PhdPageHead, PhdStatTiles, PhdTable, PhdTabs } from '@/components/phd/team/PhdListParts';

const IN_PROCESS = ['With_Accountant', 'On_Hold', 'Sent_To_University'];

// where the student is on the timeline today, in a few words
function phaseText(s) {
  if (s.status === 'Cancelled') return null;
  if (!s.timeline?.startDate) return { text: 'Timeline to make', tone: 'bg-amber-100 text-amber-800' };
  const now = s.timelineNow || {};
  if (now.phase === 0) return { text: 'Phase 1 not started', tone: 'bg-slate-100 text-slate-700' };
  if (now.over) return { text: 'All phases over', tone: 'bg-slate-100 text-slate-700' };
  return { text: `Phase ${now.phase} · ${now.daysLeft} day${now.daysLeft === 1 ? '' : 's'} left`, tone: 'bg-teal-50 text-teal-800' };
}

// PhD Students: every scholar the PhD Coordinator has checked and sent on. A request becomes a student here the moment
// it is sent to the PhD Accountant, and stays in this list from then on (also when it is cancelled later).
// embedded: shown as a tab of Admin's PhD page, which has the heading already.
export default function PhdStudentsPage({ embedded = false }) {
  const [rows, setRows] = useState(null);   // null while the first load runs
  const [openId, setOpenId] = useState(null);
  const [tab, setTab] = useState('running');
  const [search, setSearch] = useState('');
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

  const all = rows || [];
  const running = all.filter(s => s.status !== 'Cancelled');
  const groups = {
    running,
    make: running.filter(s => !s.timeline?.startDate),
    process: all.filter(s => IN_PROCESS.includes(s.status)),
    enrolled: all.filter(s => s.status === 'Enrolled'),
    cancelled: all.filter(s => s.status === 'Cancelled'),
  };
  const centres = [...new Map(all.filter(s => s.center?._id).map(s => [s.center._id, s.center])).values()]
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const q = search.trim().toLowerCase();
  const filtered = groups[tab].filter(s => (centre === 'all' || s.center?._id === centre)
    && (!q || [s.name, s.phone, s.subject, s.universityName, s.enrollmentNumber, s.center?.name].some(v => String(v || '').toLowerCase().includes(q))));
  const filtering = q || centre !== 'all';

  const tiles = [
    { label: 'PhD Students',     caption: 'Checked and sent on',        icon: Users,         tone: 'bg-teal-50 text-teal-700',       value: running.length },
    { label: 'Timeline to make', caption: 'Timeline not made yet', icon: CalendarClock, tone: 'bg-amber-50 text-amber-700',     value: groups.make.length },
    { label: 'Fee pending',      caption: 'Balance still to come',      icon: IndianRupee,   tone: 'bg-sky-50 text-sky-700',         value: running.filter(s => s.fees?.due > 0).length },
    { label: 'Enrolled',         caption: 'Enrollment number received', icon: GraduationCap, tone: 'bg-emerald-50 text-emerald-700', value: groups.enrolled.length },
  ];
  const tabs = [
    { key: 'running',   label: 'All students',     count: groups.running.length },
    { key: 'make',      label: 'Timeline to make', count: groups.make.length },
    { key: 'process',   label: 'In process',       count: groups.process.length },
    { key: 'enrolled',  label: 'Enrolled',         count: groups.enrolled.length },
    { key: 'cancelled', label: 'Cancelled',        count: groups.cancelled.length },
  ];

  return (
    <div className="space-y-5">
      <PhdPageHead title="PhD Students" embedded={embedded}
        about="Every PhD student of every centre. A request comes into this list when it is checked and sent to the PhD Accountant." />

      <PhdStatTiles tiles={tiles} loading={!rows} />

      <div className="flex flex-col gap-3">
        <PhdTabs label="PhD students by stage" tabs={tabs} value={tab} onChange={setTab} loading={!rows} />
        <PhdFilters search={search} onSearch={setSearch} label="Search PhD students" placeholder="Search by student, phone, enrollment number or centre…"
          centres={centres} centre={centre} onCentre={setCentre} />
      </div>

      {!rows ? <PhdLoading /> : filtered.length === 0 ? (
        <PhdEmpty icon={Users} title={filtering ? 'No results found' : all.length === 0 ? 'No PhD student yet' : 'No student in this tab'}
          about={filtering ? 'Change the search or the centre' : all.length === 0 ? 'A student shows here when the request is checked and sent to the PhD Accountant' : 'Look in the other tabs'} />
      ) : (
        <PhdTable heads={[{ label: 'Student and centre' }, { label: 'Stage' }, { label: 'Admission timeline' }, { label: 'Admission fee', right: true }, { label: 'Paid', right: true }, { label: 'Balance', right: true }, { label: '' }]}>
          {filtered.map(s => {
            const st = phdStatus(s.status);
            const fees = s.fees || {};
            const phase = phaseText(s);
            return (
              <tr key={s._id} onClick={() => setOpenId(s._id)} className="cursor-pointer border-b border-slate-100 align-top last:border-0 hover:bg-teal-50/40">
                <PhdNameCell scholar={s} onOpen={setOpenId} line={[s.subject && `PhD in ${s.subject}`, s.phone].filter(Boolean).join(' · ')} />
                <td className="px-4 py-3">
                  <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span>
                  {s.enrollmentNumber && <div className="mt-1.5 font-mono text-xs font-bold text-emerald-700">{s.enrollmentNumber}</div>}
                  {s.phdWork?.selected && <div className="mt-1.5 text-xs text-slate-500">Research Work asked</div>}
                </td>
                <td className="max-w-64 px-4 py-3">
                  {phase ? <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${phase.tone}`}>{phase.text}</span>
                    : <span className="flex items-center gap-1 text-xs text-red-600"><Ban className="h-3 w-3 shrink-0" />Cancelled {phdDate(s.cancelledAt)}</span>}
                  {s.status === 'Cancelled' && s.cancelReason && <div className="mt-1 line-clamp-2 text-xs text-slate-500" title={s.cancelReason}>{s.cancelReason}</div>}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  <div className="font-semibold tabular-nums text-slate-900">{rupee(fees.total)}</div>
                  <PhdMoneyBar fees={fees} legend={false} thin className="ml-auto mt-1.5 w-24" />
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  <div className={`font-semibold tabular-nums ${fees.paid > 0 ? 'text-emerald-700' : 'text-slate-400'}`}>{rupee(fees.paid)}</div>
                  {fees.pending > 0 && <div className="text-xs tabular-nums text-amber-700">{rupee(fees.pending)} to be checked</div>}
                </td>
                <td className={`whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${fees.due > 0 ? 'text-slate-900' : 'text-slate-400'}`}>{rupee(fees.due)}</td>
                <td className="px-2 py-3 text-slate-300"><ChevronRight className="h-4 w-4" /></td>
              </tr>
            );
          })}
        </PhdTable>
      )}
    </div>
  );
}
