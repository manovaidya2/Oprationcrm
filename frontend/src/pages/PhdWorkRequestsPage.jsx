import { useCallback, useEffect, useState } from 'react';
import { BookOpenCheck, CalendarClock, ChevronRight, ClipboardList, FilePlus2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { phdTeamApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { PHD_TIMELINE_STATUSES, phdDate, phdPhaseText, phdStatus, rupee } from '@/lib/phd';
import PhdTeamScholar from '@/components/phd/PhdTeamScholar';
import { PhdEmpty, PhdFilters, PhdLoading, PhdNameCell, PhdPageHead, PhdStatTiles, PhdTable, PhdTabs } from '@/components/phd/team/PhdListParts';

// Every scholar PhD Work is asked for: taken with the admission, or applied for later by the centre.
// PhD Work is apart from the admission: its fee is not in the admission fee, and it has its own timeline. A row opens the
// PhD Work side of the scholar. Its payment comes later.
// embedded: shown as a tab of Admin's PhD page, which has the heading already.
export default function PhdWorkRequestsPage({ embedded = false }) {
  const { user } = useAuth();
  const coordinator = user?.role === 'PhdCoordinator';
  const [rows, setRows] = useState(null);   // null while the first load runs
  const [openId, setOpenId] = useState(null);
  const [making, setMaking] = useState(false);   // opened with "Make timeline": its form is open at once
  const [search, setSearch] = useState('');
  const [centre, setCentre] = useState('all');
  const [tab, setTab] = useState('all');

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    phdTeamApi.workRequests()
      .then(list => { if (alive) setRows(list || []); })
      .catch(e => { if (alive) { toast.error(e.message || 'Problem loading PhD Work'); setRows(prev => prev || []); } });
    return () => { alive = false; };
  }, [tick]);
  useLiveRefresh(['phd'], load);

  if (openId) return <PhdTeamScholar scholarId={openId} area="work" backLabel="PhD Work" make={making} onBack={() => { setOpenId(null); setMaking(false); load(); }} />;

  // the newest request on top
  const when = s => new Date(s.phdWork?.appliedAt || s.submittedAt || 0);
  const all = [...(rows || [])].sort((a, b) => when(b) - when(a));
  const later = s => s.phdWork?.appliedWith === 'later';
  // its timeline can be made once the admission is checked and sent on
  const toMake = s => PHD_TIMELINE_STATUSES.includes(s.status) && !s.workTimeline?.startDate;
  const groups = { all, make: all.filter(toMake), admission: all.filter(s => !later(s)), later: all.filter(later) };
  const centres = [...new Map(all.filter(s => s.center?._id).map(s => [s.center._id, s.center])).values()]
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const q = search.trim().toLowerCase();
  const filtered = groups[tab].filter(s => (centre === 'all' || s.center?._id === centre)
    && (!q || [s.name, s.phone, s.subject, s.center?.name, s.phdWorkText].some(v => String(v || '').toLowerCase().includes(q))));
  const filtering = q || centre !== 'all';

  const tiles = [
    { label: 'PhD Work requests',  caption: 'Every scholar who asked for it', icon: ClipboardList, tone: 'bg-teal-50 text-teal-700',     value: all.length },
    { label: 'With the admission', caption: 'Asked in the admission form',    icon: BookOpenCheck, tone: 'bg-indigo-50 text-indigo-700', value: groups.admission.length },
    { label: 'Applied later',      caption: 'Asked after the admission',      icon: FilePlus2,     tone: 'bg-amber-50 text-amber-700',   value: groups.later.length },
    { label: 'Timeline to make',   caption: 'PhD Work timeline not made',     icon: CalendarClock, tone: 'bg-violet-50 text-violet-700', value: groups.make.length },
  ];
  const tabs = [
    { key: 'all',       label: 'All requests',       count: groups.all.length },
    { key: 'make',      label: 'Timeline to make',   count: groups.make.length },
    { key: 'admission', label: 'With the admission', count: groups.admission.length },
    { key: 'later',     label: 'Applied later',      count: groups.later.length },
  ];

  return (
    <div className="space-y-5">
      <PhdPageHead title="PhD Work" embedded={embedded}
        about="Every PhD Work request from the centres: asked with the admission or applied for later. It has its own fee and its own timeline, apart from the admission." />

      <PhdStatTiles tiles={tiles} loading={!rows} />

      <div className="flex flex-col gap-3">
        <PhdTabs work label="PhD Work requests by when they were asked" tabs={tabs} value={tab} onChange={setTab} loading={!rows} />
        <PhdFilters search={search} onSearch={setSearch} label="Search PhD Work" placeholder="Search by scholar, centre or work…"
          centres={centres} centre={centre} onCentre={setCentre} />
      </div>

      {!rows ? <PhdLoading /> : filtered.length === 0 ? (
        <PhdEmpty icon={ClipboardList} title={filtering ? 'No results found' : all.length === 0 ? 'No PhD Work request yet' : 'No request in this tab'}
          about={filtering ? 'Change the search or the centre' : all.length === 0 ? 'A scholar shows here when the centre asks for PhD Work, with the admission or later' : 'Look in the other tabs'} />
      ) : (
        <PhdTable heads={[{ label: 'Scholar and centre' }, { label: 'Works asked' }, { label: 'Asked on' }, { label: 'Admission' }, { label: 'PhD Work fee', right: true }, { label: 'PhD Work timeline' }, { label: '' }]}>
          {filtered.map(s => {
            const st = phdStatus(s.status);
            return (
              <tr key={s._id} onClick={() => setOpenId(s._id)} className="cursor-pointer border-b border-slate-100 align-top last:border-0 hover:bg-teal-50/40">
                <PhdNameCell scholar={s} onOpen={setOpenId} line={s.subject ? `PhD in ${s.subject}` : ''} />
                <td className="max-w-80 px-4 py-3">
                  <div className="line-clamp-3 text-sm text-slate-800" title={s.phdWorkText}>{s.phdWorkText || '—'}</div>
                  <div className="mt-1 text-xs text-slate-500">{(s.phdWork?.items || []).length} work{(s.phdWork?.items || []).length === 1 ? '' : 's'} ticked</div>
                </td>
                <td className="px-4 py-3">
                  <div className="whitespace-nowrap text-slate-800">{phdDate(s.phdWork?.appliedAt || s.submittedAt)}</div>
                  <div className={`whitespace-nowrap text-xs font-medium ${later(s) ? 'text-amber-700' : 'text-slate-500'}`}>{later(s) ? 'Applied later' : 'With the admission'}</div>
                </td>
                <td className="px-4 py-3"><span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span></td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-slate-900">{rupee(s.phdWork?.fee)}</td>
                <td className="px-4 py-3">
                  {s.workTimeline?.startDate ? <span className="whitespace-nowrap rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-semibold text-violet-800">{phdPhaseText(s.workTimeline, s.workTimelineNow)}</span>
                    : toMake(s) ? (coordinator
                      ? <button type="button" onClick={e => { e.stopPropagation(); setMaking(true); setOpenId(s._id); }} className="whitespace-nowrap rounded-lg bg-violet-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-1">Make timeline</button>
                      : <span className="whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">To make</span>)
                    : <span className="text-xs text-slate-500">{s.status === 'Cancelled' ? 'Admission cancelled' : 'After the admission is checked'}</span>}
                </td>
                <td className="px-2 py-3 text-slate-300"><ChevronRight className="h-4 w-4" /></td>
              </tr>
            );
          })}
        </PhdTable>
      )}
    </div>
  );
}
