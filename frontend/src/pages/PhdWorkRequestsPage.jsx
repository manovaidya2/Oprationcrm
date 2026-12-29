import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, ChevronRight, ClipboardCheck, ClipboardList, Fingerprint, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { phdTeamApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { PHD_MAKE_TIMELINE, PHD_REPORT_STAGE, PHD_WORK_STAGE, phdDate, phdOrcidMissing, phdPhaseText, phdStatus, phdWorkCameBack, rupee } from '@/lib/phd';
import PhdTeamScholar from '@/components/phd/PhdTeamScholar';
import { PhdEmpty, PhdFilters, PhdLoading, PhdNameCell, PhdOrcidCell, PhdPageHead, PhdStatTiles, PhdTable, PhdTabs } from '@/components/phd/team/PhdListParts';

// Every scholar Research Work is asked for: taken with the admission, or applied for later by the centre.
// Research Work is apart from the admission: its fee is not in the admission fee, and it has its own timeline. A row opens the
// Research Work side of the scholar, where the coordinator checks the request: he fills an ORCID iD the centre left empty
// and makes its timeline (without these two the request cannot be sent on), then sends it to the PhD Accountant.
// embedded: shown as a tab of Admin's PhD page, which has the heading already.
export default function PhdWorkRequestsPage({ embedded = false }) {
  const { user } = useAuth();
  const coordinator = user?.role === 'PhdCoordinator';
  const [rows, setRows] = useState(null);   // null while the first load runs
  const [openId, setOpenId] = useState(null);
  const [making, setMaking] = useState(false);   // opened with "Make timeline": its form is open at once
  const [search, setSearch] = useState('');
  const [centre, setCentre] = useState('all');
  const [tab, setTab] = useState(coordinator ? 'check' : 'all');   // the coordinator's own work first

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    phdTeamApi.workRequests()
      .then(list => { if (alive) setRows(list || []); })
      .catch(e => { if (alive) { toast.error(e.message || 'Problem loading Research Work'); setRows(prev => prev || []); } });
    return () => { alive = false; };
  }, [tick]);
  useLiveRefresh(['phd'], load);

  if (openId) return <PhdTeamScholar scholarId={openId} area="work" backLabel="Research Work" make={making} onBack={() => { setOpenId(null); setMaking(false); load(); }} />;

  // the newest request on top
  const when = s => new Date(s.phdWork?.appliedAt || s.submittedAt || 0);
  const all = [...(rows || [])].sort((a, b) => when(b) - when(a));
  const later = s => s.phdWork?.appliedWith === 'later';
  // its timeline is made before the request is sent on
  const toMake = s => PHD_MAKE_TIMELINE.includes(s.status) && !s.workTimeline?.startDate;
  const live = s => s.status !== 'Cancelled';   // nothing is left to do on a cancelled admission
  const groups = {
    all, check: all.filter(s => live(s) && s.workStage === 'check'), orcid: all.filter(phdOrcidMissing), back: all.filter(s => live(s) && s.workStage === 'back'),
    sent: all.filter(s => live(s) && s.workStage === 'forwarded'), done: all.filter(s => live(s) && ['tf', 'verified'].includes(s.workStage)),
    fix: all.filter(s => live(s) && s.reports?.some(r => r.toFix)), reports: all.filter(s => s.reports?.length),
    make: all.filter(toMake), later: all.filter(later),
  };
  const centres = [...new Map(all.filter(s => s.center?._id).map(s => [s.center._id, s.center])).values()]
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const q = search.trim().toLowerCase();
  const filtered = groups[tab].filter(s => (centre === 'all' || s.center?._id === centre)
    && (!q || [s.name, s.phone, s.subject, s.center?.name, s.phdWork?.orcidId].some(v => String(v || '').toLowerCase().includes(q))));
  const filtering = q || centre !== 'all';

  const tiles = [
    { label: 'To check',           caption: 'Waiting for the PhD Coordinator', icon: ClipboardCheck, tone: 'bg-teal-50 text-teal-700',    value: groups.check.length },
    { label: 'ORCID iD to fill',   caption: 'Cannot be sent on without it',   icon: Fingerprint,   tone: 'bg-amber-50 text-amber-700',   value: groups.orcid.length },
    { label: 'Sent back',          caption: 'With the centre to correct',     icon: Undo2,         tone: 'bg-rose-50 text-rose-700',     value: groups.back.length },
    { label: 'Timeline to make',   caption: 'Research Work timeline not made',     icon: CalendarClock, tone: 'bg-violet-50 text-violet-700', value: groups.make.length },
  ];
  const tabs = [
    { key: 'check',     label: 'To check',           count: groups.check.length },
    { key: 'orcid',     label: 'ORCID iD to fill',   count: groups.orcid.length },
    { key: 'back',      label: 'Sent back',          count: groups.back.length },
    { key: 'sent',      label: 'With PhD Accountant', count: groups.sent.length },
    { key: 'done',      label: coordinator ? 'Verified' : 'With TF Panel', count: groups.done.length },
    { key: 'fix',       label: 'Report payment rejected', count: groups.fix.length },
    { key: 'reports',   label: 'Shodhganga and periodic report', count: groups.reports.length },
    { key: 'all',       label: 'All requests',       count: groups.all.length },
    { key: 'make',      label: 'Timeline to make',   count: groups.make.length },
    { key: 'later',     label: 'Applied later',      count: groups.later.length },
  ];

  return (
    <div className="space-y-5">
      <PhdPageHead title="Research Work" embedded={embedded}
        about="Every Research Work request from the centres: asked with the admission or applied for later. It has its own charge and its own timeline, apart from the admission." />

      <PhdStatTiles tiles={tiles} loading={!rows} />

      <div className="flex flex-col gap-3">
        <PhdTabs work label="Research Work requests by when they were asked" tabs={tabs} value={tab} onChange={setTab} loading={!rows} />
        <PhdFilters search={search} onSearch={setSearch} label="Search Research Work" placeholder="Search by scholar, centre or ORCID iD…"
          centres={centres} centre={centre} onCentre={setCentre} />
      </div>

      {!rows ? <PhdLoading /> : filtered.length === 0 ? (
        <PhdEmpty icon={ClipboardList} title={filtering ? 'No results found' : all.length === 0 ? 'No Research Work request yet' : 'No request in this tab'}
          about={filtering ? 'Change the search or the centre' : all.length === 0 ? 'A scholar shows here when the centre asks for Research Work, with the admission or later' : 'Look in the other tabs'} />
      ) : (
        <PhdTable heads={[{ label: 'Scholar and centre' }, { label: 'Asked on' }, { label: 'ORCID iD' }, { label: 'Charge', right: true }, { label: 'Request' }, { label: 'Admission' }, { label: 'Timeline' }, { label: '' }]}>
          {filtered.map(s => {
            const st = phdStatus(s.status);
            const stage = live(s) ? PHD_WORK_STAGE[s.workStage] : null;
            return (
              <tr key={s._id} onClick={() => setOpenId(s._id)} className="cursor-pointer border-b border-slate-100 align-top last:border-0 hover:bg-teal-50/40">
                <PhdNameCell scholar={s} onOpen={setOpenId} line={s.subject ? `PhD in ${s.subject}` : ''} />
                <td className="px-4 py-3">
                  <div className="whitespace-nowrap text-slate-800">{phdDate(s.phdWork?.appliedAt || s.submittedAt)}</div>
                  <div className={`whitespace-nowrap text-xs font-medium ${later(s) ? 'text-amber-700' : 'text-slate-500'}`}>{later(s) ? 'Applied later' : 'With the admission'}</div>
                </td>
                <PhdOrcidCell scholar={s} onFill={coordinator && phdOrcidMissing(s) ? setOpenId : undefined} />
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  <div className="font-semibold tabular-nums text-slate-900">{rupee(s.phdWork?.fee)}</div>
                  <div className={`text-xs tabular-nums ${s.fees?.work?.paid > 0 ? 'text-slate-600' : 'text-amber-700'}`}>{s.fees?.work?.paid > 0 ? `${rupee(s.fees.work.paid)} paid` : 'No payment'}</div>
                </td>
                <td className="px-4 py-3">{stage ? <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${stage.color}`}>{stage.label}</span> : <span className="text-xs text-slate-400">—</span>}
                  {live(s) && phdWorkCameBack(s) && <div className="mt-1 whitespace-nowrap text-xs font-medium text-rose-700">{coordinator ? 'Came back to you' : 'Came back'}</div>}
                  {s.reports?.map(r => <div key={r.names} className={`mt-1 text-xs ${r.toFix ? 'font-medium text-rose-700' : 'text-slate-600'}`}>{r.names}: {r.toFix ? 'payment rejected' : PHD_REPORT_STAGE[r.stage].label}</div>)}</td>
                <td className="px-4 py-3"><span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span></td>
                <td className="px-4 py-3">
                  {s.workTimeline?.startDate ? <span className="whitespace-nowrap rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-semibold text-violet-800">{phdPhaseText(s.workTimeline, s.workTimelineNow)}</span>
                    : toMake(s) ? (coordinator
                      ? <button type="button" onClick={e => { e.stopPropagation(); setMaking(true); setOpenId(s._id); }} className="whitespace-nowrap rounded-lg bg-violet-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-1">Make timeline</button>
                      : <span className="whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">To make</span>)
                    : <span className="text-xs text-slate-500">{s.status === 'Cancelled' ? 'Admission cancelled' : 'Admission is with the centre'}</span>}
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
