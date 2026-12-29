import { Loader2, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import { MEDIA } from '@/lib/api';

// The pieces the PhD team's list pages share, so they look and work alike.

// the page's heading; embedded (a tab of Admin's PhD page, which has the heading already): only the line under it
export function PhdPageHead({ title, about, embedded = false }) {
  if (embedded) return about ? <p className="text-sm text-slate-500">{about}</p> : null;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold text-slate-800">{title}</h1>
        <span className="rounded-full bg-teal-700 px-2.5 py-0.5 text-xs font-bold text-white">PhD</span>
      </div>
      {about && <p className="mt-1 text-sm text-slate-500">{about}</p>}
    </div>
  );
}

// tiles: [{ label, caption, icon, tone, value }]
export function PhdStatTiles({ tiles, loading = false }) {
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {tiles.map(tile => { const { label, caption, icon: Icon, tone, value } = tile; return (
        <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-medium text-slate-500">{label}</span>
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tone}`}><Icon className="h-4 w-4" /></span>
          </div>
          <div className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-slate-900">{loading ? '–' : value}</div>
          <div className="mt-0.5 truncate text-[11px] text-slate-500" title={caption}>{caption}</div>
        </div>
      ); })}
    </div>
  );
}

// tabs: [{ key, label, count }]
export function PhdTabs({ tabs, value, onChange, label, loading = false, work = false }) {   // work: in the colour of Research Work
  return (
    <div role="tablist" aria-label={label} className="flex flex-wrap gap-1.5">
      {tabs.map(t => {
        const on = value === t.key;
        return (
          <button key={t.key} type="button" role="tab" aria-selected={on} onClick={() => onChange(t.key)}
            className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${on ? (work ? 'border-violet-700 bg-violet-700 text-white' : 'border-teal-700 bg-teal-700 text-white') : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'}`}>
            {t.label}
            {t.count != null && <span className={`rounded-full px-1.5 text-xs font-semibold tabular-nums ${on ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'}`}>{loading ? '–' : t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

// search box, with the centre filter beside it when centres are given
export function PhdFilters({ search, onSearch, placeholder, label, centres, centre, onCentre }) {
  return (
    <div className="flex flex-col gap-2 lg:flex-row">
      <div className="relative flex-1">
        <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input aria-label={label} className="h-10 border-slate-200 bg-white pl-10 text-sm placeholder:text-slate-400"
          placeholder={placeholder} value={search} onChange={e => onSearch(e.target.value)} />
      </div>
      {centres && (
        <Select value={centre} onValueChange={onCentre}>
          <SelectTrigger className="h-10 border-slate-200 bg-white lg:w-56" aria-label="Centre"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All centres</SelectItem>
            {centres.map(c => <SelectItem key={c._id} value={c._id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}

export function PhdLoading() {
  return <div className="flex h-40 items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-teal-600" /></div>;
}

export function PhdEmpty(props) {
  const { icon: Icon, title, about } = props;
  return (
    <div className="rounded-2xl border-2 border-dashed border-slate-200 py-14 text-center">
      {Icon && <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50"><Icon className="h-7 w-7 text-teal-700" /></div>}
      <p className="text-sm font-semibold text-slate-600">{title}</p>
      {about && <p className="mt-1 text-xs text-slate-500">{about}</p>}
    </div>
  );
}

// a table in a card; heads: [{ label, right }] ('' label = a column without a heading, e.g. the open arrow)
export function PhdTable({ heads, minWidth = 'min-w-[900px]', children }) {
  return (
    <div className="relative overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
      <table className={`w-full text-sm ${minWidth}`}>
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-500">
            {heads.map((h, i) => (
              <th key={h.label || i} scope="col" className={`whitespace-nowrap px-4 py-2.5 font-semibold ${h.right ? 'text-right' : ''} ${h.label ? '' : 'w-10 px-2'}`}>
                {h.label || <span className="sr-only">Open</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

// the first cell of a row: the name opens the scholar; under it the centre and one more line
export function PhdNameCell({ scholar, onOpen, line }) {
  return (
    <td className="px-4 py-3">
      <button type="button" onClick={e => { e.stopPropagation(); onOpen(scholar._id); }}
        className="text-left font-semibold text-slate-900 hover:text-teal-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600">{scholar.name}</button>
      <div className="text-xs text-slate-600">{scholar.center?.name || 'Centre not found'}{scholar.center?.city ? `, ${scholar.center.city}` : ''}</div>
      {line && <div className="text-xs text-slate-500">{line}</div>}
    </td>
  );
}

// the ORCID iD of a Research Work request, with the centre's document under it
// onFill(scholar): the PhD Coordinator fills a missing one (the scholar opens at the box for it)
export function PhdOrcidCell({ scholar, onFill }) {
  const { orcidId, document: file } = scholar.phdWork || {};
  return (
    <td className="px-4 py-3">
      {orcidId ? <div className="whitespace-nowrap tabular-nums text-slate-800">{orcidId}</div>
        : onFill ? <button type="button" onClick={e => { e.stopPropagation(); onFill(scholar._id); }}
            className="whitespace-nowrap rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500">Fill ORCID iD</button>
          : <span className="whitespace-nowrap rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">Not filled</span>}
      {file?.fileUrl && <a href={`${MEDIA}${file.fileUrl}`} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} title={file.fileName} className="mt-1 block w-fit whitespace-nowrap text-xs font-medium text-violet-800 hover:underline">Open document</a>}
    </td>
  );
}
