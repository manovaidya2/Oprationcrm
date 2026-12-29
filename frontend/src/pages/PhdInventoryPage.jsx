import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronRight, PackageCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { phdTeamApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { phdItemsCount, phdStatus } from '@/lib/phd';
import { PhdInventoryStudent } from '@/components/phd/team/PhdInventoryStudent';
import { PhdItemsProgress } from '@/components/phd/team/PhdItemLists';
import { PhdEmpty, PhdFilters, PhdLoading, PhdNameCell, PhdPageHead, PhdTable, PhdTabs } from '@/components/phd/team/PhdListParts';

// the names added for single students in a list (not the fixed ones), the most used first
function namesUsed(rows, list) {
  const used = new Map();
  rows.forEach(s => (s[list] || []).filter(i => !i.fixed).forEach(i => {
    const key = i.name.toLowerCase();
    used.set(key, { name: used.get(key)?.name || i.name, n: (used.get(key)?.n || 0) + 1 });
  }));
  return [...used.values()].sort((a, b) => b.n - a.n).map(x => x.name);
}
const pending = (s, list) => { const { done, total } = phdItemsCount(s[list]); return total > done; };
const left = (s, list) => (s[list] || []).filter(i => !i.done).map(i => i.name).join(', ');

// PhD Inventory: for every PhD student the demands (what we take) and the deliverables (what we give). A row opens the
// student's two lists (?student=id, so the student's own page can open them too). The PhD Inventory login keeps them; Admin and the PhD
// Accountant look.
// embedded: shown as a tab of Admin's PhD page, which has the heading already.
export default function PhdInventoryPage({ embedded = false }) {
  const { user } = useAuth();
  const canAct = user?.role === 'PhdInventory';
  const [params, setParams] = useSearchParams();
  const openId = params.get('student');
  const [rows, setRows] = useState(null);   // null while the first load runs
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [centre, setCentre] = useState('all');

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    phdTeamApi.inventory()
      .then(list => { if (alive) setRows(list || []); })
      .catch(e => { if (alive) { toast.error(e.message || 'Problem loading PhD Inventory'); setRows(prev => prev || []); } });
    return () => { alive = false; };
  }, [tick]);
  useLiveRefresh(['phd'], load);

  const all = rows || [];
  const openStudent = id => setParams({ student: id });
  if (!rows) return <PhdLoading />;
  const opened = openId && all.find(s => s._id === openId);
  if (opened) {
    return (
      <PhdInventoryStudent key={openId} student={opened} canEditLetter={user?.role === 'PhdAccountant'} canAct={canAct} onBack={() => setParams({})}
        suggestions={{ demands: namesUsed(all, 'demands'), deliverables: namesUsed(all, 'deliverables') }}
        onChanged={fresh => setRows(prev => prev.map(s => (s._id === fresh._id ? { ...s, demands: fresh.demands, deliverables: fresh.deliverables, entranceResult: fresh.entranceResult, researchTopic: fresh.researchTopic, coordinatorRequests: fresh.coordinatorRequests } : s)))} />
    );
  }

  const groups = {
    all,
    demands: all.filter(s => pending(s, 'demands')),
    deliverables: all.filter(s => pending(s, 'deliverables')),
  };
  const centres = [...new Map(all.filter(s => s.center?._id).map(s => [s.center._id, s.center])).values()]
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const q = search.trim().toLowerCase();
  const filtered = groups[tab].filter(s => (centre === 'all' || s.center?._id === centre)
    && (!q || [s.name, s.phone, s.subject, s.enrollmentNumber, s.center?.name].some(v => String(v || '').toLowerCase().includes(q))));
  const filtering = q || centre !== 'all';
  const tabs = [
    { key: 'all',          label: 'All students',         count: groups.all.length },
    { key: 'demands',      label: 'Demands pending',      count: groups.demands.length },
    { key: 'deliverables', label: 'Deliverables pending', count: groups.deliverables.length },
  ];

  return (
    <div className="space-y-5">
      <PhdPageHead title="PhD Inventory" embedded={embedded}
        about="Demands: what we take from the student. Deliverables: what we send to the student. Open a student to see their items and letters." />

      <div className="flex flex-col gap-3">
        <PhdTabs label="PhD Inventory" tabs={tabs} value={tab} onChange={setTab} />
        <PhdFilters search={search} onSearch={setSearch} label="Search PhD Inventory" placeholder="Search by student, phone, enrollment number or centre…"
          centres={centres} centre={centre} onCentre={setCentre} />
      </div>

      {filtered.length === 0 ? (
        <PhdEmpty icon={PackageCheck} title={filtering ? 'No results found' : all.length === 0 ? 'No PhD student yet' : 'No student in this tab'}
          about={filtering ? 'Change the search or the centre' : all.length === 0 ? 'A student shows here when the request is checked and sent to the PhD Accountant' : 'Look in the other tabs'} />
      ) : (
        <PhdTable heads={[{ label: 'Student and centre' }, { label: 'Stage' }, { label: 'Demands' }, { label: 'Deliverables' }, { label: '' }]}>
          {filtered.map(s => {
            const st = phdStatus(s.status);
            return (
              <tr key={s._id} onClick={() => openStudent(s._id)} className="cursor-pointer border-b border-slate-100 align-top last:border-0 hover:bg-teal-50/40">
                <PhdNameCell scholar={s} onOpen={openStudent} line={s.subject ? `PhD in ${s.subject}` : ''} />
                <td className="px-4 py-3"><span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span></td>
                {['demands', 'deliverables'].map(list => (
                  <td key={list} className="w-72 px-4 py-3">
                    <PhdItemsProgress list={list} items={s[list]} className="max-w-48" />
                    {pending(s, list) && <div className="mt-1.5 line-clamp-2 text-xs text-slate-500" title={left(s, list)}>Left: {left(s, list)}</div>}
                  </td>
                ))}
                <td className="px-2 py-3 text-slate-300"><ChevronRight className="h-4 w-4" /></td>
              </tr>
            );
          })}
        </PhdTable>
      )}
    </div>
  );
}
