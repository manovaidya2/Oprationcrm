import { Field, Pill, Stat, PeriodBar, DownloadBtn, Spinner } from './shared';
import {
  useMemo, useState } from 'react';
import { ArrowLeft, Scale } from 'lucide-react';
import SettlementDialog from './SettlementDialog';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { deskApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  selectCls, fmt, periodRange, statusText, useMeta, useDeskData, TABLE_WRAP, TH, TD, ROW, ROW_CLICK, SUMMARY,
} from './helpers';

const docText = r => (r.docsTotal ? `${r.docsDelivered} of ${r.docsTotal} delivered` : '—');
const DOC = 'bg-violet-50/40';   // document columns: kept apart from the course fee, like the Account Ledger
// the Adjust column stays in view at the right while the wide table is scrolled
const ACT_TH = 'sticky right-0 border-l';
const ACT_TD = 'sticky right-0 border-l bg-white text-center';

// Document charge / paid (verified) / balance cells; "not verified" money is shown under Paid
function DocMoney({ r }) {
  const none = !r.docsTotal;
  return (
    <>
      <td className={cn(TD, DOC, 'text-right tabular-nums', none && 'text-slate-300')}>{none ? '—' : fmt(r.docCharge)}</td>
      <td className={cn(TD, DOC, 'text-right tabular-nums text-emerald-700', none && 'text-slate-300')}>
        {none ? '—' : fmt(r.docPaid)}
        {r.docPending > 0 && <div className="text-[11px] font-medium text-amber-700">{fmt(r.docPending)} not verified</div>}
      </td>
      <td className={cn(TD, DOC, 'text-right font-semibold tabular-nums', r.docBalance > 0 ? 'text-red-600' : none && 'text-slate-300')}>{none ? '—' : fmt(r.docBalance)}</td>
    </>
  );
}

export default function LedgerTab() {
  const meta = useMeta();
  const [f, setF] = useState({ period: 'month', from: '', to: '', centerId: '', view: 'center' });
  const params = useMemo(() => ({ ...periodRange(f), centerId: f.centerId, view: f.view }), [f]);
  const { data, loading, reload } = useDeskData(() => deskApi.ledger(params), [params]);
  const [adjusting, setAdjusting] = useState(null);
  const set = patch => setF(p => ({ ...p, ...patch }));
  const openCenter = id => set({ centerId: String(id), view: 'student' });
  const openedCentre = f.view === 'student' && f.centerId ? (meta?.centers || []).find(c => String(c._id) === f.centerId) : null;

  return (
    <div className="space-y-4">
      <Card><CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <PeriodBar period={f.period} from={f.from} to={f.to} onChange={set} />
          <DownloadBtn path="/payment-desk/export/ledger.csv" params={params} />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="View">
            <div className="flex overflow-hidden rounded-md border">
              {[['center', 'Centre wise'], ['student', 'Student wise']].map(([k, l]) => (
                <button key={k} type="button" onClick={() => set({ view: k })}
                  className={cn('px-4 py-1.5 text-sm', f.view === k ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50')}>{l}</button>
              ))}
            </div>
          </Field>
          <Field label="Centre" className="w-64">
            <select className={selectCls} value={f.centerId} onChange={e => set({ centerId: e.target.value })}>
              <option value="">All centres</option>
              {(meta?.centers || []).map(c => <option key={c._id} value={c._id}>{c.name || c.organisationName}</option>)}
            </select>
          </Field>
          {f.view === 'student' && f.centerId && (
            <Button size="sm" variant="ghost" onClick={() => set({ view: 'center', centerId: '' })}><ArrowLeft className="mr-1 h-4 w-4" />All centres</Button>
          )}
          <div className="pb-2 text-xs text-slate-500">Students are counted by the date they were added. Paid = verified payments only. Document charges (requests and documents added on the student page) are kept apart from the course fee.</div>
        </div>
        {data && (
          <div className={SUMMARY}>
            <Stat label="Students" value={data.totals.students} />
            {data.view === 'center' && <Stat label="Enrolled" value={data.totals.enrolled} />}
            {data.view === 'center' && <Stat label="Rejected / cancelled" value={data.totals.rejected} />}
            <Stat label="Total amount" value={fmt(data.totals.total)} />
            <Stat label="Paid" value={fmt(data.totals.paid)} tone="text-emerald-700" />
            <Stat label="Balance" value={fmt(data.totals.balance)} tone="text-red-600" />
            <Stat label="Document charges" value={fmt(data.totals.docCharge)} />
            <Stat label="Document paid" value={fmt(data.totals.docPaid)} tone="text-emerald-700" />
            <Stat label="Document balance" value={fmt(data.totals.docBalance)} tone="text-red-600" />
          </div>
        )}
      </CardContent></Card>

      {f.view === 'student' && f.centerId && (
        <div className="flex flex-wrap items-center gap-3">
          <Button className="bg-gradient-to-r from-indigo-600 to-violet-600 font-semibold" onClick={() => setAdjusting({ centerId: f.centerId, studentId: '' })}><Scale className="mr-1.5 h-4 w-4" />Adjust payment</Button>
          <span className="text-sm text-slate-500">Students of <b className="text-slate-800">{openedCentre?.name || openedCentre?.organisationName || 'this centre'}</b></span>
        </div>
      )}

      <div className={TABLE_WRAP}>
        {loading && !data ? <Spinner /> : data?.view === 'center' ? (
          <table className="w-full min-w-[1400px] text-sm">
            <thead className="bg-slate-50"><tr>
              {['Name of centre', 'Total students', 'Enrolled', 'Rejected / cancelled', 'Total amount', 'Paid', 'Balance', 'Doc charges', 'Doc paid', 'Doc balance', 'Status of document', 'Adjust'].map((h, i) => <th key={h} className={cn(TH, i >= 1 && i <= 9 && 'text-right', i >= 7 && i <= 9 && 'bg-violet-50 text-violet-700', h === 'Adjust' && ACT_TH)}>{h}</th>)}
            </tr></thead>
            <tbody>
              {data.rows.length === 0 && <tr><td colSpan={12} className="p-10 text-center text-slate-400">No students in this period</td></tr>}
              {data.rows.map(r => (
                <tr key={r.centerId} className={ROW_CLICK} onClick={() => openCenter(r.centerId)} title="Open student-wise ledger">
                  <td className={cn(TD, 'font-medium')}>{r.center}</td>
                  <td className={cn(TD, 'text-right')}>{r.students}</td><td className={cn(TD, 'text-right')}>{r.enrolled}</td><td className={cn(TD, 'text-right')}>{r.rejected}</td>
                  <td className={cn(TD, 'text-right tabular-nums')}>{fmt(r.total)}</td>
                  <td className={cn(TD, 'text-right tabular-nums text-emerald-700')}>{fmt(r.paid)}</td>
                  <td className={cn(TD, 'text-right font-semibold tabular-nums', r.balance > 0 && 'text-red-600')}>{fmt(r.balance)}</td>
                  <DocMoney r={r} />
                  <td className={TD}>{docText(r)}</td>
                  <td className={cn(TD, ACT_TD)} onClick={e => e.stopPropagation()}>
                    {r.centerId && <Button size="sm" variant="outline" className="h-8 px-2 text-xs" title={`Adjust a payment of ${r.center}`} onClick={() => setAdjusting({ centerId: String(r.centerId), studentId: '' })}><Scale className="mr-1 h-3.5 w-3.5" />Adjust</Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full min-w-[1500px] text-sm">
            <thead className="bg-slate-50"><tr>
              {['Centre', 'Student', 'Enrollment', 'Course', 'Status', 'Total amount', 'Paid', 'Balance', 'Doc charges', 'Doc paid', 'Doc balance', 'Documents', 'Adjust'].map((h, i) => <th key={h} className={cn(TH, i >= 5 && i <= 10 && 'text-right', i >= 8 && i <= 10 && 'bg-violet-50 text-violet-700', h === 'Adjust' && ACT_TH)}>{h}</th>)}
            </tr></thead>
            <tbody>
              {data?.rows.length === 0 && <tr><td colSpan={13} className="p-10 text-center text-slate-400">No students in this period</td></tr>}
              {data?.rows.map(r => (
                <tr key={r.studentId} className={ROW}>
                  <td className={TD}>{r.center}</td><td className={cn(TD, 'font-medium')}>{r.name}</td><td className={TD}>{r.enrollmentNumber}</td><td className={TD}>{r.course}</td>
                  <td className={TD}><Pill>{statusText(r.status)}</Pill>{r.reason && !r.enrollmentNumber && <div className="mt-0.5 text-[11px] text-slate-500">{r.reason}</div>}</td>
                  <td className={cn(TD, 'text-right tabular-nums')}>{fmt(r.total)}</td>
                  <td className={cn(TD, 'text-right tabular-nums text-emerald-700')}>{fmt(r.paid)}</td>
                  <td className={cn(TD, 'text-right font-semibold tabular-nums', r.balance > 0 && 'text-red-600')}>{fmt(r.balance)}</td>
                  <DocMoney r={r} />
                  <td className={cn(TD, 'min-w-56')}>
                    <div>{docText(r)}</div>
                    {(r.docItems || []).map((x, i) => (
                      <div key={i} className="text-[11px] text-slate-500">
                        {x.name} · <span className="text-slate-600">{statusText(x.status)}</span>{x.charge > 0 && <> · {fmt(x.paid)} of {fmt(x.charge)}</>}
                      </div>
                    ))}
                  </td>
                  <td className={cn(TD, ACT_TD)}>{r.balance > 0 && <Button size="sm" variant="outline" className="h-8 px-2 text-xs" onClick={() => setAdjusting({ centerId: String(r.centerId || ''), studentId: String(r.studentId) })}><Scale className="mr-1 h-3.5 w-3.5" />Adjust</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {adjusting && <SettlementDialog initialCenterId={adjusting.centerId} initialStudentId={adjusting.studentId} onClose={() => setAdjusting(null)} onSaved={() => { setAdjusting(null); reload(); }} />}
    </div>
  );
}
