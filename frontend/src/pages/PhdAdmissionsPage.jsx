import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, BookOpen, ClipboardCheck, Clock, Inbox, Undo2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { phdTeamApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { phdDate, phdDaysSince, rupee } from '@/lib/phd';
import PhdTeamScholar from '@/components/phd/PhdTeamScholar';
import { PhdEmpty, PhdFilters, PhdLoading, PhdNameCell, PhdPageHead, PhdStatTiles, PhdTable, PhdTabs } from '@/components/phd/team/PhdListParts';

const waitingText = days => (days <= 0 ? 'Came today' : `Waiting ${days} day${days === 1 ? '' : 's'}`);

// PhD Admissions: the requests that wait at the coordinator's desk. "To check" are the new ones the centres submitted;
// "Sent back" are with the centre for correction. Once a request is checked and sent to the PhD Accountant it leaves
// this page and is listed in PhD Students.
// embedded: shown as a tab of Admin's PhD page, which has the heading already.
export default function PhdAdmissionsPage({ embedded = false }) {
  const { user } = useAuth();
  const coordinator = user?.role === 'PhdCoordinator';
  const [rows, setRows] = useState(null);   // null while the first load runs
  const [openId, setOpenId] = useState(null);
  const [tab, setTab] = useState('check');
  const [search, setSearch] = useState('');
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

  if (openId) return <PhdTeamScholar scholarId={openId} backLabel="PhD Admissions" onBack={() => { setOpenId(null); load(); }} />;

  const all = rows || [];
  // the oldest first: the one waiting longest is on top
  const byAge = (a, b) => new Date(a.sentAt || a.submittedAt || 0) - new Date(b.sentAt || b.submittedAt || 0);
  const toCheck = all.filter(s => s.status === 'Submitted').sort(byAge);
  const sentBack = all.filter(s => s.status === 'Changes_Requested').sort(byAge);
  const sentOn = all.filter(s => !['Submitted', 'Changes_Requested', 'Cancelled'].includes(s.status)).length;   // the count PhD Students shows
  const list = tab === 'check' ? toCheck : sentBack;
  const centres = [...new Map([...toCheck, ...sentBack].filter(s => s.center?._id).map(s => [s.center._id, s.center])).values()]
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const q = search.trim().toLowerCase();
  const filtered = list.filter(s => (centre === 'all' || s.center?._id === centre)
    && (!q || [s.name, s.phone, s.subject, s.universityName, s.center?.name].some(v => String(v || '').toLowerCase().includes(q))));
  const filtering = q || centre !== 'all';

  const tiles = [
    { label: 'New to check',         caption: 'Submitted by the centres',            icon: Inbox,          tone: 'bg-teal-50 text-teal-700',     value: toCheck.length },
    { label: 'Waiting 2 days or more', caption: 'Check these first',                 icon: Clock,          tone: 'bg-amber-50 text-amber-700',   value: toCheck.filter(s => phdDaysSince(s.sentAt) >= 2).length },
    { label: 'With Research Work',        caption: 'New requests that ask for Research Work',  icon: BookOpen,       tone: 'bg-indigo-50 text-indigo-700', value: toCheck.filter(s => s.phdWork?.selected).length },
    { label: 'Sent back to centre',  caption: 'Centre has to correct',               icon: Undo2,          tone: 'bg-orange-50 text-orange-700', value: sentBack.length },
  ];

  return (
    <div className="space-y-5">
      <PhdPageHead title="PhD Admissions" embedded={embedded}
        about="New PhD requests from the centres. Open a request, check it, make its timeline and send it to the PhD Accountant: after that it is listed in PhD Students." />

      <PhdStatTiles tiles={tiles} loading={!rows} />

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PhdTabs label="PhD requests" value={tab} onChange={setTab} loading={!rows}
            tabs={[{ key: 'check', label: 'To check', count: toCheck.length }, { key: 'back', label: 'Sent back to centre', count: sentBack.length }]} />
          {rows && sentOn > 0 && (
            <Link to={embedded ? '/phd/students' : '/phd-students'} className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:text-teal-900 hover:underline">
              {sentOn} already sent on: see PhD Students<ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
        <PhdFilters search={search} onSearch={setSearch} label="Search PhD requests" placeholder="Search by scholar, phone, subject or centre…"
          centres={centres} centre={centre} onCentre={setCentre} />
      </div>

      {!rows ? <PhdLoading /> : filtered.length === 0 ? (
        <PhdEmpty icon={tab === 'check' ? ClipboardCheck : Undo2}
          title={filtering ? 'No results found' : tab === 'check' ? 'No new request to check' : 'Nothing is with a centre for correction'}
          about={filtering ? 'Change the search or the centre' : tab === 'check' ? 'A PhD admission shows here when a centre submits it' : 'A request you send back shows here until the centre sends it again'} />
      ) : (
        <PhdTable heads={[{ label: 'Scholar and centre' }, { label: 'PhD' }, { label: 'Admission fee', right: true }, { label: 'Research Work' }, ...(tab === 'check' ? [{ label: 'Timeline' }] : []), { label: tab === 'check' ? 'Came to you' : 'What to correct' }, { label: '' }]}>
          {filtered.map(s => {
            const fees = s.fees || {};
            const days = phdDaysSince(s.sentAt);
            return (
              <tr key={s._id} onClick={() => setOpenId(s._id)} className="cursor-pointer border-b border-slate-100 align-top last:border-0 hover:bg-teal-50/40">
                <PhdNameCell scholar={s} onOpen={setOpenId} line={s.phone} />
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900">{s.subject || '—'}</div>
                  <div className="text-xs text-slate-500">{[s.universityName, s.session].filter(Boolean).join(' · ')}</div>
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  <div className="font-semibold tabular-nums text-slate-900">{rupee(fees.total)}</div>
                  <div className={`text-xs tabular-nums ${fees.paid > 0 ? 'text-slate-600' : 'text-amber-700'}`}>{fees.paid > 0 ? `${rupee(fees.paid)} paid` : 'No payment'}</div>
                </td>
                <td className="max-w-64 px-4 py-3">
                  {s.phdWork?.selected ? (
                    <span className="whitespace-nowrap rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-700">Applied · {rupee(s.phdWork.fee)}</span>
                  ) : <span className="text-xs text-slate-400">Not taken</span>}
                </td>
                {tab === 'check' && (
                  <td className="px-4 py-3">
                    {s.timeline?.startDate
                      ? <span className="whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">Made</span>
                      : <span className="whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">To make</span>}
                  </td>
                )}
                <td className="max-w-72 px-4 py-3">
                  {tab === 'check' ? (
                    <>
                      <div className="whitespace-nowrap text-slate-800">{phdDate(s.sentAt || s.submittedAt)}</div>
                      <div className={`text-xs font-medium ${days >= 2 ? 'text-amber-700' : 'text-slate-500'}`}>{waitingText(days)}</div>
                      {s.sentAgain && <div className="mt-1 text-xs font-medium text-indigo-700">Sent again after correction</div>}
                    </>
                  ) : <div className="line-clamp-3 text-sm text-orange-800" title={s.changesRequested}>{s.changesRequested || '—'}</div>}
                </td>
                <td className="px-4 py-3 text-right">
                  <button type="button" onClick={e => { e.stopPropagation(); setOpenId(s._id); }}
                    className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${tab === 'check' && coordinator ? 'bg-teal-700 text-white hover:bg-teal-800' : 'border border-slate-300 text-slate-800 hover:bg-slate-50'}`}>
                    {tab === 'check' && coordinator ? 'Check' : 'Open'}
                  </button>
                </td>
              </tr>
            );
          })}
        </PhdTable>
      )}
    </div>
  );
}
