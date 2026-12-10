import { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Send, RotateCcw, Search, X, ChevronRight, Building2, GraduationCap, UserRound } from 'lucide-react';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { PanelTabsList } from '@/components/PanelTabs';
import { PagerBar } from '@/components/PagerBar';
import { DayFilter } from '@/components/DayFilter';
import { dayLabel } from '@/lib/dayFilter';
import { usePagedFetch } from '@/lib/usePagedFetch';
import { useLiveRefresh } from '@/lib/realtime';
import { accountantQueueApi } from '@/lib/api';

// Accountant: the admissions they sent to the university, and the ones they sent back to the centre (rejected or
// changes asked) — listed by the day the accountant acted. Today by default; All, or any chosen day.
const fmtDt = d => d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

const ACTION = {
  Sent_To_University: { label: 'Sent to university', chip: 'bg-emerald-100 text-emerald-800 border-emerald-200', card: 'border-emerald-200' },
  Rejected: { label: 'Rejected → Centre', chip: 'bg-red-100 text-red-800 border-red-200', card: 'border-red-200' },
  Accountant_Rejected: { label: 'Rejected → Counselor', chip: 'bg-red-100 text-red-800 border-red-200', card: 'border-red-200' },
  Changes_Requested: { label: 'Sent back for changes', chip: 'bg-amber-100 text-amber-800 border-amber-200', card: 'border-amber-200' },
};
const STATUS_NOW = {
  Draft: 'Draft', Submitted: 'Submitted again', Changes_Requested: 'With the centre (changes)', Counselor_Approved: 'Approved',
  Rejected: 'Rejected', Accountant_Pending: 'Fee pending', Accountant_Rejected: 'Acct rejected', Sent_To_University: 'At university',
  University_Rejected: 'University rejected', Enrolled: 'Enrolled', Cancelled: 'Cancelled',
};

function AdmissionRow({ s, n, onOpen }) {
  const a = ACTION[s.action?.status] || { label: s.action?.status, chip: 'bg-slate-100 text-slate-700 border-slate-200', card: 'border-slate-200' };
  const changedSince = s.applicationStatus !== s.action?.status;
  return (
    <button type="button" onClick={onOpen}
      className={`w-full rounded-xl border bg-white px-4 py-3 text-left shadow-sm transition-colors hover:bg-slate-50 ${a.card}`}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600 tabular-nums">{n}</span>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-900">{s.name}</span>
            {s.enrollmentNumber && <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-xs text-emerald-700">{s.enrollmentNumber}</span>}
            <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${a.chip}`}>{a.label}</span>
            {changedSince && STATUS_NOW[s.applicationStatus] && (
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600">Now: {STATUS_NOW[s.applicationStatus]}</span>
            )}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
            {s.center?.name && <span className="flex items-center gap-1"><Building2 className="h-3 w-3"/>{s.center.name}</span>}
            {(s.university?.name || s.courseName) && (
              <span className="flex items-center gap-1"><GraduationCap className="h-3 w-3"/>{[s.university?.name, [s.courseName, s.courseYear].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</span>
            )}
            {s.phone && <span>{s.phone}</span>}
          </div>
          <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-slate-600">
            <UserRound className="h-3 w-3"/>
            <span>{a.label} by <b className="font-semibold">{s.action?.by?.name || 'Accountant'}</b> · {fmtDt(s.action?.at)}</span>
          </div>
          {s.action?.note && (
            <p className="rounded-md bg-slate-50 px-2.5 py-1.5 text-xs italic text-slate-700">“{s.action.note}”</p>
          )}
        </div>
        <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-slate-400"/>
      </div>
    </button>
  );
}

export default function AdmissionsSentPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('sent');
  const [day, setDay] = useState('today');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  const list = usePagedFetch(
    useCallback((page, limit) => accountantQueueApi.sentAdmissions({ tab, date: day, page, limit, ...(search ? { search } : {}) }), [tab, day, search]),
    { cacheKey: 'admissions-sent', limit: 20, deps: [tab, day, search] }
  );
  useLiveRefresh(['students'], list.reload);
  const summary = list.meta || {};
  const when = dayLabel(day);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Admissions Sent to University</h1>
        <p className="text-sm text-muted-foreground">Admissions you sent to the university, and the ones you sent back to the centre — by the day you did it.</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <DayFilter value={day} onChange={setDay}/>
        <form className="relative w-full sm:w-72" onSubmit={e => { e.preventDefault(); setSearch(searchInput.trim()); }}>
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/>
          <Input value={searchInput} onChange={e => { setSearchInput(e.target.value); if (!e.target.value) setSearch(''); }}
            onBlur={() => setSearch(searchInput.trim())} placeholder="Search name, phone, enrollment…" className="pl-9 pr-9"/>
          {searchInput && (
            <button type="button" aria-label="Clear search" onClick={() => { setSearchInput(''); setSearch(''); }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="h-4 w-4"/></button>
          )}
        </form>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <PanelTabsList label="Admissions by the accountant" tabs={[
          { val: 'sent', label: 'Sent to University', icon: Send, count: summary.sent, dot: 'bg-emerald-500' },
          { val: 'returned', label: 'Rejected / Sent back for changes', icon: RotateCcw, count: summary.returned, dot: 'bg-red-500' },
        ]}/>
        {['sent', 'returned'].map(t => (
          <TabsContent key={t} value={t} className="mt-4 space-y-2">
            <p className="text-sm text-muted-foreground">
              {list.loading ? 'Loading…' : `${list.total} admission${list.total === 1 ? '' : 's'} ${t === 'sent' ? 'sent to the university' : 'rejected or sent back to the centre'} — ${when}`}
            </p>
            {list.loading && !list.items.length ? (
              <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground"/></div>
            ) : list.items.length === 0 ? (
              <div className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
                {search ? `No admission matching "${search}" — ${when}` : `No admission ${t === 'sent' ? 'sent to the university' : 'sent back'} — ${when}`}
              </div>
            ) : (
              <div className="space-y-2">
                {list.items.map((s, i) => (
                  <AdmissionRow key={`${s._id}-${s.action?.at}`} s={s} n={(list.page - 1) * 20 + i + 1} onOpen={() => navigate(`/students/${s._id}`)}/>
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
