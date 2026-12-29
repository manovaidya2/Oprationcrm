import { useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { PhdEmpty, PhdFilters, PhdLoading, PhdPageHead, PhdTable, PhdTabs } from '@/components/phd/team/PhdListParts';
import { PhdTfPhoto } from './PhdTfPhoto';

// The list of Research Work requests of a desk: tabs with their numbers, search, centre, and one row for each request.
//  - requests: from usePhdRequests
//  - tabs: [{ key, label, empty: { title, about }, dateOf(s): the newest on top }]; statusOf(s): the tab of a request
//  - columns(tab): [{ label, cell(s) }] between the scholar and "Open details"
//  - plain: the scholar is only a name (no photo, no centre): the Research Work Coordinator's list
export function PhdRequestList({ title, about, requests, tabs, statusOf, columns, plain }) {
  const { rows, tab, setTab, open } = requests;
  const [search, setSearch] = useState('');
  const [centre, setCentre] = useState('all');
  if (!rows) return <PhdLoading />;

  const centres = [...new Map(rows.filter(s => s.center?._id).map(s => [s.center._id, s.center])).values()]
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  const q = search.trim().toLowerCase();
  const found = rows.filter(s => (centre === 'all' || s.center?._id === centre)
    && (!q || [s.name, s.phone, s.subject, s.center?.name, s.work?.orcidId, s.enrollmentNumber, s.researchTopic, s.guideName, s.topics?.thesis, s.topics?.rp1, s.topics?.rp2].some(v => String(v || '').toLowerCase().includes(q))));
  const filtering = q || centre !== 'all';
  const inTabs = found.filter(s => tabs.some(t => t.key === statusOf(s)));
  const at = tabs.find(t => t.key === tab) || tabs[0];
  // the counts are of what is searched, so they show in which tab a scholar is
  const shown = found.filter(s => statusOf(s) === at.key).sort((a, b) => new Date(at.dateOf(b)) - new Date(at.dateOf(a)));
  const cells = columns(at.key);

  return (
    <div className="space-y-5">
      <PhdPageHead title={title} about={about} />

      <div className="flex flex-col gap-3">
        <PhdTabs work label={title} value={at.key} onChange={setTab} tabs={tabs.map(({ key, label }) => ({ key, label, count: found.filter(s => statusOf(s) === key).length }))} />
        <PhdFilters search={search} onSearch={setSearch} label="Search Research Work" placeholder={plain ? 'Search by scholar, subject or topic…' : 'Search by scholar, centre, subject or ORCID iD…'}
          centres={plain ? undefined : centres} centre={centre} onCentre={setCentre} />
      </div>

      {shown.length === 0 ? (
        <PhdEmpty icon={ClipboardList} title={filtering ? 'No results in this tab' : at.empty.title}
          about={!filtering ? at.empty.about : inTabs.length > 0 ? 'The scholar is in another tab: the numbers on the tabs show where' : 'Change the search or the centre'} />
      ) : (
        <PhdTable heads={[{ label: 'Scholar' }, ...cells.map(c => ({ label: c.label })), { label: '' }]}>
          {shown.map(s => (
            <tr key={s._id} onClick={() => open(s._id)} className="cursor-pointer border-b border-slate-100 align-top last:border-0 hover:bg-slate-50">
              <td className="px-4 py-3">
                <div className="flex items-start gap-3">
                  {!plain && <PhdTfPhoto src={s.photo} name={s.name} className="h-11 w-9 rounded-md" letterClass="bg-violet-100 text-sm text-violet-800" />}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" onClick={e => { e.stopPropagation(); open(s._id); }}
                        className="text-left font-semibold text-slate-900 hover:text-violet-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600">{s.name}</button>
                      {s.cancelled && <span className="whitespace-nowrap rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700">Admission cancelled</span>}
                    </div>
                    {!plain && <div className="text-xs text-slate-600">{[s.center?.name, s.center?.city].filter(Boolean).join(', ') || 'Centre not found'}</div>}
                  </div>
                </div>
              </td>
              {cells.map(c => <td key={c.label} className="px-4 py-3 text-slate-800">{c.cell(s)}</td>)}
              <td className="px-4 py-3 text-right"><span className="inline-flex h-8 items-center whitespace-nowrap rounded-lg border border-violet-300 bg-white px-3 text-xs font-semibold text-violet-800">Open details</span></td>
            </tr>
          ))}
        </PhdTable>
      )}
    </div>
  );
}
