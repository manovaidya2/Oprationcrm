import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronRight, Download, GraduationCap, ImageDown, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { phdUniversityApi } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { phdDate } from '@/lib/phd';
import { downloadPhdUniversityExcel } from '@/lib/phdUniversityExcel';
import { PHD_SCHOLAR_IMAGES, downloadPhdScholarImages } from '@/lib/phdScholarFiles';
import { PhdUniversityScholar } from '@/components/phd/university/PhdUniversityScholar';
import { PhdEmpty, PhdFilters, PhdLoading, PhdPageHead, PhdTable, PhdTabs } from '@/components/phd/team/PhdListParts';

const TABS = { pending: { label: 'To enroll', status: 'Sent_To_University', file: 'to-enroll' }, enrolled: { label: 'Enrolled', status: 'Enrolled', file: 'enrolled' } };

// The university's PhD admissions: what is approved and sent to it (To enroll), and what it has enrolled. A row opens the
// scholar (?scholar=id) with every detail, and there the university gives the enrollment number. Export Excel (every field of
// both forms) and Photos and signatures (a ZIP file) take the open tab, as searched.
export default function PhdUniversityPage() {
  const [params, setParams] = useSearchParams();
  const openId = params.get('scholar');
  const [rows, setRows] = useState(null);   // null while the first load runs
  const [tab, setTab] = useState('pending');
  const [search, setSearch] = useState('');
  const [exporting, setExporting] = useState(false);
  const [zipping, setZipping] = useState(false);

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    phdUniversityApi.list()
      .then(list => { if (alive) setRows(list || []); })
      .catch(e => { if (alive) { toast.error(e.message || 'Problem loading PhD admissions'); setRows(prev => prev || []); } });
    return () => { alive = false; };
  }, [tick]);
  useLiveRefresh(['phd'], load);

  if (!rows) return <PhdLoading />;
  const opened = openId && rows.find(s => s._id === openId);
  if (opened) {
    return <PhdUniversityScholar key={openId} scholar={opened} onBack={() => setParams({})}
      onChanged={fresh => setRows(prev => prev.map(s => (s._id === fresh._id ? fresh : s)))} />;
  }

  const inTab = key => rows.filter(s => s.status === TABS[key].status);
  const q = search.trim().toLowerCase();
  const list = inTab(tab);
  const filtered = list.filter(s => !q || [s.name, s.phone, s.subject, s.fatherName, s.enrollmentNumber].some(v => String(v || '').toLowerCase().includes(q)));
  const open = id => setParams({ scholar: id });

  async function exportTab() {
    setExporting(true);
    try { await downloadPhdUniversityExcel(filtered, TABS[tab].file, TABS[tab].label); toast.success(`${filtered.length} scholar${filtered.length === 1 ? '' : 's'} exported`); }
    catch (e) { toast.error(e.message || 'Could not make the Excel file'); }
    finally { setExporting(false); }
  }

  async function photosOfTab() {
    setZipping(true);
    try {
      const done = await downloadPhdScholarImages(filtered, TABS[tab].file);
      if (done.failed) toast.warning(`${done.files} files of ${done.scholars} scholar${done.scholars === 1 ? '' : 's'} downloaded. ${done.failed} could not be read: download again.`);
      else toast.success(`${done.files} photos and signatures of ${done.scholars} scholar${done.scholars === 1 ? '' : 's'} downloaded`);
    }
    catch (e) { toast.error(e.message || 'Could not download the photos and signatures'); }
    finally { setZipping(false); }
  }
  const anyImage = filtered.some(s => PHD_SCHOLAR_IMAGES.some(([field]) => s[field]));

  return (
    <div className="space-y-5">
      <PhdPageHead title="PhD Admissions" about="PhD admissions sent to you for enrollment. Open a scholar to see every detail and give the enrollment number." />

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PhdTabs label="PhD admissions" value={tab} onChange={setTab} tabs={Object.entries(TABS).map(([key, t]) => ({ key, label: t.label, count: inTab(key).length }))} />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={photosOfTab} disabled={zipping || !anyImage} title="The photograph and the signatures of every scholar in this list, in one ZIP file" className="h-9 border-slate-300 text-slate-800">
              {zipping ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <ImageDown className="mr-1.5 h-4 w-4" />}Photos and signatures
            </Button>
            <Button variant="outline" onClick={exportTab} disabled={exporting || filtered.length === 0} title="Every field of the Application Form and the Entrance Exam Form" className="h-9 border-slate-300 text-slate-800">
              {exporting ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />}Export Excel
            </Button>
          </div>
        </div>
        <PhdFilters search={search} onSearch={setSearch} label="Search PhD admissions" placeholder="Search by name, phone, subject or enrollment number…" />
      </div>

      {filtered.length === 0 ? (
        <PhdEmpty icon={GraduationCap} title={q ? 'No results found' : tab === 'pending' ? 'No PhD admission is waiting for enrollment' : 'No PhD scholar is enrolled yet'}
          about={q ? 'Change the search' : tab === 'pending' ? 'A PhD admission shows here when it is approved and sent to you' : 'A scholar shows here after you give the enrollment number'} />
      ) : (
        <PhdTable minWidth="min-w-[760px]" heads={[{ label: 'Scholar' }, { label: 'PhD subject' }, { label: 'Father\'s name' }, { label: tab === 'pending' ? 'Sent on' : 'Enrolled on' }, { label: 'Enrollment number' }, { label: '' }]}>
          {filtered.map(s => (
            <tr key={s._id} onClick={() => open(s._id)} className="cursor-pointer border-b border-slate-100 last:border-0 hover:bg-teal-50/40">
              <td className="px-4 py-3">
                <button type="button" onClick={e => { e.stopPropagation(); open(s._id); }} className="text-left font-semibold text-slate-900 hover:text-teal-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600">{s.name}</button>
                {s.phone && <div className="text-xs text-slate-500">{s.phone}</div>}
              </td>
              <td className="px-4 py-3 text-slate-800">{s.subject || '—'}{s.session && <div className="text-xs text-slate-500">Session {s.session}</div>}</td>
              <td className="px-4 py-3 text-slate-800">{s.fatherName || '—'}</td>
              <td className="whitespace-nowrap px-4 py-3 text-slate-800">{phdDate(tab === 'pending' ? s.sentAt : s.enrollment?.at)}</td>
              <td className="px-4 py-3">
                {s.enrollmentNumber
                  ? <span className="font-mono text-sm font-bold text-emerald-700">{s.enrollmentNumber}</span>
                  : <span className="inline-flex h-8 items-center rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white">Give number</span>}
              </td>
              <td className="px-2 py-3 text-slate-300"><ChevronRight className="h-4 w-4" /></td>
            </tr>
          ))}
        </PhdTable>
      )}
    </div>
  );
}
