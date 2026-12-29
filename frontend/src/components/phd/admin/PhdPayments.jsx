import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Loader2, Search, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MEDIA, phdAdminApi, phdTeamApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { PHD_PAY_FOR, PHD_PAY_STATUS, phdDate, phdPayLabel, phdPaymentCheckable, phdPayToSend, rupee } from '@/lib/phd';
import { PhdPaymentCheckDialog } from '@/components/phd/accountant/PhdPaymentCheck';
import PhdTeamScholar from '@/components/phd/PhdTeamScholar';
import { PhdTabs } from '@/components/phd/team/PhdListParts';

const day = d => (d ? new Date(d).toLocaleDateString('en-CA') : '');   // YYYY-MM-DD in local time, to compare with a date box

// Every payment centres entered for PhD admissions, with its PhD bank. A draft's payment shows once the centre submits
// the admission.
//  - Admin (a tab of the PhD page): for looking only
//  - canCheck (the PhD Accountant's page): it opens on the "Waiting for check" tab, and each payment there opens to be
//    verified or rejected. A checked payment moves to the "Verified" or "Rejected" tab.
//  - canSend (the PhD Coordinator's pages): it opens on the "To send" tab; a payment sent from there goes to the accountant
// purpose: 'admission' | 'work', only these payments (left out: both). heading: the page's own heading.
export default function PhdPayments({ canCheck = false, canSend = false, purpose = '', heading = null }) {
  const [rows, setRows] = useState(null);   // null while the first load runs
  const [openId, setOpenId] = useState(null);
  const [openArea, setOpenArea] = useState('admission');   // the side of the scholar the payment belongs to
  const [params, setParams] = useSearchParams();
  const bank = params.get('bank') || 'all';
  const [status, setStatus] = useState(canSend ? 'send' : canCheck ? 'pending' : 'all');   // the tab: all | pending | verified | rejected; canSend: send | with | centre too
  const [sending, setSending] = useState('');   // the _id of the payment being sent to the accountant
  const [checkId, setCheckId] = useState(null);   // the payment opened with its proof
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    phdAdminApi.payments()
      .then(list => { if (alive) setRows(list || []); })
      .catch(e => { if (alive) { toast.error(e.message || 'Problem loading PhD payments'); setRows(prev => prev || []); } });
    return () => { alive = false; };
  }, [tick]);
  useLiveRefresh(['phd'], load);

  if (openId) return <PhdTeamScholar scholarId={openId} area={openArea} backLabel="PhD Payments" onBack={() => { setOpenId(null); load(); }} />;

  const setBank = value => setParams(value === 'all' ? {} : { bank: value }, { replace: true });
  const list = (rows || []).filter(p => !purpose || p.purpose === purpose);
  // the banks that have a payment, for the filter
  const banks = [...new Map(list.filter(p => p.paidToAccount).map(p => [p.paidToAccount, p.paidToAccountLabel || 'PhD bank'])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1]));
  const q = search.trim().toLowerCase();
  const waitingFirst = (a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1);   // within each, the newest first (as loaded)
  // what the search, the bank and the dates leave; the tabs split it by status
  const base = (canCheck ? [...list].sort(waitingFirst) : list).filter(p =>
    (bank === 'all' || p.paidToAccount === bank)
    && (!from || day(p.paidAt) >= from)
    && (!to || day(p.paidAt) <= to)
    && (!q || [p.scholar?.name, p.scholar?.phone, p.center?.name, p.utrRef, p.paidToAccountLabel].some(v => String(v || '').toLowerCase().includes(q))));
  // the coordinator's waiting payments, by whose turn it is
  const PLACE_OF = { send: 'coordinator', with: 'accountant', centre: 'centre' };
  const of = st => base.filter(p => (PLACE_OF[st] ? p.status === 'pending' && p.place === PLACE_OF[st] : p.status === st));
  // the checked tabs: the one checked last on top
  const lastChecked = (a, b) => new Date(b.verifiedAt || 0) - new Date(a.verifiedAt || 0);
  const filtered = status === 'all' ? base : ['verified', 'rejected'].includes(status) ? of(status).sort(lastChecked) : of(status);
  const sum = st => of(st).reduce((n, p) => n + (Number(p.amount) || 0), 0);   // the money boxes count every tab
  const filtering = q || bank !== 'all' || from || to;
  const statusTabs = Object.entries(PHD_PAY_STATUS).map(([key, st]) => ({ key, label: st.label, count: of(key).length }));
  const allTab = { key: 'all', label: 'All payments', count: base.length };
  const sendTabs = [
    { key: 'send', label: 'To send', count: of('send').length },
    { key: 'with', label: 'With accountant', count: of('with').length },
    ...statusTabs.filter(t => t.key !== 'pending'),
    ...(of('centre').length || status === 'centre' ? [{ key: 'centre', label: 'With centre to correct', count: of('centre').length }] : []),
  ];
  const tabs = canSend ? [...sendTabs, allTab] : canCheck ? [...statusTabs, allTab] : [allTab, ...statusTabs];
  const emptyTab = { pending: canCheck ? 'No payment is waiting for your check' : 'No payment is waiting for a check', verified: 'No verified payment yet', rejected: 'No rejected payment',
    send: 'No payment is waiting to be sent', with: 'No payment is with the PhD Accountant', centre: 'No payment is with a centre' }[status];
  const emptyAbout = { pending: 'The checked payments are in the Verified and Rejected tabs', send: 'A payment shows here as soon as a centre submits it', with: 'A payment you send shows here until the PhD Accountant checks it' }[status];
  const checking = list.find(p => p._id === checkId) || null;

  async function send(p) {
    setSending(p._id);
    try { await phdTeamApi.sendPayment(p.scholar._id, p._id); toast.success(`Payment of ${rupee(p.amount)} for ${p.scholar.name} sent to the PhD Accountant`); }
    catch (e) { toast.error(e.message || 'Could not send the payment'); }
    finally { setSending(''); load(); }
  }
  const boxes = canSend
    ? [['To send', rupee(sum('send')), 'text-sky-800'], ['With accountant', rupee(sum('with')), 'text-amber-700'], ['Verified', rupee(sum('verified')), 'text-emerald-700'], ['Rejected', rupee(sum('rejected')), 'text-red-600']]
    : [['Payments', base.length, 'text-slate-900'], ['Verified', rupee(sum('verified')), 'text-emerald-700'], ['Waiting for check', rupee(sum('pending')), 'text-amber-700'], ['Rejected', rupee(sum('rejected')), 'text-red-600']];

  return (
    <div className="space-y-4">
      {heading}
      <PhdTabs label="PhD payments by status" tabs={tabs} value={status} onChange={setStatus} loading={!rows} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_13rem_12.5rem_11.5rem]">
        <div className="relative sm:col-span-2 xl:col-span-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input aria-label="Search PhD payments" className="h-10 border-slate-200 bg-white pl-10 text-sm placeholder:text-slate-400"
            placeholder="Search by scholar, centre or UTR…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <Select value={banks.some(([id]) => id === bank) || bank === 'all' ? bank : 'all'} onValueChange={setBank}>
          <SelectTrigger className="h-10 border-slate-200 bg-white" aria-label="PhD bank"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All PhD banks</SelectItem>
            {banks.map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-500">From
          <Input type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} className="h-10 min-w-0 flex-1 border-slate-200 bg-white text-sm" />
        </label>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-500">To
          <Input type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} className="h-10 min-w-0 flex-1 border-slate-200 bg-white text-sm" />
        </label>
      </div>

      {!rows ? (
        <div className="flex h-40 items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-teal-600" /></div>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {boxes.map(([label, value, tone]) => (
              <div key={label} className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                <dt className="text-xs font-medium text-slate-500">{label}</dt>
                <dd className={`mt-1 text-xl font-semibold tabular-nums ${tone}`}>{value}</dd>
              </div>
            ))}
          </dl>

          {filtered.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-slate-200 py-14 text-center">
              <p className="text-sm font-semibold text-slate-600">{filtering ? 'No payment matches' : list.length === 0 ? 'No PhD payment yet' : emptyTab}</p>
              <p className="mt-1 text-xs text-slate-400">{filtering ? 'Change the search or the filters' : list.length === 0 ? (canCheck ? 'A payment shows here when the PhD Coordinator sends it to you' : 'A payment shows here as soon as a centre submits it') : emptyAbout || 'Look in the other tabs'}</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full min-w-[900px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-500">
                    <th scope="col" className="px-4 py-2.5 font-semibold">Date</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Scholar and centre</th>
                    <th scope="col" className="px-4 py-2.5 text-right font-semibold">Amount</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">PhD bank</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">UTR</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Status</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">{canCheck ? 'Check' : canSend ? 'Send for verification' : 'Proof'}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(p => {
                    const ps = phdPayLabel(p, canSend ? 'coordinator' : canCheck ? 'accountant' : '');
                    return (
                      <tr key={p._id} className="border-b border-slate-100 align-top last:border-0">
                        <td className="whitespace-nowrap px-4 py-3 text-slate-700">{phdDate(p.paidAt)}</td>
                        <td className="px-4 py-3">
                          <button type="button" onClick={() => { setOpenArea(PHD_PAY_FOR[p.purpose] ? 'work' : 'admission'); setOpenId(p.scholar._id); }} className="text-left font-semibold text-teal-800 hover:underline">{p.scholar?.name}</button>
                          {!purpose && PHD_PAY_FOR[p.purpose] && <span className="ml-2 whitespace-nowrap rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-800">{PHD_PAY_FOR[p.purpose]}</span>}
                          <div className="text-xs text-slate-500">{p.center?.name || 'Centre not found'}{p.recordedBy?.name ? ` · entered by ${p.recordedBy.name}` : ''}</div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-slate-800">{rupee(p.amount)}</td>
                        <td className="px-4 py-3 text-slate-700">{p.paidToAccountLabel || '—'}<div className="text-xs text-slate-400">{p.mode}</div></td>
                        <td className="break-all px-4 py-3 font-mono text-xs text-slate-600">{p.utrRef || '—'}</td>
                        <td className="px-4 py-3">
                          <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${ps.color}`}>{ps.label}</span>
                          {p.status === 'rejected' && p.statusNote && <div className="mt-1 text-xs text-red-600">{p.statusNote}</div>}
                        </td>
                        <td className="px-4 py-3">
                          {canSend ? (
                            <div className="flex flex-col items-start gap-1.5">
                              {phdPayToSend(p) && (
                                <button type="button" onClick={() => send(p)} disabled={!!sending}
                                  className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-teal-700 px-3 text-sm font-semibold text-white hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 disabled:opacity-60">
                                  {sending === p._id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Send to accountant
                                </button>
                              )}
                              <button type="button" onClick={() => setCheckId(p._id)} className="whitespace-nowrap text-sm font-medium text-teal-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600">Open proof</button>
                            </div>
                          ) : canCheck ? (
                            <button type="button" onClick={() => setCheckId(p._id)}
                              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${p.status === 'pending' && phdPaymentCheckable(p) ? 'bg-teal-700 text-white hover:bg-teal-800' : 'border border-slate-300 text-slate-800 hover:bg-slate-50'}`}>
                              {p.status === 'pending' && phdPaymentCheckable(p) ? 'Check' : 'Open'}
                            </button>
                          ) : p.paymentScreenshot
                            ? <a href={`${MEDIA}${p.paymentScreenshot}`} target="_blank" rel="noreferrer" className="font-medium text-teal-700 hover:underline">View</a>
                            : <span className="text-slate-300">—</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {(canCheck || canSend) && <PhdPaymentCheckDialog payment={checking} scholar={checking?.scholar || {}} canCheck={canCheck} canSend={canSend} onClose={() => setCheckId(null)} onChecked={load} />}
    </div>
  );
}
