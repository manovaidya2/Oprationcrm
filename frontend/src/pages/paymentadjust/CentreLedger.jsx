import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, Scale, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PagerBar } from '@/components/PagerBar';
import { deskApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import SettlementDialog from '../paymentdesk/SettlementDialog';
import { DownloadBtn, Pill, Spinner, Stat } from '../paymentdesk/shared';
import { fmt, statusText, todayYmd, useDeskData, useMeta, TABLE_WRAP, TH, TD, ROW, ROW_CLICK } from '../paymentdesk/helpers';

// The Payment Adjust ledger: every centre (no date filter); open a centre to see its students. 20 rows to a page.
// The Payment Desk's own Ledger (dates, student-wise report) is a separate component and is not changed by this.
const PER_PAGE = 20;
const allTime = extra => ({ from: '2000-01-01', to: todayYmd(), ...extra });
const NOTHING = { students: 0, enrolled: 0, rejected: 0, total: 0, paid: 0, balance: 0, docsTotal: 0, docsDelivered: 0, docCharge: 0, docPaid: 0, docPending: 0, docBalance: 0 };

const CELL = cn(TD, 'px-3');
const HEAD = cn(TH, 'px-3');
const DOC = 'bg-violet-50/40';
const ACT_TH = 'sticky right-0 border-l text-center';
const ACT_TD = 'sticky right-0 border-l bg-white text-center';
const NUM = 'text-right tabular-nums';

const pageOf = (list, page) => {
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const at = Math.min(page, pages);
  return { rows: list.slice((at - 1) * PER_PAGE, at * PER_PAGE), page: at, pages, start: (at - 1) * PER_PAGE };
};
const sumOf = (list, key) => Math.round(list.reduce((a, r) => a + (r[key] || 0), 0) * 100) / 100;

const moneyTiles = t => [
  <Stat key="total" label="Total amount" value={fmt(t.total)} />,
  <Stat key="paid" label="Paid" value={fmt(t.paid)} tone="text-emerald-700" />,
  <Stat key="balance" label="Balance" value={fmt(t.balance)} tone="text-red-600" />,
  <Stat key="docCharge" label="Document charges" value={fmt(t.docCharge)} />,
  <Stat key="docPaid" label="Document paid" value={fmt(t.docPaid)} tone="text-emerald-700" />,
  <Stat key="docBalance" label="Document balance" value={fmt(t.docBalance)} tone="text-red-600" />,
];

function SearchBox({ value, onChange, placeholder }) {
  return (
    <div className="relative w-full sm:w-80">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <Input className="bg-white pl-9" placeholder={placeholder} aria-label={placeholder} value={value} onChange={e => onChange(e.target.value)} />
    </div>
  );
}

// charge / paid (verified) / balance of the documents, kept apart from the course fee
function DocCells({ r }) {
  const none = !r.docsTotal;
  return (
    <>
      <td className={cn(CELL, DOC, NUM, none && 'text-slate-300')}>
        {none ? '—' : fmt(r.docCharge)}
        {!none && <div className="text-[11px] text-slate-500">{r.docsDelivered} of {r.docsTotal} delivered</div>}
      </td>
      <td className={cn(CELL, DOC, NUM, 'text-emerald-700', none && 'text-slate-300')}>
        {none ? '—' : fmt(r.docPaid)}
        {r.docPending > 0 && <div className="text-[11px] font-medium text-amber-700">{fmt(r.docPending)} not verified</div>}
      </td>
      <td className={cn(CELL, DOC, NUM, 'font-semibold', r.docBalance > 0 ? 'text-red-600' : none && 'text-slate-300')}>{none ? '—' : fmt(r.docBalance)}</td>
    </>
  );
}

function Head({ labels, right }) {
  return (
    <thead className="bg-slate-50"><tr>
      {labels.map(h => <th key={h} className={cn(HEAD, right.includes(h) && 'text-right', h.startsWith('Doc ') && 'bg-violet-50 text-violet-700', h === 'Adjust' && ACT_TH)}>{h}</th>)}
    </tr></thead>
  );
}

function CentreList({ query, onQuery, page, onPage, onOpen }) {
  // centres are read fresh (not from the cached meta) so a centre added a moment ago is listed too
  const { data, loading, reload } = useDeskData(() => Promise.all([deskApi.ledger(allTime({ view: 'center' })), deskApi.meta()]), []);
  const [adjusting, setAdjusting] = useState('');

  const money = new Map((data?.[0].rows || []).map(r => [String(r.centerId), r]));
  const centres = (data?.[1].centers || [])
    .map(c => ({ ...NOTHING, ...money.get(String(c._id)), id: String(c._id), name: c.name || c.organisationName || '—', city: c.city || '' }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const q = query.trim().toLowerCase();
  const found = q ? centres.filter(c => `${c.name} ${c.city}`.toLowerCase().includes(q)) : centres;
  const view = pageOf(found, page);
  const totals = Object.fromEntries(Object.keys(NOTHING).map(k => [k, sumOf(centres, k)]));

  return (
    <div className="space-y-4">
      {data && (
        <Card><CardContent className="grid grid-cols-2 gap-x-6 gap-y-4 p-4 sm:grid-cols-3 lg:grid-cols-5">
          <Stat label="Centres" value={centres.length} />
          <Stat label="Students" value={totals.students} />
          <Stat label="Enrolled" value={totals.enrolled} />
          <Stat label="Rejected / cancelled" value={totals.rejected} />
          {moneyTiles(totals)}
        </CardContent></Card>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchBox value={query} onChange={onQuery} placeholder="Search centre by name or city…" />
        <DownloadBtn path="/payment-desk/export/ledger.csv" params={allTime({ view: 'center' })} />
      </div>

      <div className={TABLE_WRAP}>
        {loading && !data ? <Spinner /> : (
          <table className="w-full min-w-[980px] text-sm">
            <Head labels={['#', 'Centre', 'Students', 'Total amount', 'Paid', 'Balance', 'Doc charges', 'Doc paid', 'Doc balance', 'Adjust']} right={['Students', 'Total amount', 'Paid', 'Balance', 'Doc charges', 'Doc paid', 'Doc balance']} />
            <tbody>
              {view.rows.length === 0 && <tr><td colSpan={10} className="p-10 text-center text-slate-400">{q ? `No centre matches “${query.trim()}”` : 'No centres yet'}</td></tr>}
              {view.rows.map((r, i) => (
                <tr key={r.id} className={ROW_CLICK} onClick={() => onOpen(r.id)} title={`Open the students of ${r.name}`}>
                  <td className={cn(CELL, 'w-10 text-xs text-slate-400')}>{view.start + i + 1}</td>
                  <td className={CELL}>
                    <button type="button" className="text-left font-medium hover:text-indigo-700 hover:underline">{r.name}</button>
                    {r.city && <div className="text-xs text-slate-500">{r.city}</div>}
                  </td>
                  <td className={cn(CELL, NUM)}>
                    <div className={cn('font-medium', !r.students && 'text-slate-300')}>{r.students}</div>
                    {r.students > 0 && <div className="whitespace-nowrap text-[11px] text-slate-500">{r.enrolled} enrolled{r.rejected > 0 && ` · ${r.rejected} rejected`}</div>}
                  </td>
                  <td className={cn(CELL, NUM)}>{fmt(r.total)}</td>
                  <td className={cn(CELL, NUM, 'text-emerald-700')}>{fmt(r.paid)}</td>
                  <td className={cn(CELL, NUM, 'font-semibold', r.balance > 0 && 'text-red-600')}>{fmt(r.balance)}</td>
                  <DocCells r={r} />
                  <td className={cn(CELL, ACT_TD)} onClick={e => e.stopPropagation()}>
                    <Button size="sm" variant="outline" className="h-8 px-2 text-xs" title={`Adjust a payment of ${r.name}`} onClick={() => setAdjusting(r.id)}><Scale className="mr-1 h-3.5 w-3.5" />Adjust</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <PagerBar page={view.page} pages={view.pages} total={found.length} onPage={onPage} />

      {adjusting && <SettlementDialog initialCenterId={adjusting} onClose={() => setAdjusting('')} onSaved={() => { setAdjusting(''); reload(); }} />}
    </div>
  );
}

function CentreStudents({ centerId, onBack }) {
  const meta = useMeta();
  const centre = (meta?.centers || []).find(c => String(c._id) === centerId);
  const name = centre?.name || centre?.organisationName || 'Centre';
  const { data, loading, reload } = useDeskData(() => deskApi.ledger(allTime({ view: 'student', centerId })), [centerId]);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [adjusting, setAdjusting] = useState(null);       // null | { studentId } ('' = choose in the dialog)
  useEffect(() => { window.scrollTo(0, 0); }, []);

  const students = data?.rows || [];
  const q = query.trim().toLowerCase();
  const found = q ? students.filter(s => `${s.name} ${s.enrollmentNumber} ${s.course}`.toLowerCase().includes(q)) : students;
  const view = pageOf(found, page);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="outline" onClick={onBack}><ArrowLeft className="mr-1 h-4 w-4" />All centres</Button>
        <h2 className="text-lg font-semibold text-slate-900">{name}{centre?.city && <span className="ml-2 text-sm font-normal text-slate-500">{centre.city}</span>}</h2>
      </div>

      {data && (
        <Card><CardContent className="grid grid-cols-2 gap-x-6 gap-y-4 p-4 sm:grid-cols-4 xl:grid-cols-7">
          <Stat label="Students" value={data.totals.students} />
          {moneyTiles(data.totals)}
        </CardContent></Card>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button className="bg-gradient-to-r from-indigo-600 to-violet-600 font-semibold" onClick={() => setAdjusting({ studentId: '' })}><Scale className="mr-1.5 h-4 w-4" />Adjust payment</Button>
        <SearchBox value={query} onChange={v => { setQuery(v); setPage(1); }} placeholder="Search student by name, enrollment or course…" />
        <div className="ml-auto"><DownloadBtn path="/payment-desk/export/ledger.csv" params={allTime({ view: 'student', centerId })} /></div>
      </div>

      <div className={TABLE_WRAP}>
        {loading && !data ? <Spinner /> : (
          <table className="w-full min-w-[1100px] text-sm">
            <Head labels={['#', 'Student', 'Course', 'Total amount', 'Paid', 'Balance', 'Doc charges', 'Doc paid', 'Doc balance', 'Documents', 'Adjust']} right={['Total amount', 'Paid', 'Balance', 'Doc charges', 'Doc paid', 'Doc balance']} />
            <tbody>
              {view.rows.length === 0 && <tr><td colSpan={11} className="p-10 text-center text-slate-400">{q ? `No student matches “${query.trim()}”` : 'This centre has no students yet'}</td></tr>}
              {view.rows.map((r, i) => (
                <tr key={r.studentId} className={ROW}>
                  <td className={cn(CELL, 'w-10 text-xs text-slate-400')}>{view.start + i + 1}</td>
                  <td className={CELL}><div className="font-medium">{r.name}</div><div className="text-xs text-slate-500">{r.enrollmentNumber}</div></td>
                  <td className={CELL}>
                    <div>{r.course}</div>
                    <Pill>{statusText(r.status)}</Pill>
                    {r.reason && !r.enrollmentNumber && <div className="mt-0.5 text-[11px] text-slate-500">{r.reason}</div>}
                  </td>
                  <td className={cn(CELL, NUM)}>{fmt(r.total)}</td>
                  <td className={cn(CELL, NUM, 'text-emerald-700')}>{fmt(r.paid)}</td>
                  <td className={cn(CELL, NUM, 'font-semibold', r.balance > 0 && 'text-red-600')}>{fmt(r.balance)}</td>
                  <DocCells r={r} />
                  <td className={cn(CELL, 'min-w-48')}>
                    {(r.docItems || []).length === 0 && <span className="text-slate-300">—</span>}
                    {(r.docItems || []).map((x, n) => (
                      <div key={n} className="text-[11px] text-slate-500">{x.name} · <span className="text-slate-600">{statusText(x.status)}</span>{x.charge > 0 && <> · {fmt(x.paid)} of {fmt(x.charge)}</>}</div>
                    ))}
                  </td>
                  <td className={cn(CELL, ACT_TD)}>
                    {r.balance > 0 && <Button size="sm" variant="outline" className="h-8 px-2 text-xs" onClick={() => setAdjusting({ studentId: String(r.studentId) })}><Scale className="mr-1 h-3.5 w-3.5" />Adjust</Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <PagerBar page={view.page} pages={view.pages} total={found.length} onPage={setPage} />

      {adjusting && <SettlementDialog initialCenterId={centerId} initialStudentId={adjusting.studentId} onClose={() => setAdjusting(null)} onSaved={() => { setAdjusting(null); reload(); }} />}
    </div>
  );
}

export default function CentreLedger() {
  const [search, setSearch] = useSearchParams();
  const opened = /^[a-f0-9]{24}$/i.test(search.get('centre') || '') ? search.get('centre') : '';
  // the centre list's search and page are kept here, so coming back from a centre lands where you were
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  if (opened) return <CentreStudents key={opened} centerId={opened} onBack={() => setSearch({})} />;
  return <CentreList query={query} onQuery={v => { setQuery(v); setPage(1); }} page={page} onPage={setPage} onOpen={id => setSearch({ centre: id })} />;
}
