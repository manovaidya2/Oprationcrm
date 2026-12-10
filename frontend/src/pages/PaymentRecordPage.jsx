import { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, CheckCircle2, XCircle, Search, X, Download, Landmark } from 'lucide-react';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { PanelTabsList } from '@/components/PanelTabs';
import { PagerBar } from '@/components/PagerBar';
import { DayFilter } from '@/components/DayFilter';
import { dayLabel } from '@/lib/dayFilter';
import { usePagedFetch } from '@/lib/usePagedFetch';
import { useLiveRefresh } from '@/lib/realtime';
import { accountantQueueApi, MEDIA } from '@/lib/api';
import { viaMode } from '@/lib/payMode';

// Accountant: the fee payments they verified, and the ones they rejected — by the day they did it (today by default,
// All, or any chosen day). This list used to sit under the Fee Payments tab.
const fmt = n => `₹${(Number(n) || 0).toLocaleString('en-IN')}`;
const fmtD = d => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const fmtDt = d => d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

function PaymentRow({ entry: { student, tx }, n, onOpen }) {
  const verified = tx.verificationStatus === 'verified';
  const tone = verified
    ? { card: 'bg-emerald-50 border-emerald-200', num: 'bg-emerald-200 text-emerald-800', chip: 'bg-emerald-200 text-emerald-800', by: 'text-emerald-700' }
    : { card: 'bg-red-50 border-red-200', num: 'bg-red-200 text-red-800', chip: 'bg-red-200 text-red-800', by: 'text-red-700' };
  const line = (label, value, mono) => value ? <div className="text-xs text-muted-foreground">{label}: <span className={`${mono ? 'font-mono ' : ''}font-semibold text-foreground`}>{value}</span></div> : null;
  return (
    <div className={`rounded-xl border ${tone.card}`}>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums ${tone.num}`}>{n}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-slate-800">{student.name}</span>
            {student.enrollmentNumber && <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-xs text-emerald-700">{student.enrollmentNumber}</span>}
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tone.chip}`}>{verified ? '✓ Verified' : '✗ Rejected'}</span>
          </div>
          <div className="mt-0.5 truncate text-xs text-muted-foreground">
            {[student.center?.name, student.university?.name, student.courseName].filter(Boolean).join(' · ')}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className={`text-sm font-bold tabular-nums ${verified ? 'text-emerald-700' : 'text-red-700'}`}>{fmt(tx.amount)}</div>
          <div className="text-xs text-muted-foreground">{tx.mode || '—'}</div>
        </div>
      </button>
      <div className="px-4 pb-3">
        <div className="space-y-1.5 rounded-lg border border-white bg-white/70 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            {tx.mode && <span className="rounded border border-border bg-muted px-1.5 py-0.5 text-xs font-medium">{viaMode(tx.mode)}</span>}
            {tx.paidAt && <span className="text-xs text-muted-foreground">📅 Paid {fmtD(tx.paidAt)}</span>}
            {tx.paidToAccountLabel && <span className="flex items-center gap-1 text-xs text-muted-foreground"><Landmark className="h-3 w-3"/>{tx.paidToAccountLabel}</span>}
          </div>
          {tx.mode === 'UPI' && line('UPI ID', tx.upiId, true)}
          {line('UTR', tx.utrRef, true)}
          {tx.mode === 'Bank Transfer' && <>
            {line('Bank', tx.bankName)}
            {line('A/C Holder', tx.accountHolder)}
            {line('A/C No', tx.accountNumber, true)}
            {line('IFSC', tx.ifscCode, true)}
          </>}
          {tx.note && <div className="text-xs italic text-muted-foreground">Note: "{tx.note}"</div>}
          <div className={`text-xs ${tone.by}`}>
            {verified ? '✓ Verified' : '✗ Rejected'} by {tx.verifiedBy?.name || 'Accountant'} · {fmtDt(tx.verifiedAt)}
            {tx.verificationNote && <span className="ml-1 italic">— "{tx.verificationNote}"</span>}
          </div>
          {tx.paymentScreenshot && (
            <a href={`${MEDIA}${tx.paymentScreenshot}`} target="_blank" rel="noreferrer"
              className="mt-0.5 inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-600 transition-colors hover:bg-indigo-100">
              <Download className="h-3 w-3"/>View Payment Screenshot
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

export default function PaymentRecordPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('verified');
  const [day, setDay] = useState('today');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  const list = usePagedFetch(
    useCallback((page, limit) => accountantQueueApi.paymentRecord({ tab, date: day, page, limit, ...(search ? { search } : {}) }), [tab, day, search]),
    { cacheKey: 'payment-record', limit: 20, deps: [tab, day, search] }
  );
  useLiveRefresh(['payments', 'students'], list.reload);
  const s = list.meta || {};
  const when = dayLabel(day);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Verified &amp; Rejected Payments</h1>
        <p className="text-sm text-muted-foreground">Fee payments you verified or rejected — by the day you did it.</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <DayFilter value={day} onChange={setDay}/>
        <form className="relative w-full sm:w-72" onSubmit={e => { e.preventDefault(); setSearch(searchInput.trim()); }}>
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
          <Input value={searchInput} onChange={e => { setSearchInput(e.target.value); if (!e.target.value) setSearch(''); }}
            onBlur={() => setSearch(searchInput.trim())} placeholder="Search name, enrollment, UTR…" className="pl-9 pr-9"/>
          {searchInput && (
            <button type="button" aria-label="Clear search" onClick={() => { setSearchInput(''); setSearch(''); }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="h-4 w-4"/></button>
          )}
        </form>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
          <div className="text-xs font-medium text-emerald-800">Verified — {when}</div>
          <div className="text-lg font-bold tabular-nums text-emerald-900">{fmt(s.verifiedAmount)}</div>
          <div className="text-xs text-emerald-700 tabular-nums">{s.verified || 0} payment{s.verified === 1 ? '' : 's'}</div>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3">
          <div className="text-xs font-medium text-red-800">Rejected — {when}</div>
          <div className="text-lg font-bold tabular-nums text-red-900">{fmt(s.rejectedAmount)}</div>
          <div className="text-xs text-red-700 tabular-nums">{s.rejected || 0} payment{s.rejected === 1 ? '' : 's'}</div>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <PanelTabsList label="Payments by the accountant" tabs={[
          { val: 'verified', label: 'Verified Payments', icon: CheckCircle2, count: s.verified, dot: 'bg-emerald-500' },
          { val: 'rejected', label: 'Rejected Payments', icon: XCircle, count: s.rejected, dot: 'bg-red-500' },
        ]}/>
        {['verified', 'rejected'].map(t => (
          <TabsContent key={t} value={t} className="mt-4 space-y-2">
            {list.loading && !list.items.length ? (
              <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground"/></div>
            ) : list.items.length === 0 ? (
              <div className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
                {search ? `No payment matching "${search}" — ${when}` : `No payment ${t} — ${when}`}
              </div>
            ) : (
              <div className="space-y-2">
                {list.items.map((e, i) => (
                  <PaymentRow key={String(e.tx._id)} entry={e} n={(list.page - 1) * 20 + i + 1} onOpen={() => navigate(`/students/${e.student._id}`)}/>
                ))}
              </div>
            )}
            <PagerBar page={list.page} pages={list.pages} total={list.total} loading={list.loading} onPage={list.setPage}/>
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
