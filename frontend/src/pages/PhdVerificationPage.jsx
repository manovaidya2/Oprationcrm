import { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import { phdTeamApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { phdCheckLines, phdCheckWaiting, phdDate } from '@/lib/phd';
import { PhdDeliverableDialog } from '@/components/phd/team/PhdDeliverableDialog';
import { PhdEmpty, PhdFilters, PhdLoading, PhdNameCell, PhdPageHead, PhdTable, PhdTabs } from '@/components/phd/team/PhdListParts';

// The PhD Accountant's Deliverable Verification: every letter and marksheet the PhD Coordinator sent for verification.
// A line opens the document: the accountant reads it, corrects it if needed and verifies it. Only then can the
// coordinator open it. "To verify" has the oldest request first; a document changed after its verification comes back here.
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
  const lines = phdCheckLines(rows);
  const groups = {
    todo: lines.filter(l => phdCheckWaiting(l.check)).sort((a, b) => new Date(a.check.requestedAt) - new Date(b.check.requestedAt)),
    done: lines.filter(l => l.check.state === 'verified').sort((a, b) => new Date(b.check.verifiedAt) - new Date(a.check.verifiedAt)),
  };
  const centres = [...new Map(lines.filter(l => l.student.center?._id).map(l => [l.student.center._id, l.student.center])).values()]
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const q = search.trim().toLowerCase();
  const filtered = groups[tab].filter(({ student: s, name }) => (centre === 'all' || s.center?._id === centre)
    && (!q || [s.name, s.phone, s.subject, s.enrollmentNumber, s.center?.name, name].some(v => String(v || '').toLowerCase().includes(q))));
  const filtering = q || centre !== 'all';
  const opened = open && rows.find(s => s._id === open.id);
  const todo = tab === 'todo';

  return (
    <div className="space-y-5">
      <PhdPageHead title="Deliverable Verification" about="Letters and marksheets the PhD Coordinator sent to you. Open one, correct it if needed, then verify it. The coordinator can open it only after that." />

      <div className="flex flex-col gap-3">
        <PhdTabs label="Deliverable verification" value={tab} onChange={setTab}
          tabs={[{ key: 'todo', label: 'To verify', count: groups.todo.length }, { key: 'done', label: 'Verified', count: groups.done.length }]} />
        <PhdFilters search={search} onSearch={setSearch} label="Search the documents" placeholder="Search by student, document, enrollment number or centre…"
          centres={centres} centre={centre} onCentre={setCentre} />
      </div>

      {filtered.length === 0 ? (
        <PhdEmpty icon={BadgeCheck} title={filtering ? 'No results found' : todo ? 'Nothing is waiting for verification' : 'Nothing is verified yet'}
          about={filtering ? 'Change the search or the centre' : todo ? 'A document shows here when the PhD Coordinator sends it to you' : 'A document shows here after you verify it'} />
      ) : (
        <PhdTable minWidth="min-w-[820px]" heads={[{ label: 'Student and centre' }, { label: 'Document' }, { label: 'Sent for verification' }, { label: todo ? 'Status' : 'Verified' }, { label: '' }]}>
          {filtered.map(({ student: s, key, name, check }) => {
            const show = () => setOpen({ id: s._id, key });
            return (
              <tr key={`${s._id}:${key}`} onClick={show} className="cursor-pointer border-b border-slate-100 align-top last:border-0 hover:bg-teal-50/40">
                <PhdNameCell scholar={s} onOpen={show} line={[s.subject && `PhD in ${s.subject}`, s.enrollmentNumber].filter(Boolean).join(' · ')} />
                <td className="px-4 py-3 text-sm font-semibold text-slate-900">{name}</td>
                <td className="px-4 py-3 text-sm text-slate-800">{phdDate(check.requestedAt)}{check.requestedByName && <div className="text-xs text-slate-500">by {check.requestedByName}</div>}</td>
                <td className="px-4 py-3 text-sm text-slate-800">
                  {todo
                    ? <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${check.state === 'changed' ? 'bg-orange-100 text-orange-800' : 'bg-amber-100 text-amber-800'}`}>{check.state === 'changed' ? 'Changed: verify again' : 'To verify'}</span>
                    : phdDate(check.verifiedAt)}
                  {!todo && check.verifiedByName && <div className="text-xs text-slate-500">by {check.verifiedByName}</div>}
                </td>
                <td className="px-4 py-3 text-right">
                  <span className={`inline-flex h-8 items-center whitespace-nowrap rounded-lg px-3 text-xs font-semibold ${todo ? 'bg-teal-700 text-white' : 'border border-slate-300 text-slate-800'}`}>{todo ? 'Review' : 'Open'}<ChevronRight className="ml-1 h-3.5 w-3.5" /></span>
                </td>
              </tr>
            );
          })}
        </PhdTable>
      )}

      {opened && (
        <PhdDeliverableDialog key={`${open.id}:${open.key}`} student={opened} itemKey={open.key} canAct={false} canEditLetter onClose={() => setOpen(null)}
          onChanged={fresh => setRows(prev => prev.map(s => (s._id === fresh._id ? { ...s, demands: fresh.demands, deliverables: fresh.deliverables, entranceResult: fresh.entranceResult, researchTopic: fresh.researchTopic } : s)))} />
      )}
    </div>
  );
}
