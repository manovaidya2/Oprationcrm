import { phdTfApi } from '@/lib/api';
import { PHD_TF_STATUS, phdDate, phdPhaseText, phdReportShort, phdTfLast } from '@/lib/phd';
import { usePhdRequests } from '@/lib/usePhdRequests';
import { FilledCell, NowCell, OrcidCell, SubjectCell, TimeCell } from '@/components/phd/tf/PhdRequestCells';
import { PhdRequestList } from '@/components/phd/tf/PhdRequestList';
import { PhdTfRequest } from '@/components/phd/tf/PhdTfRequest';

const statusOf = s => s.work.status;
const TABS = [
  { key: 'new',       dateOf: s => s.work.sentAt,          empty: { title: 'No new request',              about: 'A request shows here when the PhD Accountant sends it to you' } },
  { key: 'opened',    dateOf: s => s.work.sentAt,          empty: { title: 'No opened request',           about: 'A request comes here when you open its details' } },
  { key: 'working',   dateOf: s => phdTfLast(s.work.list), empty: { title: 'No work is going on',         about: 'Open a request and send its empty demands on, or upload them. It comes here.' } },
  { key: 'completed', dateOf: s => phdTfLast(s.work.list), empty: { title: 'No request is completed yet', about: 'A request comes here when every demand is filled and the hard copies are received' } },
].map(t => ({ ...t, label: PHD_TF_STATUS[t.key].label }));
const KEYS = TABS.map(t => t.key);

const columns = tab => [
  { label: 'PhD subject', cell: s => <SubjectCell s={s} /> },
  ...(tab === 'working' ? [] : [{ label: 'ORCID iD', cell: s => <OrcidCell work={s.work} /> }]),
  { label: 'Timeline', cell: s => (s.workTimeline ? <span className="whitespace-nowrap rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-semibold text-violet-800">{phdPhaseText(s.workTimeline, s.workTimelineNow)}</span>
    : <span className="text-xs text-slate-500">Not made</span>) },
  { label: 'Sent to you', cell: s => <span className="whitespace-nowrap">{phdDate(s.work.sentAt)}</span> },
  { label: 'Demands filled', cell: s => <><FilledCell list={s.work.list} />{s.work.newReports.map(name => <div key={name} className="mt-1 w-fit whitespace-nowrap rounded bg-violet-100 px-1.5 text-[11px] font-medium leading-[18px] text-violet-800">New: {phdReportShort(name)}</div>)}</> },
  ...(tab === 'working' ? [{ label: 'Now', cell: s => <NowCell list={s.work.list} /> }] : []),
  ...(tab === 'completed' ? [{ label: 'Completed on', cell: s => <TimeCell at={phdTfLast(s.work.list)} /> }] : []),
];

// The TF Panel's Research Work Request page: the requests the PhD Accountant sent here after verifying their payment. A request is
// in one of four tabs: New until it is opened, Opened, Working after something of it is sent on or filled (with where each
// demand is), Completed when every demand is filled and the hard copies are received. No money is shown here, and none comes from the server.
export default function PhdTfWorkPage() {
  const requests = usePhdRequests({ list: phdTfApi.list, tabs: KEYS, statusOf });
  if (requests.openId) return <PhdTfRequest key={requests.openId} id={requests.openId} onMoved={requests.moved} onBack={requests.close} />;
  return <PhdRequestList title="Research Work Request" about="Research Work requests sent to you. Open one to see the Research Work and the scholar's details."
    requests={requests} tabs={TABS} statusOf={statusOf} columns={columns} />;
}
