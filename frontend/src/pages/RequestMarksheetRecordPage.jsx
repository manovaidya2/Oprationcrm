import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarRange, Check, Loader2, Plus, RotateCcw, Search, Send, Table2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { marksheetRecordApi } from '@/lib/api';
import { PagerBar } from '@/components/PagerBar';
import { useLiveRefresh } from '@/lib/realtime';
import { refreshNavCounts } from '@/lib/navCounts';

// Request Marksheet Record (Inventory): every student and their marksheets as one sheet — in the New Inventory,
// requested from the university, or missing. Tick missing marksheets (any students) and request them from the
// university together; they then go through the usual flow on Marksheet Requests (received → correction check →
// New Inventory).

const COLUMNS = [
  { name: 'Marksheet Year One', label: 'Year 1' },
  { name: 'Marksheet Year Two', label: 'Year 2' },
  { name: 'Marksheet Year Three', label: 'Year 3' },
  { name: 'Marksheet Year Four', label: 'Year 4' },
  { name: 'Marksheet Year Five', label: 'Year 5' },
  { name: 'Consolidated Marksheet', label: 'Consolidated' },
  { name: 'Final Marksheet', label: 'Final' },
];
const OTHER_OPTIONS = ['Simple Transcript', 'WES Transcript', 'Duplicate Marksheet', 'Coursework Marksheet'];
const keyOf = n => String(n || '').trim().toLowerCase().replace(/\s+/g, ' ');
const MAIN_KEYS = new Set(COLUMNS.map(c => keyOf(c.name)));
const ALL = 'all';

const fmtDate = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

// what a marksheet cell can show (one look for every cell: same box, same font)
const STATE = {
  office:     { label: 'In inventory',             tone: 'border-emerald-200 bg-emerald-50 text-emerald-700', hint: 'In the New Inventory (office)' },
  check:      { label: 'In inventory · check',     tone: 'border-orange-200 bg-orange-50 text-orange-700',   hint: 'In the New Inventory — waiting for its correction check' },
  correction: { label: 'At uni for correction',    tone: 'border-rose-200 bg-rose-50 text-rose-700',         hint: 'Sent back to the university for correction' },
  sent:       { label: 'Sent to centre',           tone: 'border-teal-200 bg-teal-50 text-teal-700',         hint: 'In the New Inventory — sent to the centre' },
  received:   { label: 'With centre',              tone: 'border-teal-200 bg-teal-50 text-teal-700',         hint: 'In the New Inventory — received by the centre' },
  university: { label: 'Requested to university',  tone: 'border-blue-200 bg-blue-50 text-blue-700',         hint: 'Requested from the university — mark it received on Marksheet Requests' },
  inventory:  { label: 'Counselor asked',          tone: 'border-sky-200 bg-sky-50 text-sky-700',            hint: 'A counselor asked the Inventory for it — tick to request it from the university' },
  centre:     { label: 'Centre request',           tone: 'border-slate-200 bg-slate-100 text-slate-600',     hint: "The centre's request — still with the counselor / accountant" },
};
const LEGEND = ['office', 'check', 'correction', 'received', 'university', 'inventory', 'centre'];

// the state of one marksheet of one student
function cellOf(s, key) {
  const item = s.items.find(i => i.key === key);
  if (item) return { state: item.place, at: item.at, name: item.name };
  const reqs = s.requests.filter(r => r.key === key);
  const uni = reqs.find(r => r.stage === 'university');
  if (uni) return { state: 'university', at: uni.at, name: uni.name, urgent: uni.urgent };
  const asked = reqs.find(r => r.stage === 'inventory');
  if (asked) return { state: 'inventory', at: asked.at, name: asked.name, urgent: asked.urgent, tickable: s.canRequest };
  const centre = reqs.find(r => r.stage === 'centre');
  if (centre) return { state: 'centre', at: centre.at, name: centre.name };
  return { state: 'missing', tickable: s.canRequest };
}

// marksheets outside the main columns (semester marksheets, transcripts…)
function othersOf(s) {
  const seen = new Map();
  s.items.filter(i => !MAIN_KEYS.has(i.key)).forEach(i => seen.set(i.key, { name: i.name, state: i.place, at: i.at }));
  s.requests.filter(r => !MAIN_KEYS.has(r.key) && !seen.has(r.key)).forEach(r => seen.set(r.key, { name: r.name, state: r.stage, at: r.at }));
  return [...seen.values()];
}

const selKey = (studentId, key) => `${studentId}|${key}`;

const EMPTY_FILTERS = { search: '', centerId: ALL, universityId: ALL, show: 'all', enrolledFrom: '', enrolledTo: '', submittedFrom: '', submittedTo: '' };

// fixed column widths: every box of a column is the same size
const W = { no: 'w-16', student: 'w-56', enr: 'w-36', course: 'w-32', centre: 'w-44', uni: 'w-32', date: 'w-28', sheet: 'w-44', other: 'w-60' };
// the first three columns stay in place while the sheet scrolls sideways
const STICKY = { no: 'sticky left-0', student: 'sticky left-16', enr: 'sticky left-[288px] shadow-[1px_0_0_0_rgb(203_213_225)]' };
const TH = 'h-11 border-b border-r border-slate-200 bg-slate-100 px-3 text-left align-middle text-[12px] font-semibold text-slate-700';
const TD = 'h-12 border-b border-r border-slate-200 px-3 align-middle text-[12px] text-slate-700';

export default function RequestMarksheetRecordPage() {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [searchText, setSearchText] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [selected, setSelected] = useState({});     // selKey -> { studentId, student, name }
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [otherFor, setOtherFor] = useState(null);   // student for "request other marksheets"
  const [otherTicks, setOtherTicks] = useState([]);
  const [otherName, setOtherName] = useState('');

  const reload = () => setReloadKey(k => k + 1);
  const setFilter = (k, v) => { setFilters(f => ({ ...f, [k]: v })); setPage(1); };

  // search: wait until typing stops
  useEffect(() => {
    if (filters.search === searchText) return undefined;
    const t = setTimeout(() => { setFilters(f => ({ ...f, search: searchText })); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [searchText, filters.search]);

  useEffect(() => {
    let alive = true;
    const params = { page, limit, show: filters.show };
    if (filters.search.trim()) params.search = filters.search.trim();
    if (filters.centerId !== ALL) params.centerId = filters.centerId;
    if (filters.universityId !== ALL) params.universityId = filters.universityId;
    ['enrolledFrom', 'enrolledTo', 'submittedFrom', 'submittedTo'].forEach(k => { if (filters[k]) params[k] = filters[k]; });
    marksheetRecordApi.list(params)
      .then(d => { if (alive) setData(d); })
      .catch(e => { if (alive) toast.error(e.message || 'Could not load the record'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [filters, page, limit, reloadKey]);
  useLiveRefresh(['documents'], reload);   // received / checked / requested by another login

  const students = useMemo(() => data?.students || [], [data]);
  const selectedList = Object.values(selected);
  const selectedStudents = new Set(selectedList.map(x => x.studentId)).size;
  const activeFilters = Object.entries(filters).filter(([k, v]) => v !== EMPTY_FILTERS[k]).length;

  const toggle = (s, name, on) => setSelected(prev => {
    const next = { ...prev };
    const k = selKey(s._id, keyOf(name));
    if (on) next[k] = { studentId: s._id, student: s.name, name }; else delete next[k];
    return next;
  });
  const tickables = s => COLUMNS.filter(c => cellOf(s, keyOf(c.name)).tickable);
  const rowAll = s => tickables(s).length > 0 && tickables(s).every(c => selected[selKey(s._id, keyOf(c.name))]);
  const toggleRow = (s, on) => tickables(s).forEach(c => toggle(s, c.name, on));
  const colTickable = c => students.filter(s => cellOf(s, keyOf(c.name)).tickable);
  const colAll = c => colTickable(c).length > 0 && colTickable(c).every(s => selected[selKey(s._id, keyOf(c.name))]);
  const toggleCol = (c, on) => colTickable(c).forEach(s => toggle(s, c.name, on));

  async function send(items, after) {
    setBusy(true);
    try {
      const res = await marksheetRecordApi.request(items);
      const n = res.requested?.length || 0;
      if (n) toast.success(`${n} marksheet${n === 1 ? '' : 's'} requested from the university`);
      (res.failed || []).slice(0, 6).forEach(f => toast.error(`${f.student} — ${f.name}: ${f.error}`));
      if ((res.failed || []).length > 6) toast.error(`${res.failed.length - 6} more not requested`);
      after?.();
      refreshNavCounts();
      reload();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  }
  const requestSelected = () => send(selectedList.map(x => ({ studentId: x.studentId, name: x.name })), () => { setSelected({}); setConfirming(false); });

  function openOther(s) { setOtherFor(s); setOtherTicks([]); setOtherName(''); }
  const requestOther = () => {
    const names = [...otherTicks, ...otherName.split(',').map(n => n.trim()).filter(Boolean)];
    if (!names.length) return toast.error('Tick or type a marksheet');
    send(names.map(name => ({ studentId: otherFor._id, name })), () => setOtherFor(null));
  };

  const groupedSelection = useMemo(() => {
    const m = new Map();
    selectedList.forEach(x => { if (!m.has(x.studentId)) m.set(x.studentId, { student: x.student, names: [] }); m.get(x.studentId).names.push(x.name); });
    return [...m.values()];
  }, [selectedList]);

  return (
    <div className="space-y-4 pb-24">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900"><Table2 className="h-6 w-6 text-indigo-600"/>Request Marksheet Record</h1>
          <p className="text-sm text-slate-500">Every student and their marksheets. Tick the ones not in the inventory and request them from the university together — then receive and check them on Marksheet Requests.</p>
        </div>
        <Button asChild variant="outline"><Link to="/marksheet-requests">Marksheet Requests</Link></Button>
      </header>

      {/* filters */}
      <section aria-label="Filters" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex h-10 min-w-[260px] flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-slate-400">
            <Search className="h-4 w-4"/>
            <input type="search" value={searchText} onChange={e => setSearchText(e.target.value)} placeholder="Search student, enrollment no., phone"
              aria-label="Search" className="flex-1 bg-transparent text-sm text-slate-900 outline-none"/>
          </label>
          <div className="w-52">
            <Label className="text-xs text-slate-500">Centre</Label>
            <Select value={filters.centerId} onValueChange={v => setFilter('centerId', v)}>
              <SelectTrigger className="mt-1 h-10"><SelectValue/></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All centres</SelectItem>
                {(data?.options?.centres || []).map(c => <SelectItem key={c._id} value={c._id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="w-48">
            <Label className="text-xs text-slate-500">University</Label>
            <Select value={filters.universityId} onValueChange={v => setFilter('universityId', v)}>
              <SelectTrigger className="mt-1 h-10"><SelectValue/></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All universities</SelectItem>
                {(data?.options?.universities || []).map(u => <SelectItem key={u._id} value={u._id}>{u.shortName || u.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="block text-xs text-slate-500">Students</Label>
            <div role="tablist" aria-label="Students" className="mt-1 inline-flex h-10 items-center rounded-xl bg-slate-100 p-1">
              {[['all', 'All'], ['enrolled', 'With enrollment no.'], ['requested', 'Requested']].map(([k, label]) => (
                <button key={k} type="button" role="tab" aria-selected={filters.show === k} onClick={() => setFilter('show', k)}
                  className={`h-8 rounded-lg px-3 text-sm font-semibold ${filters.show === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}>{label}</button>
              ))}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          {[['enrolled', 'Enrollment date'], ['submitted', 'Submitted date (admission)']].map(([p, label]) => (
            <fieldset key={p} className="flex items-end gap-2">
              <legend className="mb-1 flex items-center gap-1 text-xs text-slate-500"><CalendarRange className="h-3.5 w-3.5"/>{label}</legend>
              <Input type="date" aria-label={`${label} from`} value={filters[`${p}From`]} max={filters[`${p}To`] || undefined} onChange={e => setFilter(`${p}From`, e.target.value)} className="h-10 w-40"/>
              <span className="pb-2.5 text-xs text-slate-400">to</span>
              <Input type="date" aria-label={`${label} to`} value={filters[`${p}To`]} min={filters[`${p}From`] || undefined} onChange={e => setFilter(`${p}To`, e.target.value)} className="h-10 w-40"/>
            </fieldset>
          ))}
          <div className="ml-auto flex items-end gap-2">
            <div className="w-28">
              <Label className="text-xs text-slate-500">Rows per page</Label>
              <Select value={String(limit)} onValueChange={v => { setLimit(Number(v)); setPage(1); }}>
                <SelectTrigger className="mt-1 h-10"><SelectValue/></SelectTrigger>
                <SelectContent>{[50, 100, 200].map(n => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <Button variant="outline" className="h-10" disabled={!activeFilters && !searchText} onClick={() => { setFilters(EMPTY_FILTERS); setSearchText(''); setPage(1); }}>
              <RotateCcw className="mr-1.5 h-4 w-4"/>Reset{activeFilters ? ` (${activeFilters})` : ''}
            </Button>
          </div>
        </div>
      </section>

      {/* legend + count */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
          {LEGEND.map(k => <span key={k} title={STATE[k].hint} className={`rounded-md border px-2 py-0.5 font-semibold ${STATE[k].tone}`}>{STATE[k].label}</span>)}
          <span className="rounded-md border border-dashed border-slate-300 px-2 py-0.5 font-semibold text-slate-500">Not available — tick to request</span>
        </div>
        <div className="text-sm text-slate-500">
          {loading && !data ? 'Loading…' : <>{data?.total ?? 0} student{data?.total === 1 ? '' : 's'}{data?.pages > 1 ? ` · page ${data.page} of ${data.pages}` : ''}</>}
        </div>
      </div>

      {/* the sheet */}
      <section aria-label="Marksheet record" className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading && data && <div className="absolute right-3 top-3 z-30"><Loader2 className="h-4 w-4 animate-spin text-slate-400"/></div>}
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-max table-fixed border-separate border-spacing-0 font-sans">
            <thead className="sticky top-0 z-20">
              <tr>
                <th className={`${TH} ${W.no} ${STICKY.no} z-30 text-center`}>#</th>
                <th className={`${TH} ${W.student} ${STICKY.student} z-30`}>Student</th>
                <th className={`${TH} ${W.enr} ${STICKY.enr} z-30`}>Enrollment no.</th>
                {COLUMNS.map(c => (
                  <th key={c.name} className={`${TH} ${W.sheet}`} title={c.name}>
                    <label className="flex cursor-pointer items-center justify-between gap-2">
                      <span>{c.label}</span>
                      <input type="checkbox" aria-label={`Tick every missing ${c.name} on this page`} disabled={!colTickable(c).length}
                        checked={colAll(c)} onChange={e => toggleCol(c, e.target.checked)} className="h-4 w-4 accent-indigo-600 disabled:opacity-30"/>
                    </label>
                  </th>
                ))}
                <th className={`${TH} ${W.other}`}>Other marksheets</th>
                <th className={`${TH} ${W.course}`}>Course</th>
                <th className={`${TH} ${W.centre}`}>Centre</th>
                <th className={`${TH} ${W.uni}`}>University</th>
                <th className={`${TH} ${W.date}`}>Enrolled on</th>
                <th className={`${TH} ${W.date}`}>Submitted on</th>
              </tr>
            </thead>
            <tbody>
              {!students.length ? (
                <tr><td colSpan={9 + COLUMNS.length} className="h-40 text-center text-sm text-slate-500">{loading ? 'Loading…' : 'No students match these filters'}</td></tr>
              ) : students.map((s, i) => {
                const zebra = i % 2 ? 'bg-slate-50' : 'bg-white';
                const others = othersOf(s);
                const rowTicks = tickables(s).length;
                return (
                  <tr key={s._id} className={`${zebra} hover:bg-indigo-50/40`}>
                    <td className={`${TD} ${W.no} ${zebra} ${STICKY.no} z-10 px-2 tabular-nums text-slate-500`}>
                      <div className="flex items-center justify-between gap-1">
                        <span>{(data.page - 1) * data.limit + i + 1}</span>
                        {rowTicks > 0 && (
                          <input type="checkbox" aria-label={`Tick every missing marksheet of ${s.name}`} title="Tick every missing marksheet of this student"
                            checked={rowAll(s)} onChange={e => toggleRow(s, e.target.checked)} className="h-4 w-4 accent-indigo-600"/>
                        )}
                      </div>
                    </td>
                    <td className={`${TD} ${W.student} ${zebra} ${STICKY.student} z-10`}>
                      <Link to={`/new-inventory/${s._id}`} title={`${s.name} — open in the New Inventory`} className="block truncate font-semibold text-slate-900 hover:text-indigo-700 hover:underline">{s.name}</Link>
                    </td>
                    <td className={`${TD} ${W.enr} ${zebra} ${STICKY.enr} z-10 truncate tabular-nums`} title={s.enrollmentNumber || 'No enrollment number yet'}>
                      {s.enrollmentNumber || <span className="text-slate-400">Not yet</span>}
                    </td>
                    {COLUMNS.map(c => {
                      const cell = cellOf(s, keyOf(c.name));
                      const k = selKey(s._id, keyOf(c.name));
                      const on = !!selected[k];
                      return (
                        <td key={c.name} className={`${TD} ${W.sheet} px-2`}>
                          {cell.tickable ? (
                            <button type="button" aria-pressed={on} onClick={() => toggle(s, cell.name || c.name, !on)}
                              title={on ? 'Ticked — will be requested from the university' : cell.state === 'inventory' ? STATE.inventory.hint : `Not in the inventory — tick to request ${c.name}`}
                              className={`flex h-8 w-full items-center justify-center gap-1.5 rounded-md border text-[12px] font-semibold transition-colors ${on
                                ? 'border-indigo-600 bg-indigo-600 text-white'
                                : cell.state === 'inventory' ? `${STATE.inventory.tone} hover:border-sky-400` : 'border-dashed border-slate-300 text-slate-500 hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-700'}`}>
                              <span className={`flex h-3.5 w-3.5 items-center justify-center rounded-sm border ${on ? 'border-white bg-white text-indigo-600' : 'border-current'}`}>{on && <Check className="h-3 w-3"/>}</span>
                              {on ? 'Selected' : cell.state === 'inventory' ? 'Counselor asked' : 'Request'}
                            </button>
                          ) : cell.state === 'missing' ? (
                            <div title="No enrollment number (or university) yet — cannot be requested" className="flex h-8 w-full items-center justify-center rounded-md border border-dashed border-slate-200 text-[12px] text-slate-300">—</div>
                          ) : (
                            <div title={`${STATE[cell.state].hint}${cell.at ? ` · ${fmtDate(cell.at)}` : ''}`}
                              className={`flex h-8 w-full items-center justify-center truncate rounded-md border px-1.5 text-[12px] font-semibold ${STATE[cell.state].tone}`}>
                              {cell.urgent && <span className="mr-1 h-1.5 w-1.5 shrink-0 rounded-full bg-red-500" aria-label="urgent"/>}
                              <span className="truncate">{STATE[cell.state].label}</span>
                            </div>
                          )}
                        </td>
                      );
                    })}
                    <td className={`${TD} ${W.other} px-2`}>
                      <div className="flex items-center gap-1.5 overflow-hidden">
                        {others.slice(0, 2).map(o => (
                          <span key={o.name} title={`${o.name} — ${STATE[o.state]?.hint || ''}${o.at ? ` · ${fmtDate(o.at)}` : ''}`}
                            className={`max-w-[88px] truncate rounded-md border px-1.5 py-1 text-[12px] font-semibold ${STATE[o.state]?.tone || ''}`}>{o.name}</span>
                        ))}
                        {others.length > 2 && <span title={others.slice(2).map(o => o.name).join(', ')} className="text-[12px] font-semibold text-slate-500">+{others.length - 2}</span>}
                        {s.canRequest && (
                          <button type="button" onClick={() => openOther(s)} title="Request another marksheet (transcript, semester…)"
                            className="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-dashed border-slate-300 text-slate-500 hover:border-indigo-400 hover:text-indigo-700">
                            <Plus className="h-4 w-4"/>
                          </button>
                        )}
                        {!others.length && !s.canRequest && <span className="text-slate-300">—</span>}
                      </div>
                    </td>
                    <td className={`${TD} ${W.course} truncate`} title={[s.courseName, s.courseYear].filter(Boolean).join(' ')}>{[s.courseName, s.courseYear].filter(Boolean).join(' ') || '—'}</td>
                    <td className={`${TD} ${W.centre} truncate`} title={s.center?.name}>{s.center?.name || '—'}</td>
                    <td className={`${TD} ${W.uni} truncate`} title={s.university?.name}>{s.university?.name || '—'}</td>
                    <td className={`${TD} ${W.date} tabular-nums`}>{fmtDate(s.enrolledAt)}</td>
                    <td className={`${TD} ${W.date} tabular-nums`}>{fmtDate(s.submittedAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {data && <PagerBar page={data.page} pages={data.pages} total={data.total} loading={loading} onPage={p => { setLoading(true); setPage(p); }}/>}

      {/* what is ticked */}
      {selectedList.length > 0 && (
        <div role="toolbar" aria-label="Ticked marksheets" className="fixed inset-x-0 bottom-4 z-40 mx-auto flex w-fit max-w-[calc(100vw-2rem)] flex-wrap items-center gap-3 rounded-2xl bg-slate-900 py-2.5 pl-5 pr-2.5 text-white shadow-2xl">
          <span className="text-sm font-semibold">{selectedList.length} marksheet{selectedList.length === 1 ? '' : 's'} ticked · {selectedStudents} student{selectedStudents === 1 ? '' : 's'}</span>
          <Button size="sm" variant="ghost" className="h-9 text-slate-300 hover:bg-slate-800 hover:text-white" onClick={() => setSelected({})}><X className="mr-1 h-4 w-4"/>Clear</Button>
          <Button size="sm" className="h-9 bg-indigo-500 hover:bg-indigo-600" onClick={() => setConfirming(true)}><Send className="mr-1.5 h-4 w-4"/>Request from university</Button>
        </div>
      )}

      <Dialog open={confirming} onOpenChange={v => { if (!v) setConfirming(false); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Request {selectedList.length} marksheet{selectedList.length === 1 ? '' : 's'} from the university?</DialogTitle></DialogHeader>
          <p className="text-sm text-slate-600">They show as <b>Requested to university</b> here and on Marksheet Requests. When the university sends them, mark them received there — then the correction check, and they go into the New Inventory.</p>
          <ul className="max-h-72 divide-y overflow-y-auto rounded-xl border border-slate-200 text-sm">
            {groupedSelection.map(g => (
              <li key={g.student} className="px-3 py-2">
                <div className="font-semibold text-slate-900">{g.student}</div>
                <div className="text-xs text-slate-600">{g.names.join(' · ')}</div>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)}>Cancel</Button>
            <Button className="bg-indigo-600 hover:bg-indigo-700" disabled={busy} onClick={requestSelected}>
              {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin"/> : <Send className="mr-1.5 h-4 w-4"/>}Request from university
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!otherFor} onOpenChange={v => { if (!v) setOtherFor(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Request another marksheet — {otherFor?.name}</DialogTitle></DialogHeader>
          {otherFor && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                {OTHER_OPTIONS.map(name => {
                  const cell = cellOf(otherFor, keyOf(name));
                  const can = cell.state === 'missing' || cell.state === 'inventory';
                  return (
                    <label key={name} className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${can ? 'cursor-pointer border-slate-200 hover:bg-slate-50' : 'border-slate-100 text-slate-400'}`}>
                      <span className="flex items-center gap-2">
                        <input type="checkbox" disabled={!can} checked={otherTicks.includes(name)} className="h-4 w-4 accent-indigo-600"
                          onChange={e => setOtherTicks(t => (e.target.checked ? [...t, name] : t.filter(x => x !== name)))}/>
                        {name}
                      </span>
                      {!can && <span className="text-xs font-semibold">{STATE[cell.state]?.label}</span>}
                    </label>
                  );
                })}
              </div>
              <div>
                <Label className="text-xs text-slate-500">Another name (e.g. Semester 5 Marksheet) — several with commas</Label>
                <Input value={otherName} onChange={e => setOtherName(e.target.value)} maxLength={240} placeholder="Semester 5 Marksheet" className="mt-1"/>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOtherFor(null)}>Cancel</Button>
            <Button className="bg-indigo-600 hover:bg-indigo-700" disabled={busy || (!otherTicks.length && !otherName.trim())} onClick={requestOther}>
              {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin"/> : <Send className="mr-1.5 h-4 w-4"/>}Request from university
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
