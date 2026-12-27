import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Loader2, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MEDIA, phdAdminApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { PHD_PAY_STATUS, phdDate, phdPaymentCheckable, rupee } from '@/lib/phd';
import { PhdPaymentCheckDialog } from '@/components/phd/accountant/PhdPaymentCheck';
import PhdTeamScholar from '@/components/phd/PhdTeamScholar';
import { PhdTabs } from '@/components/phd/team/PhdListParts';

const day = d => (d ? new Date(d).toLocaleDateString('en-CA') : '');   // YYYY-MM-DD in local time, to compare with a date box

// Every payment centres entered for PhD admissions, with its PhD bank. A draft's payment shows once the centre submits
// the admission.
//  - Admin (a tab of the PhD page): for looking only
//  - canCheck (the PhD Accountant's page): it opens on the "Waiting for check" tab, and each payment there opens to be
//    verified or rejected. A checked payment moves to the "Verified" or "Rejected" tab.
// heading: the page's own heading.
export default function PhdPayments({ canCheck = false, heading = null }) {
  const [rows, setRows] = useState(null);   // null while the first load runs
  const [openId, setOpenId] = useState(null);
  const [openArea, setOpenArea] = useState('admission');   // the side of the scholar the payment belongs to
  const [params, setParams] = useSearchParams();
  const bank = params.get('bank') || 'all';
  const [status, setStatus] = useState(canCheck ? 'pending' : 'all');   // the tab: all | pending | verified | rejected
  const [checkId, setCheckId] = useState(null);   // the payment opened to be checked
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
  const list = rows || [];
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
  const of = st => base.filter(p => p.status === st);
  // the checked tabs: the one checked last on top
  const lastChecked = (a, b) => new Date(b.verifiedAt || 0) - new Date(a.verifiedAt || 0);
  const filtered = status === 'all' ? base : status === 'pending' ? of(status) : of(status).sort(lastChecked);
  const sum = st => of(st).reduce((n, p) => n + (Number(p.amount) || 0), 0);   // the money boxes count every tab
  const filtering = q || bank !== 'all' || from || to;
  const statusTabs = Object.entries(PHD_PAY_STATUS).map(([key, st]) => ({ key, label: st.label, count: of(key).length }));
  const allTab = { key: 'all', label: 'All payments', count: base.length };
  const tabs = canCheck ? [...statusTabs, allTab] : [allTab, ...statusTabs];
  const emptyTab = { pending: canCheck ? 'No payment is waiting for your check' : 'No payment is waiting for a check', verified: 'No verified payment yet', rejected: 'No rejected payment' }[status];
  const checking = list.find(p => p._id === checkId) || null;

  return (
    <div className="space-y-4">
      {heading}
      <PhdTabs label="PhD payments by status" tabs={tabs} value={status} onChange={setStatus} loading={!rows} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_13rem_10.5rem_10.5rem]">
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
          <Input type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} className="h-10 border-slate-200 bg-white text-sm" />
        </label>
        <label className="flex items-center gap-2 text-xs font-medium text-slate-500">To
          <Input type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} className="h-10 border-slate-200 bg-white text-sm" />
        </label>
      </div>

      {!rows ? (
        <div className="flex h-40 items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-teal-600" /></div>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ['Payments', base.length, 'text-slate-900'],
              ['Verified', rupee(sum('verified')), 'text-emerald-700'],
              ['Waiting for check', rupee(sum('pending')), 'text-amber-700'],
              ['Rejected', rupee(sum('rejected')), 'text-red-600'],
            ].map(([label, value, tone]) => (
              <div key={label} className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                <dt className="text-xs font-medium text-slate-500">{label}</dt>
                <dd className={`mt-1 text-xl font-semibold tabular-nums ${tone}`}>{value}</dd>
              </div>
            ))}
          </dl>

          {filtered.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-slate-200 py-14 text-center">
              <p className="text-sm font-semibold text-slate-600">{filtering ? 'No payment matches' : list.length === 0 ? 'No PhD payment yet' : emptyTab}</p>
              <p className="mt-1 text-xs text-slate-400">{filtering ? 'Change the search or the filters' : list.length === 0 ? 'A payment shows here when a centre submits a PhD admission with it' : status === 'pending' ? 'The checked payments are in the Verified and Rejected tabs' : 'Look in the other tabs'}</p>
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
                    <th scope="col" className="px-4 py-2.5 font-semibold">{canCheck ? 'Check' : 'Proof'}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(p => {
                    const ps = PHD_PAY_STATUS[p.status] || PHD_PAY_STATUS.pending;
                    return (
                      <tr key={p._id} className="border-b border-slate-100 align-top last:border-0">
                        <td className="whitespace-nowrap px-4 py-3 text-slate-700">{phdDate(p.paidAt)}</td>
                        <td className="px-4 py-3">
                          <button type="button" onClick={() => { setOpenArea(p.purpose === 'work' ? 'work' : 'admission'); setOpenId(p.scholar._id); }} className="text-left font-semibold text-teal-800 hover:underline">{p.scholar?.name}</button>
                          {p.purpose === 'work' && <span className="ml-2 whitespace-nowrap rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-800">Research Work</span>}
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
                          {canCheck ? (
                            <button type="button" onClick={() => setCheckId(p._id)}
                              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${p.status === 'pending' && phdPaymentCheckable(p, p.scholar) ? 'bg-teal-700 text-white hover:bg-teal-800' : 'border border-slate-300 text-slate-800 hover:bg-slate-50'}`}>
                              {p.status === 'pending' && phdPaymentCheckable(p, p.scholar) ? 'Check' : 'Open'}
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

      {canCheck && <PhdPaymentCheckDialog payment={checking} scholar={checking?.scholar || {}} canCheck onClose={() => setCheckId(null)} onChecked={load} />}
    </div>
  );
}
