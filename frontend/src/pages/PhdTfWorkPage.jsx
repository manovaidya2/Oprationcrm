import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ClipboardList } from 'lucide-react';
import { toast } from 'sonner';
import { MEDIA, phdTfApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { PHD_TF_STATUS, phdDate, phdPhaseText } from '@/lib/phd';
import { PhdTfPhoto } from '@/components/phd/tf/PhdTfPhoto';
import { PhdTfRequest } from '@/components/phd/tf/PhdTfRequest';
import { PhdEmpty, PhdFilters, PhdLoading, PhdPageHead, PhdTable, PhdTabs } from '@/components/phd/team/PhdListParts';

const TABS = Object.keys(PHD_TF_STATUS);   // new, opened, working, completed
// what each tab says when nothing is in it, and the date its requests are ordered by (the newest on top)
const EMPTY = {
  new:       { title: 'No new request',            about: 'A request shows here when the PhD Accountant sends it to you' },
  opened:    { title: 'No opened request',         about: 'A request comes here when you open its details' },
  working:   { title: 'No work is going on',       about: 'Open a request and press Start work. It comes here.' },
  completed: { title: 'No request is completed yet', about: 'When the work is done, press Mark completed on the request. It comes here.' },
};
const DATE_OF = { new: 'sentAt', opened: 'sentAt', working: 'startedAt', completed: 'completedAt' };

// The TF Panel's Research Work page: the requests the PhD Accountant sent here after verifying their payment. A request is
// in one of four tabs: New until it is opened, Opened, Working from "Start work" on its page, Completed. A row opens it
// (?request=id) with the Research Work and the scholar's details. No money is shown here, and none comes from the server.
export default function PhdTfWorkPage() {
  const [params, setParams] = useSearchParams();
  const openId = params.get('request');
  const [rows, setRows] = useState(null);   // null while the first load runs
  const [tab, setTab] = useState('');      // set by the first load: the first tab with a request in it
  const cameBackFrom = useRef('');         // the request just closed
  const [search, setSearch] = useState('');
  const [centre, setCentre] = useState('all');

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    phdTfApi.list()
      .then(fresh => {
        if (!alive) return;
        const list = fresh || [];
        const closed = list.find(s => s._id === cameBackFrom.current);
        cameBackFrom.current = '';
        setRows(list);
        // the tab stays, but not on an empty one after its last request moved on: then the tab that request is in now
        setTab(prev => {
          if (prev && (!closed || list.some(s => s.work.status === prev))) return prev;
          return closed?.work.status || TABS.find(t => list.some(s => s.work.status === t)) || 'new';
        });
      })
      .catch(e => { if (alive) { toast.error(e.message || 'Problem loading Research Work'); setRows(prev => prev || []); setTab(prev => prev || 'new'); } });
    return () => { alive = false; };
  }, [tick]);
  useLiveRefresh(['phd'], load);

  if (openId) return <PhdTfRequest key={openId} id={openId} onMoved={setTab} onBack={() => { cameBackFrom.current = openId; setParams({}); load(); }} />;
  if (!rows) return <PhdLoading />;

  const centres = [...new Map(rows.filter(s => s.center?._id).map(s => [s.center._id, s.center])).values()]
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const q = search.trim().toLowerCase();
  const found = rows.filter(s => (centre === 'all' || s.center?._id === centre)
    && (!q || [s.name, s.phone, s.subject, s.center?.name, s.work?.orcidId, s.enrollmentNumber, s.researchTopic].some(v => String(v || '').toLowerCase().includes(q))));
  const filtering = q || centre !== 'all';
  // the counts are of what is searched, so they show in which tab a scholar is
  const count = key => found.filter(s => s.work.status === key).length;
  const shown = found.filter(s => s.work.status === tab).sort((a, b) => new Date(b.work[DATE_OF[tab]]) - new Date(a.work[DATE_OF[tab]]));
  const moved = { working: 'Work started', completed: 'Completed on' }[tab];   // the extra date of these two tabs
  const open = id => setParams({ request: id });

  return (
    <div className="space-y-5">
      <PhdPageHead title="Research Work" about="Research Work requests sent to you. Open one to see the Research Work and the scholar's details." />

      <div className="flex flex-col gap-3">
        <PhdTabs work label="Research Work requests" value={tab} onChange={setTab} tabs={TABS.map(key => ({ key, label: PHD_TF_STATUS[key].label, count: count(key) }))} />
        <PhdFilters search={search} onSearch={setSearch} label="Search Research Work" placeholder="Search by scholar, centre, subject or ORCID iD…"
          centres={centres} centre={centre} onCentre={setCentre} />
      </div>

      {shown.length === 0 ? (
        <PhdEmpty icon={ClipboardList} title={filtering ? 'No results in this tab' : EMPTY[tab].title}
          about={!filtering ? EMPTY[tab].about : found.length > 0 ? 'The scholar is in another tab: the numbers on the tabs show where' : 'Change the search or the centre'} />
      ) : (
        <PhdTable heads={[{ label: 'Scholar' }, { label: 'PhD subject' }, { label: 'ORCID iD' }, { label: 'Timeline' }, { label: 'Sent to you' }, ...(moved ? [{ label: moved }] : []), { label: '' }]}>
          {shown.map(s => (
            <tr key={s._id} onClick={() => open(s._id)} className={`cursor-pointer border-b border-slate-100 align-top last:border-0 hover:bg-slate-50`}>
              <td className="px-4 py-3">
                <div className="flex items-start gap-3">
                  <PhdTfPhoto src={s.photo} name={s.name} className="h-11 w-9 rounded-md" letterClass="bg-violet-100 text-sm text-violet-800" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" onClick={e => { e.stopPropagation(); open(s._id); }}
                        className="text-left font-semibold text-slate-900 hover:text-violet-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600">{s.name}</button>
                      {s.cancelled && <span className="whitespace-nowrap rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">Admission cancelled</span>}
                    </div>
                    <div className="text-xs text-slate-600">{[s.center?.name, s.center?.city].filter(Boolean).join(', ') || 'Centre not found'}</div>
                  </div>
                </div>
              </td>
              <td className="px-4 py-3 text-slate-800">{s.subject || '—'}{s.session && <div className="text-xs text-slate-500">Session {s.session}</div>}</td>
              <td className="px-4 py-3">
                <div className="whitespace-nowrap tabular-nums text-slate-800">{s.work.orcidId}</div>
                {s.work.document && <a href={`${MEDIA}${s.work.document.fileUrl}`} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} title={s.work.document.fileName}
                  className="mt-1 block w-fit whitespace-nowrap text-xs font-medium text-violet-800 hover:underline">Open document</a>}
              </td>
              <td className="px-4 py-3">
                {s.workTimeline ? <span className="whitespace-nowrap rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-semibold text-violet-800">{phdPhaseText(s.workTimeline, s.workTimelineNow)}</span>
                  : <span className="text-xs text-slate-500">Not made</span>}
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-slate-800">{phdDate(s.work.sentAt)}</td>
              {moved && <td className="whitespace-nowrap px-4 py-3 text-slate-800">{phdDate(s.work[DATE_OF[tab]])}</td>}
              <td className="px-4 py-3 text-right"><span className="inline-flex h-8 items-center whitespace-nowrap rounded-lg border border-violet-300 bg-white px-3 text-xs font-semibold text-violet-800">Open details</span></td>
            </tr>
          ))}
        </PhdTable>
      )}
    </div>
  );
}
