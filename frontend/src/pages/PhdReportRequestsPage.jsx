import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronRight, FileCheck2 } from 'lucide-react';
import { toast } from 'sonner';
import { phdReportApi } from '@/lib/api';
import { refreshNavCounts } from '@/lib/navCounts';
import { useLiveRefresh } from '@/lib/realtime';
import { PHD_REPORT_STAGE, phdDate, rupee } from '@/lib/phd';
import { PhdEmpty, PhdFilters, PhdLoading, PhdNameCell, PhdPageHead, PhdTable, PhdTabs } from '@/components/phd/team/PhdListParts';
import { PhdReportRequest } from '@/components/phd/reports/PhdReportRequest';

// the work to do first; is(r): the requests in the tab
const TABS = [
  { key: 'check', label: 'To check',         is: r => r.toCheck,             empty: ['Nothing is waiting for your check', 'A request shows here when the PhD Coordinator sends it to you'] },
  { key: 'tf',    label: 'Sent to TF Panel', is: r => r.stage === 'tf',      empty: ['Nothing is sent to the TF Panel yet', 'A request comes here when you approve it'] },
  { key: 'fix',   label: 'Payment rejected', is: r => r.toFix,               empty: ['No rejected payment', 'A request you reject is here until the PhD Coordinator sends it again'] },
  { key: 'all',   label: 'All requests',     is: () => true,                 empty: ['No request yet', 'A request shows here when the PhD Coordinator sends it to you'] },
];

// Shodhganga and the research progress periodic report: the requests of the PhD Coordinator (made on the student's page), with their
// payment. The PhD Accountant checks them here, which sends them to the TF Panel. One request open: ?request=id
export default function PhdReportRequestsPage() {
  const [params, setParams] = useSearchParams();
  const openId = params.get('request');
  const [rows, setRows] = useState(null);   // null while the first load runs
  const [picked, setTab] = useState('');    // the tab; until one is chosen: the first one with something in it
  const [search, setSearch] = useState('');
  const [centre, setCentre] = useState('all');
  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    phdReportApi.list()
      .then(list => { if (alive) { setRows(list || []); setTab(t => t || (TABS.find(x => (list || []).some(x.is)) || TABS.at(-1)).key); } })
      .catch(e => { if (alive) { toast.error(e.message || 'Problem loading the requests'); setRows(prev => prev || []); } });
    return () => { alive = false; };
  }, [tick]);
  useLiveRefresh(['phd'], load);

  const changed = fresh => { setRows(prev => [fresh, ...(prev || []).filter(r => r._id !== fresh._id)].sort((a, b) => new Date(b.askedAt) - new Date(a.askedAt))); refreshNavCounts(); };
  const close = () => { setParams({}); load(); };
  if (!rows) return <PhdLoading />;
  const open = openId && rows.find(r => r._id === openId);
  if (open) return <PhdReportRequest key={open._id} request={open} onBack={close} onChange={changed} />;

  const centres = [...new Map(rows.filter(r => r.scholar.center?._id).map(r => [r.scholar.center._id, r.scholar.center])).values()]
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const q = search.trim().toLowerCase();
  const found = rows.filter(r => (centre === 'all' || r.scholar.center?._id === centre)
    && (!q || [r.scholar.name, r.scholar.phone, r.scholar.center?.name, ...r.items.map(i => i.name), ...r.payments.map(p => p.utrRef)].some(v => String(v || '').toLowerCase().includes(q))));
  const at = TABS.find(t => t.key === picked) || TABS.at(-1);
  const shown = found.filter(at.is);
  const filtering = q || centre !== 'all';
  const show = id => setParams({ request: id });

  return (
    <div className="space-y-5">
      <PhdPageHead title="Shodhganga and Periodic Report" about="Requests of the PhD Coordinator, each with its own charge and payment. Approve one and it goes to the TF Panel." />
      <div className="flex flex-col gap-3">
        <PhdTabs work label="Requests by where they are" tabs={TABS.map(t => ({ ...t, count: found.filter(t.is).length }))} value={at.key} onChange={setTab} />
        <PhdFilters search={search} onSearch={setSearch} label="Search the requests" placeholder="Search by student, centre or UTR…" centres={centres} centre={centre} onCentre={setCentre} />
      </div>
      {shown.length === 0 ? <PhdEmpty icon={FileCheck2} title={filtering ? 'No results found' : at.empty[0]} about={filtering ? 'Change the search or the centre' : at.empty[1]} /> : (
        <PhdTable minWidth="min-w-[820px]" heads={[{ label: 'Student and centre' }, { label: 'Requested' }, { label: 'Charge', right: true }, { label: 'Paid', right: true }, { label: 'Requested on' }, { label: 'Status' }, { label: '' }]}>
          {shown.map(r => {
            const st = PHD_REPORT_STAGE[r.stage];
            return (
              <tr key={r._id} onClick={() => show(r._id)} className="cursor-pointer border-b border-slate-100 align-top last:border-0 hover:bg-violet-50/40">
                <PhdNameCell scholar={r.scholar} onOpen={() => show(r._id)} line={r.scholar.subject ? `PhD in ${r.scholar.subject}` : ''} />
                <td className="px-4 py-3">{r.items.map(i => <div key={i.item} className="leading-6 text-slate-900">{i.name}</div>)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{r.items.map(i => <div key={i.item} className="font-semibold leading-6 text-slate-900">{rupee(i.charge)}</div>)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                  <div className="font-semibold leading-6 text-slate-900">{rupee(r.verified + r.pending)}</div>
                  {r.due > 0 && <div className="text-xs text-rose-700">{rupee(r.due)} not paid</div>}
                </td>
                <td className="whitespace-nowrap px-4 py-3 leading-6 text-slate-800">{phdDate(r.askedAt)}</td>
                <td className="px-4 py-3">
                  <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.color}`}>{st.mine}</span>
                  {r.stage === 'tf' && r.toCheck && <div className="mt-1 whitespace-nowrap text-xs font-medium text-amber-800">Payment to check</div>}
                  {r.stage === 'tf' && r.toFix && <div className="mt-1 whitespace-nowrap text-xs font-medium text-rose-700">Payment rejected</div>}
                </td>
                <td className="px-2 py-3">{r.toCheck ? <span className="inline-flex h-8 items-center whitespace-nowrap rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white">Check</span> : <ChevronRight className="h-4 w-4 text-slate-400" />}</td>
              </tr>
            );
          })}
        </PhdTable>
      )}
    </div>
  );
}
