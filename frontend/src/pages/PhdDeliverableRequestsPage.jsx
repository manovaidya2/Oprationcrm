import { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, ChevronDown, ChevronRight, Download, MessageCircle, PackageCheck, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { phdAskApi } from '@/lib/api';
import { PHD_TIMELINE_STATUSES, phdAskPlace } from '@/lib/phd';
import { refreshNavCounts } from '@/lib/navCounts';
import { useLiveRefresh } from '@/lib/realtime';
import PhdTeamScholar from '@/components/phd/PhdTeamScholar';
import { PhdAskRow } from '@/components/phd/requests/PhdAskRow';
import { PhdAskSentDialog } from '@/components/phd/requests/PhdAskSentDialog';
import { PhdEmpty, PhdFilters, PhdLoading, PhdPageHead, PhdTabs } from '@/components/phd/team/PhdListParts';

// the tabs, in the order a request goes (phdAskPlace)
const TABS = [
  { key: 'waiting', label: 'With PhD Accountant', empty: ['Nothing is with the PhD Accountant', 'Open a student and press Request soft copy in Deliverables'] },
  { key: 'ready',   label: 'To send to centre',   empty: ['Nothing to send now', 'What the PhD Accountant verifies shows here. Download it, send it to the centre on WhatsApp and mark it.'] },
  { key: 'sent',    label: 'Completed',           empty: ['Nothing is completed yet', 'A request comes here when you mark it as sent to the centre'] },
  { key: 'all',     label: 'All requests',        empty: ['No soft copy is requested yet', 'Open a student and press Request soft copy in Deliverables'] },
];
// the way of a request of a soft copy, as a line on top of the page
const FLOW = [
  [Send, 'You request it', 'on the page of the student'],
  [BadgeCheck, 'PhD Accountant verifies', 'it comes to "To send to centre"'],
  [Download, 'You download it', 'and send it to the centre on WhatsApp'],
  [MessageCircle, 'You mark when you sent it', 'the request is completed'],
];

// The PhD Coordinator's PhD Deliverable Soft Copy page: the soft copies of deliverables asked for from the PhD Accountant, by student (the hard copy
// has a flow of its own, not here). What is
// verified is downloaded here (or on the page of the student), sent to the centre on WhatsApp, and marked as sent: completed.
export default function PhdDeliverableRequestsPage() {
  const [rows, setRows] = useState(null);   // null while the first load runs
  const [picked, setTab] = useState('');    // until a tab is chosen: the first one with something in it
  const [search, setSearch] = useState('');
  const [centre, setCentre] = useState('all');
  const [openId, setOpenId] = useState(null);   // the student that is open
  const [markAll, setMarkAll] = useState(null);   // { student, items }: several of a student are marked as sent together
  const [shownOf, setShownOf] = useState({});   // student _id → true: its soft copies are shown. Closed until its name is pressed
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

  if (openId) return <PhdTeamScholar scholarId={openId} section="deliverables" backLabel="PhD Deliverable Soft Copy" onBack={() => { setOpenId(null); load(); }} />;
  if (!rows) return <PhdLoading />;
  const q = search.trim().toLowerCase();
  const students = rows.filter(s => centre === 'all' || s.center?._id === centre).map(student => {
    const mine = [student.name, student.phone, student.enrollmentNumber, student.center?.name].some(v => String(v || '').toLowerCase().includes(q));
    const lines = student.deliverables.filter(item => item.request && (mine || item.name.toLowerCase().includes(q)));
    return { student, lines };
  });
  const inTab = (key, item) => key === 'all' || phdAskPlace(item.request) === key;
  const tabs = TABS.map(t => ({ ...t, count: students.reduce((n, s) => n + s.lines.filter(l => inTab(t.key, l)).length, 0) }));
  const tab = tabs.find(t => t.key === picked) || tabs.find(t => t.key === 'ready' && t.count) || tabs.find(t => t.count) || tabs[3];   // first what is to be done
  const shown = students.map(s => ({ ...s, lines: s.lines.filter(l => inTab(tab.key, l)) })).filter(s => s.lines.length);
  const centres = [...new Map(rows.filter(s => s.center?._id).map(s => [s.center._id, s.center])).values()].sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const filtering = q || centre !== 'all';
  return (
    <div className="space-y-5">
      <PhdPageHead title="PhD Deliverable Soft Copy" about="The soft copies of deliverables you requested from the PhD Accountant, and what you sent to the centre." />
      <ol aria-label="How a request goes" className="flex flex-wrap items-stretch gap-x-1 gap-y-2 rounded-2xl border border-slate-200 bg-white px-4 py-3">
        {FLOW.map((step, i) => {
          const [Icon, title, about] = step;
          return (
          <li key={title} className="flex min-w-0 flex-1 basis-52 items-center gap-1">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-800"><Icon aria-hidden="true" className="h-4 w-4" /></span>
            <span className="min-w-0 flex-1 pl-1.5"><span className="block text-sm font-semibold text-slate-900">{i + 1}. {title}</span><span className="block text-xs text-slate-600">{about}</span></span>
            {i < FLOW.length - 1 && <ChevronRight aria-hidden="true" className="hidden h-4 w-4 shrink-0 text-slate-300 lg:block" />}
          </li>
          );
        })}
      </ol>
      <div className="flex flex-col gap-3">
        <PhdTabs label="Soft copy requests by where they are" tabs={tabs} value={tab.key} onChange={setTab} />
        <PhdFilters search={search} onSearch={setSearch} label="Search the soft copy requests" placeholder="Search by student, centre or document…" centres={centres} centre={centre} onCentre={setCentre} />
      </div>
      {shown.length === 0 ? <PhdEmpty icon={PackageCheck} title={filtering ? 'No results found' : tab.empty[0]} about={filtering ? 'Change the search or the centre' : tab.empty[1]} /> : shown.map(({ student: s, lines }) => {
        const live = PHD_TIMELINE_STATUSES.includes(s.status);   // nothing is marked on a cancelled admission
        const toSend = live ? lines.filter(l => phdAskPlace(l.request) === 'ready') : [];
        const isOpen = !!shownOf[s._id];
        const fresh = lines.filter(l => phdAskPlace(l.request) === 'ready' && l.request.isNew).length;
        return (
        <section key={s._id} aria-label={s.name} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-slate-50 px-5 py-3 ${isOpen ? 'border-b border-slate-200' : ''}`}>
            <button type="button" aria-expanded={isOpen} aria-controls={`soft-${s._id}`} onClick={() => setShownOf(o => ({ ...o, [s._id]: !o[s._id] }))}
              className="group flex min-w-0 flex-1 basis-64 items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600">
              <ChevronDown aria-hidden="true" className={`h-5 w-5 shrink-0 text-slate-500 transition-transform duration-150 motion-reduce:transition-none ${isOpen ? 'rotate-180' : ''}`} />
              <span className="min-w-0">
                <span className="block break-words text-base font-semibold text-slate-900 group-hover:text-teal-800">{s.name}</span>
                <span className="block text-xs text-slate-600">{[[s.center?.name, s.center?.city].filter(Boolean).join(', '), s.subject && `PhD in ${s.subject}`, s.enrollmentNumber].filter(Boolean).join(' · ')}</span>
              </span>
            </button>
            <div className="flex flex-wrap items-center gap-3">
              {fresh > 0 && <span className="whitespace-nowrap rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-semibold text-violet-800">{fresh} new</span>}
              <span className="text-xs font-semibold tabular-nums text-slate-600">{lines.length} soft cop{lines.length === 1 ? 'y' : 'ies'}</span>
              {toSend.length > 1 && <Button size="sm" variant="outline" onClick={() => setMarkAll({ student: s, items: toSend })} className="h-8 border-emerald-600 text-emerald-800 hover:bg-emerald-50"><MessageCircle className="mr-1.5 h-4 w-4" />Mark all {toSend.length} sent</Button>}
              <Button size="sm" variant="outline" onClick={() => setOpenId(s._id)} className="h-8">Open student</Button>
            </div>
          </div>
          {isOpen && (
            <ul id={`soft-${s._id}`} className="divide-y divide-slate-100">
              {lines.map(item => <PhdAskRow key={item._id} scholar={s} item={item} onSent={live ? load : undefined} />)}
            </ul>
          )}
        </section>
        );
      })}
      {markAll && <PhdAskSentDialog scholar={markAll.student} items={markAll.items} onClose={() => setMarkAll(null)} onDone={load} />}
    </div>
  );
}
