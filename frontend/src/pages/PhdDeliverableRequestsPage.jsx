import { useCallback, useEffect, useState } from 'react';
import { PackageCheck } from 'lucide-react';
import { toast } from 'sonner';
import { phdAskApi } from '@/lib/api';
import { refreshNavCounts } from '@/lib/navCounts';
import { useLiveRefresh } from '@/lib/realtime';
import PhdTeamScholar from '@/components/phd/PhdTeamScholar';
import { PhdAskRow } from '@/components/phd/requests/PhdAskRow';
import { PhdEmpty, PhdFilters, PhdLoading, PhdPageHead, PhdTabs } from '@/components/phd/team/PhdListParts';

const TABS = [
  { key: 'verified', label: 'Ready to download',  empty: ['Nothing is ready yet', 'What you request shows here when the PhD Accountant verifies it'] },
  { key: 'waiting',  label: 'With PhD Accountant', empty: ['Nothing is with the PhD Accountant', 'Open a student and press Request in Deliverables'] },
  { key: 'all',      label: 'All requests',       empty: ['No request yet', 'Open a student and press Request in Deliverables'] },
];

// The PhD Coordinator's Deliverable Requests: the deliverables asked for from the PhD Accountant, by student. What is
// verified is downloaded here, or on the page of the student.
export default function PhdDeliverableRequestsPage() {
  const [rows, setRows] = useState(null);   // null while the first load runs
  const [picked, setTab] = useState('');    // until a tab is chosen: the first one with something in it
  const [search, setSearch] = useState('');
  const [centre, setCentre] = useState('all');
  const [openId, setOpenId] = useState(null);   // the student that is open
  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    phdAskApi.list()
      .then(list => {
        if (!alive) return;
        setRows(list || []);
        // looked at now: the badge in the menu goes; "New" stays on the lines until the page is opened again
        if ((list || []).some(s => s.deliverables.some(i => i.request?.isNew))) phdAskApi.seen().then(refreshNavCounts).catch(() => {});
      })
      .catch(e => { if (alive) { toast.error(e.message || 'Problem loading the requests'); setRows(prev => prev || []); } });
    return () => { alive = false; };
  }, [tick]);
  useLiveRefresh(['phd'], load);

  if (openId) return <PhdTeamScholar scholarId={openId} section="deliverables" backLabel="Deliverable Requests" onBack={() => { setOpenId(null); load(); }} />;
  if (!rows) return <PhdLoading />;
  const q = search.trim().toLowerCase();
  const students = rows.filter(s => centre === 'all' || s.center?._id === centre).map(student => {
    const mine = [student.name, student.phone, student.enrollmentNumber, student.center?.name].some(v => String(v || '').toLowerCase().includes(q));
    const lines = student.deliverables.filter(item => item.request && (mine || item.name.toLowerCase().includes(q)));
    return { student, lines };
  });
  const inTab = (key, item) => key === 'all' || item.request.state === key;
  const tabs = TABS.map(t => ({ ...t, count: students.reduce((n, s) => n + s.lines.filter(l => inTab(t.key, l)).length, 0) }));
  const tab = tabs.find(t => t.key === picked) || tabs.find(t => t.count) || tabs[2];
  const shown = students.map(s => ({ ...s, lines: s.lines.filter(l => inTab(tab.key, l)) })).filter(s => s.lines.length);
  const centres = [...new Map(rows.filter(s => s.center?._id).map(s => [s.center._id, s.center])).values()].sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const filtering = q || centre !== 'all';
  return (
    <div className="space-y-5">
      <PhdPageHead title="Deliverable Requests" about="The deliverables you requested from the PhD Accountant. Download each one after it is verified." />
      <div className="flex flex-col gap-3">
        <PhdTabs label="Requests by where they are" tabs={tabs} value={tab.key} onChange={setTab} />
        <PhdFilters search={search} onSearch={setSearch} label="Search the requests" placeholder="Search by student, centre or document…" centres={centres} centre={centre} onCentre={setCentre} />
      </div>
      {shown.length === 0 ? <PhdEmpty icon={PackageCheck} title={filtering ? 'No results found' : tab.empty[0]} about={filtering ? 'Change the search or the centre' : tab.empty[1]} /> : shown.map(({ student: s, lines }) => (
        <section key={s._id} aria-label={s.name} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-200 bg-slate-50 px-5 py-3">
            <div className="min-w-0">
              <button type="button" onClick={() => setOpenId(s._id)}
                className="text-left text-base font-semibold text-slate-900 hover:text-teal-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600">{s.name}</button>
              <p className="text-xs text-slate-600">{[[s.center?.name, s.center?.city].filter(Boolean).join(', '), s.subject && `PhD in ${s.subject}`, s.enrollmentNumber].filter(Boolean).join(' · ')}</p>
            </div>
            <span className="text-xs font-semibold tabular-nums text-slate-600">{lines.length} request{lines.length === 1 ? '' : 's'}</span>
          </div>
          <ul className="divide-y divide-slate-100">
            {lines.map(item => <PhdAskRow key={item._id} scholar={s} item={item} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}
