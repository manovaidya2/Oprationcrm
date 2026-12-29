import { useCallback, useEffect, useState } from 'react';
import { ChevronRight, ClipboardCheck, IndianRupee, Scale, Send, Users } from 'lucide-react';
import { toast } from 'sonner';
import { phdTeamApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { phdDate, phdStatus, rupee } from '@/lib/phd';
import PhdTeamScholar from '@/components/phd/PhdTeamScholar';
import { PhdEmpty, PhdFilters, PhdLoading, PhdNameCell, PhdOrcidCell, PhdPageHead, PhdStatTiles, PhdTable, PhdTabs } from '@/components/phd/team/PhdListParts';

// The PhD Accountant's Research Work page: the requests the PhD Coordinator checked and sent on.
// The accountant checks the payments of the Research Work charge here and then sends the request to the TF Panel; a row
// opens the Research Work side of the scholar.
// (A request still with the coordinator or sent back to the centre is not in this list.)
export default function PhdAccountantWorkPage() {
  const [rows, setRows] = useState(null);   // null while the first load runs
  const [openId, setOpenId] = useState(null);
  const [search, setSearch] = useState('');
  const [centre, setCentre] = useState('all');
  const [picked, setTab] = useState('');     // the tab; until one is chosen: what waits for him first (a payment to check, one to send), or every request

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    phdTeamApi.workRequests()
      .then(list => { if (alive) { setRows(list || []); setTab(t => t || ((list || []).some(s => s.workWaitingPayments > 0) ? 'check' : (list || []).some(s => s.workToSend) ? 'send' : 'all')); } })
      .catch(e => { if (alive) { toast.error(e.message || 'Problem loading Research Work'); setRows(prev => prev || []); } });
    return () => { alive = false; };
  }, [tick]);
  useLiveRefresh(['phd'], load);

  const tab = picked || 'check';   // once its payments are checked a request moves to the "To send to TF Panel" tab
  if (openId) return <PhdTeamScholar scholarId={openId} area="work" backLabel="Research Work" onBack={() => { setOpenId(null); load(); }} />;

  // the requests with a payment to check on top, then the ones to send, then the newest
  const when = s => new Date(s.phdWork?.forwardedAt || s.phdWork?.appliedAt || s.submittedAt || 0);
  const all = [...(rows || [])].sort((a, b) => (b.workWaitingPayments > 0) - (a.workWaitingPayments > 0) || !!b.workToSend - !!a.workToSend || when(b) - when(a));
  const money = (s, key) => Number(s.fees?.work?.[key]) || 0;
  const groups = {
    check: all.filter(s => s.workWaitingPayments > 0),
    send: all.filter(s => s.workToSend),   // nothing waits, and money is verified
    tf: all.filter(s => s.workStage === 'tf'),
    due: all.filter(s => money(s, 'due') > 0), all,
  };
  const centres = [...new Map(all.filter(s => s.center?._id).map(s => [s.center._id, s.center])).values()]
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const q = search.trim().toLowerCase();
  const filtered = groups[tab].filter(s => (centre === 'all' || s.center?._id === centre)
    && (!q || [s.name, s.phone, s.subject, s.center?.name, s.phdWork?.orcidId].some(v => String(v || '').toLowerCase().includes(q))));
  const filtering = q || centre !== 'all';
  const sum = key => all.reduce((n, s) => n + money(s, key), 0);
  const waiting = all.reduce((n, s) => n + (s.workWaitingPayments || 0), 0);

  const tiles = [
    { label: 'Payments to check',    caption: waiting ? `${rupee(sum('pending'))} entered by centres` : 'No payment is waiting', icon: IndianRupee, tone: 'bg-amber-50 text-amber-700', value: waiting },
    { label: 'To send to TF Panel',  caption: 'Payment verified, not sent yet',                           icon: Send,           tone: 'bg-violet-50 text-violet-700',   value: groups.send.length },
    { label: 'With TF Panel',        caption: 'Verified and sent by you',                                 icon: Users,          tone: 'bg-emerald-50 text-emerald-700', value: groups.tf.length },
    { label: 'Not paid yet',         caption: 'Left of the Research Work charges',                        icon: Scale,          tone: 'bg-slate-100 text-slate-700',    value: rupee(sum('due')) },
  ];
  const tabs = [
    { key: 'check', label: 'Payments to check',         count: groups.check.length },
    { key: 'send',  label: 'Verified, to send to TF',   count: groups.send.length },
    { key: 'tf',    label: 'Sent to TF Panel',          count: groups.tf.length },
    { key: 'due',   label: 'Balance left',              count: groups.due.length },
    { key: 'all',   label: 'All requests',              count: groups.all.length },
  ];

  return (
    <div className="space-y-5">
      <PhdPageHead title="Research Work"
        about="Research Work requests the PhD Coordinator checked and sent to you. Check the payment of its charge, then send it to the TF Panel. The charge is apart from the admission fee." />

      <PhdStatTiles tiles={tiles} loading={!rows} />

      <div className="flex flex-col gap-3">
        <PhdTabs work label="Research Work requests sent to you" tabs={tabs} value={tab} onChange={setTab} loading={!rows} />
        <PhdFilters search={search} onSearch={setSearch} label="Search Research Work" placeholder="Search by scholar, centre or ORCID iD…"
          centres={centres} centre={centre} onCentre={setCentre} />
      </div>

      {!rows ? <PhdLoading /> : filtered.length === 0 ? (
        <PhdEmpty icon={ClipboardCheck} title={filtering ? 'No results found' : all.length === 0 ? 'No Research Work request is sent to you yet' : tab === 'check' ? 'No payment is waiting for your check' : 'No request in this tab'}
          about={filtering ? 'Change the search or the centre' : all.length === 0 ? 'A request shows here when the PhD Coordinator checks it and sends it on' : tab === 'check' ? 'The requests whose payments are verified are in the next tabs' : tab === 'send' ? 'A request shows here when its payment is verified' : 'Look in the other tabs'} />
      ) : (
        <PhdTable heads={[{ label: 'Scholar and centre' }, { label: 'Sent to you' }, { label: 'ORCID iD' }, { label: 'Admission' }, { label: 'Charge', right: true }, { label: 'Payments' }, { label: 'TF Panel' }, { label: '' }]}>
          {filtered.map(s => {
            const st = phdStatus(s.status);
            const n = s.workWaitingPayments || 0;
            return (
              <tr key={s._id} onClick={() => setOpenId(s._id)} className="cursor-pointer border-b border-slate-100 align-top last:border-0 hover:bg-teal-50/40">
                <PhdNameCell scholar={s} onOpen={setOpenId} line={s.subject ? `PhD in ${s.subject}` : ''} />
                <td className="px-4 py-3">
                  <div className="whitespace-nowrap text-slate-800">{phdDate(s.phdWork?.forwardedAt || s.phdWork?.appliedAt || s.submittedAt)}</div>
                  <div className="whitespace-nowrap text-xs text-slate-500">{s.phdWork?.appliedWith === 'later' ? 'Applied later' : 'With the admission'}</div>
                </td>
                <PhdOrcidCell scholar={s} />
                <td className="px-4 py-3"><span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span></td>
                <td className="whitespace-nowrap px-4 py-3 text-right">
                  <div className="font-semibold tabular-nums text-slate-900">{rupee(s.phdWork?.fee)}</div>
                  <div className="text-xs tabular-nums text-slate-600">{rupee(money(s, 'verified'))} verified</div>
                </td>
                <td className="px-4 py-3">
                  {n > 0
                    ? <span className="inline-block whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">{n} to check · {rupee(money(s, 'pending'))}</span>
                    : money(s, 'due') > 0
                      ? <span className="whitespace-nowrap text-xs font-medium text-slate-600">{rupee(money(s, 'due'))} not paid yet</span>
                      : <span className="inline-block whitespace-nowrap rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">Paid in full</span>}
                </td>
                <td className="px-4 py-3">
                  {s.workStage === 'tf' ? <span className="whitespace-nowrap text-xs font-medium text-violet-800">Sent {phdDate(s.phdWork?.tf?.sentAt)}</span>
                    : s.workToSend ? <span className="inline-flex h-8 items-center whitespace-nowrap rounded-lg bg-violet-700 px-3 text-xs font-semibold text-white">Open and send</span>
                    : <span className="whitespace-nowrap text-xs text-slate-500">{n > 0 ? 'After the check' : 'Not sent'}</span>}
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
