import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, BadgeCheck, ChevronRight, ClipboardCheck, GraduationCap, Hourglass, IndianRupee, Loader2, Users, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { phdAdminApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { PHD_STATUS, phdDate, phdStatus, rupee } from '@/lib/phd';
import PhdTeamScholar from '@/components/phd/PhdTeamScholar';

const IN_PROCESS = ['With_Accountant', 'On_Hold', 'Sent_To_University'];
const STATUS_ROWS = Object.entries(PHD_STATUS).filter(([key]) => key !== 'Draft');

function Tile(props) {
  const { label, caption, icon: Icon, tone, value } = props;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-medium text-slate-500">{label}</span>
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone}`}><Icon className="h-4 w-4" /></span>
      </div>
      <div className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-slate-900">{value}</div>
      <div className="mt-0.5 truncate text-[11px] text-slate-400" title={caption}>{caption}</div>
    </div>
  );
}

function Panel({ title, action, children }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
        {action}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

const Empty = ({ children }) => <p className="rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-sm text-slate-500">{children}</p>;

// Admin's PhD dashboard (for looking only): PhD admissions and PhD money of every centre, counted on their own.
// A centre's draft is not counted until it is submitted.
export default function PhdDashboard() {
  const [data, setData] = useState(null);   // null while the first load runs
  const [openId, setOpenId] = useState(null);

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    phdAdminApi.dashboard()
      .then(d => { if (alive) setData(d); })
      .catch(e => { if (alive) toast.error(e.message || 'Problem loading the PhD dashboard'); });
    return () => { alive = false; };
  }, [tick]);
  useLiveRefresh(['phd'], load);

  if (openId) return <PhdTeamScholar scholarId={openId} backLabel="PhD Dashboard" onBack={() => { setOpenId(null); load(); }} />;
  if (!data) return <div className="flex h-40 items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-teal-600" /></div>;

  const { admissions, money, banks, centres, recent } = data;
  const by = admissions.byStatus || {};
  const count = statuses => statuses.reduce((n, s) => n + (by[s] || 0), 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="PhD Admissions" caption={`${centres.length} centre${centres.length === 1 ? '' : 's'} · ${admissions.withPhdWork} with Research Work`} icon={Users} tone="bg-teal-50 text-teal-700" value={admissions.total} />
        <Tile label="New to check" caption="With the PhD Coordinator" icon={ClipboardCheck} tone="bg-sky-50 text-sky-700" value={count(['Submitted'])} />
        <Tile label="In Process" caption="With accountant or university" icon={Hourglass} tone="bg-indigo-50 text-indigo-600" value={count(IN_PROCESS)} />
        <Tile label="Enrolled" caption="Enrollment number received" icon={GraduationCap} tone="bg-emerald-50 text-emerald-600" value={count(['Enrolled'])} />
        <Tile label="Total PhD fee" caption="Admission fee of every PhD admission" icon={IndianRupee} tone="bg-slate-100 text-slate-600" value={rupee(money.total)} />
        <Tile label="Received (verified)" caption="Checked by the PhD team" icon={BadgeCheck} tone="bg-emerald-50 text-emerald-600" value={rupee(money.verified)} />
        <Tile label="Waiting for check" caption="Entered by centres, not checked yet" icon={AlertCircle} tone="bg-amber-50 text-amber-600" value={rupee(money.pending)} />
        <Tile label="Balance" caption="Still to come from centres" icon={Wallet} tone="bg-rose-50 text-rose-600" value={rupee(money.due)} />
      </div>
      {admissions.drafts > 0 && (
        <p className="text-xs text-slate-500">{admissions.drafts} draft{admissions.drafts === 1 ? ' is' : 's are'} still with the centres. A draft is not counted here until the centre submits it.</p>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Panel title="PhD banks: money received"
          action={<Link to="/phd/payments" className="text-xs font-semibold text-teal-700 hover:underline">All payments</Link>}>
          {banks.length === 0 ? <Empty>No PhD bank yet. Add one in PhD Settings.</Empty> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[440px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th scope="col" className="py-2 pr-3 font-semibold">PhD bank</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">Verified</th>
                    <th scope="col" className="py-2 pr-3 text-right font-semibold">Waiting</th>
                    <th scope="col" className="py-2 text-right font-semibold">Payments</th>
                  </tr>
                </thead>
                <tbody>
                  {banks.map(b => (
                    <tr key={b._id || b.label} className="border-b border-slate-100 last:border-0">
                      <td className="py-2.5 pr-3">
                        {b._id
                          ? <Link to={`/phd/payments?bank=${b._id}`} className="font-medium text-teal-800 hover:underline">{b.label}</Link>
                          : <span className="font-medium text-slate-700">{b.label}</span>}
                        {b.mode && <span className="ml-2 text-xs text-slate-400">{b.mode}</span>}
                        {b._id && !b.isActive && <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-600">Off</span>}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-semibold tabular-nums text-slate-800">{rupee(b.verified)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-amber-700">{rupee(b.pending)}</td>
                      <td className="py-2.5 text-right tabular-nums text-slate-600">{b.count}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 text-sm font-semibold text-slate-800">
                    <td className="py-2.5 pr-3">Total</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums">{rupee(banks.reduce((n, b) => n + b.verified, 0))}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-amber-700">{rupee(banks.reduce((n, b) => n + b.pending, 0))}</td>
                    <td className="py-2.5 text-right tabular-nums">{banks.reduce((n, b) => n + b.count, 0)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Where the admissions are">
          {admissions.total === 0 ? <Empty>No PhD admission yet.</Empty> : (
            <ul className="divide-y divide-slate-100">
              {STATUS_ROWS.map(([key, st]) => (
                <li key={key} className="flex items-center justify-between gap-3 py-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span>
                  <span className={`text-sm font-semibold tabular-nums ${by[key] ? 'text-slate-800' : 'text-slate-300'}`}>{by[key] || 0}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Centre-wise PhD">
        {centres.length === 0 ? <Empty>No centre has submitted a PhD admission yet.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th scope="col" className="py-2 pr-3 font-semibold">Centre</th>
                  <th scope="col" className="py-2 pr-3 text-right font-semibold">Admissions</th>
                  <th scope="col" className="py-2 pr-3 text-right font-semibold">Admission fee</th>
                  <th scope="col" className="py-2 pr-3 text-right font-semibold">Verified</th>
                  <th scope="col" className="py-2 pr-3 text-right font-semibold">Waiting</th>
                  <th scope="col" className="py-2 text-right font-semibold">Balance</th>
                </tr>
              </thead>
              <tbody>
                {centres.map(c => (
                  <tr key={c._id || c.name} className="border-b border-slate-100 last:border-0">
                    <td className="py-2.5 pr-3"><span className="font-medium text-slate-800">{c.name}</span>{c.city && <span className="ml-2 text-xs text-slate-400">{c.city}</span>}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-slate-700">{c.admissions}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-slate-700">{rupee(c.total)}</td>
                    <td className="py-2.5 pr-3 text-right font-semibold tabular-nums text-slate-800">{rupee(c.verified)}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-amber-700">{rupee(c.pending)}</td>
                    <td className={`py-2.5 text-right font-semibold tabular-nums ${c.due > 0 ? 'text-rose-600' : 'text-slate-400'}`}>{rupee(c.due)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Latest PhD admissions"
        action={<Link to="/phd/admissions" className="text-xs font-semibold text-teal-700 hover:underline">All admissions</Link>}>
        {recent.length === 0 ? <Empty>A PhD admission shows here when a centre submits it.</Empty> : (
          <ul className="divide-y divide-slate-100">
            {recent.map(s => {
              const st = phdStatus(s.status);
              return (
                <li key={s._id}>
                  <button type="button" onClick={() => setOpenId(s._id)} className="group flex w-full items-center justify-between gap-3 py-2.5 text-left">
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-800 group-hover:text-teal-800">{s.name}</span>
                        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${st.color}`}>{st.label}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-slate-500">
                        {[s.center?.name, s.subject && `PhD in ${s.subject}`, s.submittedAt && `Submitted ${phdDate(s.submittedAt)}`].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2 text-xs text-slate-500">
                      <span className="hidden sm:inline">Paid <span className="font-semibold tabular-nums text-slate-700">{rupee(s.fees?.paid)}</span> of <span className="tabular-nums">{rupee(s.fees?.total)}</span></span>
                      <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-slate-500" />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
