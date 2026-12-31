import { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import { phdTeamApi } from '@/lib/api';
import { refreshNavCounts } from '@/lib/navCounts';
import { useLiveRefresh } from '@/lib/realtime';
import { phdDate, phdShortTime, phdVerifyLines } from '@/lib/phd';
import { PhdAskVerifyDialog } from '@/components/phd/requests/PhdAskVerifyDialog';
import { PhdDeliverableDialog } from '@/components/phd/team/PhdDeliverableDialog';
import { PhdEmpty, PhdFilters, PhdLoading, PhdNameCell, PhdPageHead, PhdTable, PhdTabs } from '@/components/phd/team/PhdListParts';

const TABS = [
  { key: 'todo',  label: 'To verify',     empty: ['Nothing is waiting for verification', 'It shows here when PhD Inventory sends a document to you, or the PhD Coordinator requests a soft copy'] },
  { key: 'later', label: 'Not ready yet', empty: ['Nothing is in this tab', 'A soft copy request of the PhD Coordinator is here while the document is not made or not filled yet'] },
  { key: 'done',  label: 'Verified',      empty: ['Nothing is verified yet', 'A document shows here after you verify it'] },
];
const first = l => Math.min(...l.from.map(f => +new Date(f.at)));

// The PhD Accountant's Deliverable Soft Copy Verification: every letter and marksheet PhD Inventory sent for verification, and every
// deliverable the PhD Coordinator requested. A line opens it: the accountant reads it, corrects a letter if needed and verifies it. Only
// then can the one who asked open it. "To verify" has the oldest request first; what changed after its verification comes back here.
export default function PhdVerificationPage() {
  const [rows, setRows] = useState(null);   // null while the first load runs
  const [tab, setTab] = useState('todo');
  const [search, setSearch] = useState('');
  const [centre, setCentre] = useState('all');
  const [open, setOpen] = useState(null);   // { id, key } of the document that is open

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    phdTeamApi.inventory()
      .then(list => { if (alive) setRows(list || []); })
      .catch(e => { if (alive) { toast.error(e.message || 'Problem loading the documents'); setRows(prev => prev || []); } });
    return () => { alive = false; };
  }, [tick]);
  useLiveRefresh(['phd'], load);

  if (!rows) return <PhdLoading />;
  const lines = phdVerifyLines(rows);
  const groups = Object.fromEntries(TABS.map(t => [t.key, lines.filter(l => l.place === t.key)
    .sort((a, b) => (t.key === 'done' ? new Date(b.verifiedAt) - new Date(a.verifiedAt) : first(a) - first(b)))]));
  const centres = [...new Map(lines.filter(l => l.student.center?._id).map(l => [l.student.center._id, l.student.center])).values()]
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const q = search.trim().toLowerCase();
  const filtered = groups[tab].filter(({ student: s, name }) => (centre === 'all' || s.center?._id === centre)
    && (!q || [s.name, s.phone, s.subject, s.enrollmentNumber, s.center?.name, name].some(v => String(v || '').toLowerCase().includes(q))));
  const filtering = q || centre !== 'all';
  const opened = open && rows.find(s => s._id === open.id);
  const changed = fresh => {
    setRows(prev => prev.map(s => (s._id === fresh._id ? { ...s, demands: fresh.demands, deliverables: fresh.deliverables, entranceResult: fresh.entranceResult, researchTopic: fresh.researchTopic, coordinatorRequests: fresh.coordinatorRequests } : s)));
    refreshNavCounts();
  };
  const todo = tab === 'todo', done = tab === 'done';
  const { empty } = TABS.find(t => t.key === tab);
  // a document with its own window, or a line added for the student; the marksheet and the letters need the entrance result first
  const result = opened?.entranceResult;
  const letter = open && result?.checks?.[open.key] && !(open.key === 'course_work_marksheet' && !result.courseMarks) && !(open.key === 'course_work_certificate' && !result.certificate);

  return (
    <div className="space-y-5">
      <PhdPageHead title="Deliverable Soft Copy Verification" about="What PhD Inventory sent to you and the soft copies the PhD Coordinator requested. Open one, correct it if needed, then verify it. They can open it only after that." />

      <div className="flex flex-col gap-3">
        <PhdTabs label="Deliverable verification" value={tab} onChange={setTab}
          tabs={TABS.map(t => ({ ...t, count: groups[t.key].length }))} />
        <PhdFilters search={search} onSearch={setSearch} label="Search the documents" placeholder="Search by student, document, enrollment number or centre…"
          centres={centres} centre={centre} onCentre={setCentre} />
      </div>

      {filtered.length === 0 ? (
        <PhdEmpty icon={BadgeCheck} title={filtering ? 'No results found' : empty[0]} about={filtering ? 'Change the search or the centre' : empty[1]} />
      ) : (
        <PhdTable minWidth="min-w-[820px]" heads={[{ label: 'Student and centre' }, { label: 'Document' }, { label: 'Asked by' }, { label: done ? 'Verified' : 'Status' }, { label: '' }]}>
          {filtered.map(({ student: s, key, name, ask, from, changed, verifiedAt, verifiedBy }) => {
            const show = () => setOpen({ id: s._id, key });
            return (
              <tr key={`${s._id}:${key}`} onClick={show} className="cursor-pointer border-b border-slate-100 align-top last:border-0 hover:bg-teal-50/40">
                <PhdNameCell scholar={s} onOpen={show} line={[s.subject && `PhD in ${s.subject}`, s.enrollmentNumber].filter(Boolean).join(' · ')} />
                <td className="px-4 py-3 text-sm font-semibold text-slate-900">{name}</td>
                <td className="px-4 py-3 text-sm text-slate-800">{from.map(f => <div key={f.who} className="leading-5">{f.who}<div className="text-xs text-slate-500">{[f.by, phdDate(f.at)].filter(Boolean).join(', ')}</div></div>)}</td>
                <td className="px-4 py-3 text-sm text-slate-800">
                  {done ? phdDate(verifiedAt) : todo
                    ? <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${changed ? 'bg-orange-100 text-orange-800' : 'bg-amber-100 text-amber-800'}`}>{changed ? 'Changed: verify again' : 'To verify'}</span>
                    : <span className="block max-w-72 text-xs text-slate-600">{ask.left}</span>}
                  {done && verifiedBy && <div className="text-xs text-slate-500">by {verifiedBy}</div>}
                  {done && ask?.sentAt && <div className="mt-0.5 text-xs font-medium text-teal-800">Sent to the centre by the PhD Coordinator, {phdShortTime(ask.sentAt)}</div>}
                </td>
                <td className="px-4 py-3 text-right">
                  <span className={`inline-flex h-8 items-center whitespace-nowrap rounded-lg px-3 text-xs font-semibold ${todo ? 'bg-teal-700 text-white' : 'border border-slate-300 text-slate-800'}`}>{todo ? 'Review' : 'Open'}<ChevronRight className="ml-1 h-3.5 w-3.5" /></span>
                </td>
              </tr>
            );
          })}
        </PhdTable>
      )}

      {opened && !letter && <PhdAskVerifyDialog key={`${open.id}:${open.key}`} student={opened} itemKey={open.key} onClose={() => setOpen(null)} onChanged={changed} />}
      {opened && letter && (
        <PhdDeliverableDialog key={`${open.id}:${open.key}`} student={opened} itemKey={open.key} canAct={false} canEditLetter onClose={() => setOpen(null)} onChanged={changed} />
      )}
    </div>
  );
}
