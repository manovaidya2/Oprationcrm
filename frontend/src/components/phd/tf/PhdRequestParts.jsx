import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Building2, CalendarClock, Check, Copy, ExternalLink, FileText, Loader2, Mail, Phone } from 'lucide-react';
import { toast } from 'sonner';
import { MEDIA } from '@/lib/api';
import { useLiveRefresh } from '@/lib/realtime';
import { PHD_TOPICS, phdDetailGroups, phdTopic } from '@/lib/phd';
import { PhdCard, PhdQualifications } from '@/components/phd/team/PhdScholarParts';
import { PhdTimelineView } from '../PhdTimelineView';
import { PhdTfPhoto } from './PhdTfPhoto';

// ── the parts of a Research Work request's page that the TF Panel and the Research Work Coordinator share. No money is on it. ──

const linkBtn = 'inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-violet-300 bg-white px-3.5 text-sm font-semibold text-violet-800 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600';

function CopyButton({ text }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); }
    catch { toast.error('Could not copy. Select the number and copy it.'); }
  };
  return <button type="button" onClick={copy} className={linkBtn}>{done ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{done ? 'Copied' : 'Copy'}</button>;
}

// a file that opens in a new tab
export function FileLink({ file }) {
  return (
    <a href={`${MEDIA}${file.fileUrl}`} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5 hover:border-violet-400 hover:bg-violet-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-100 text-violet-800"><FileText className="h-4 w-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-slate-900">{file.name || file.fileName || 'Document'}</span>
        <span className="block truncate text-xs text-slate-500">{[file.name && file.fileName, file.sizeKb > 0 && `${file.sizeKb} KB`].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="shrink-0 text-sm font-semibold text-violet-800">Open</span>
    </a>
  );
}

// Loads one request, and again when something changes. get(id): the call; onLoaded(request): once after each load.
// children(request, setRequest): the page
export function PhdRequestLoader({ id, get, onLoaded, onBack, backLabel, children }) {
  const [scholar, setScholar] = useState(null);
  const [failed, setFailed] = useState('');
  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    get(id)
      .then(fresh => { if (alive) { setScholar(fresh); setFailed(''); onLoaded?.(fresh); } })
      .catch(e => { if (alive) setFailed(e.message || 'Could not load the request'); });
    return () => { alive = false; };
  }, [id, tick, get, onLoaded]);
  useLiveRefresh(['phd'], load, undefined, 1000);   // the two desks work on it together: what one does shows at the other at once
  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:text-teal-900">
        <ArrowLeft className="h-4 w-4" />{backLabel}
      </button>
      {scholar ? (
        <>
          {scholar.cancelled && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">The admission of this scholar is cancelled. No work is to be done on this request.</p>}
          {children(scholar, setScholar)}
        </>
      ) : failed
        ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{failed} <button type="button" onClick={load} className="ml-2 font-semibold underline">Try again</button></div>
        : <div className="flex h-48 items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-teal-600" /></div>}
    </div>
  );
}

// the scholar on top; tag: what the page is about; children: the bar under it (where the request is, and what to do).
// plain: only the name and the subject (the Research Work Coordinator needs nothing else of the student)
export function PhdRequestHeader({ scholar, tag = 'Research Work', plain, children }) {
  return (
    <header className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="flex items-start gap-4 p-5">
        {!plain && <PhdTfPhoto src={scholar.photo} name={scholar.name} className="h-20 w-16 rounded-lg" letterClass="bg-violet-100 text-2xl text-violet-800" />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{scholar.name}</h1>
            <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-semibold text-violet-800">{tag}</span>
          </div>
          <p className="mt-1 text-sm text-slate-700">{[scholar.subject && `PhD in ${scholar.subject}`, !plain && scholar.universityName, !plain && scholar.session && `Session ${scholar.session}`].filter(Boolean).join(' · ')}</p>
          {!plain && <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
            <span className="flex items-center gap-1.5 font-medium text-slate-800"><Building2 className="h-3.5 w-3.5 text-slate-500" />{[scholar.center?.name, scholar.center?.city].filter(Boolean).join(', ') || 'Centre not found'}</span>
            {scholar.phone && <span className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" />{scholar.phone}</span>}
            {scholar.email && <span className="flex min-w-0 items-center gap-1.5 break-all"><Mail className="h-3.5 w-3.5 shrink-0" />{scholar.email}</span>}
          </div>}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-3">{children}</div>
    </header>
  );
}

// ORCID iD, the document of the request, and the Research Work's timeline beside them. about: the line under the heading
export function PhdRequestWork({ scholar, about, children }) {
  const { work } = scholar;
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
      <section className="overflow-hidden rounded-2xl border border-violet-200 bg-white xl:col-span-2">
        <div className="border-b border-violet-100 bg-violet-50/70 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">Research Work</h2>
          <p className="mt-0.5 text-xs text-slate-600">{about}</p>
        </div>
        <div className="divide-y divide-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <div>
              <div className="text-xs font-medium text-slate-500">ORCID iD</div>
              <div className="mt-0.5 text-2xl font-bold tabular-nums tracking-tight text-slate-900">{work.orcidId}</div>
            </div>
            <div className="flex gap-2">
              <CopyButton text={work.orcidId} />
              <a href={`https://orcid.org/${work.orcidId}`} target="_blank" rel="noreferrer" className={linkBtn}><ExternalLink className="h-4 w-4" />Open on orcid.org</a>
            </div>
          </div>
          {children}
          <div className="px-5 py-4">
            <div className="text-xs font-medium text-slate-500">Research Work document</div>
            {work.document ? <div className="mt-2"><FileLink file={work.document} /></div>
              : <p className="mt-0.5 text-base font-semibold text-slate-400">Not uploaded</p>}
          </div>
        </div>
      </section>
      <PhdCard title="Research Work timeline" about="2 phases">
        {scholar.workTimeline
          ? <PhdTimelineView work timeline={scholar.workTimeline} now={scholar.workTimelineNow} cancelled={scholar.cancelled} />
          : <p className="flex items-center gap-2 text-sm text-slate-600"><CalendarClock className="h-4 w-4 shrink-0" />The timeline is not made yet.</p>}
      </PhdCard>
    </div>
  );
}

function Rows({ rows, wide = '' }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-3">
      {rows.map(([label, value, none]) => (
        <div key={label} className={`min-w-0 ${label === wide ? 'col-span-2 md:col-span-3' : ''}`}>
          <dt className="text-xs text-slate-500">{label}</dt>
          <dd className={`break-words text-sm font-medium ${value ? 'text-slate-900' : 'text-slate-400'}`}>{value || none || 'Not filled'}</dd>
        </div>
      ))}
    </dl>
  );
}

// the scholar's details
export function PhdRequestStudent({ scholar }) {
  // the Aadhaar number does not come here
  const groups = phdDetailGroups(scholar).map(g => ({ ...g, rows: g.rows.filter(([label]) => label !== 'Aadhaar number') }));
  groups.find(g => g.title === 'PhD').rows.push(['Enrollment number', scholar.enrollmentNumber || '', 'Not given yet']);
  return (
    <PhdCard title="Student details">
      <div className="space-y-5">
        {groups.map(group => (
          <div key={group.title}>
            <h3 className="mb-2 text-xs font-semibold text-slate-500">{group.title}</h3>
            <Rows rows={group.rows} wide="Address" />
          </div>
        ))}
        {(scholar.qualifications || []).length > 0 && (
          <div>
            <h3 className="mb-2 text-xs font-semibold text-slate-500">Qualifications</h3>
            <PhdQualifications rows={scholar.qualifications} />
          </div>
        )}
      </div>
    </PhdCard>
  );
}

// the topics, to read: what goes to the Research Work Coordinator with a request, and what is shown there
export function PhdRequestFilled({ scholar }) {
  const rows = PHD_TOPICS.map(([key, label]) => [label, phdTopic(scholar, key)]);
  return (
    <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white px-4">
      {rows.map(([label, value]) => (
        <div key={label} className="py-2.5 sm:grid sm:grid-cols-[11rem_1fr] sm:gap-4">
          <dt className="text-xs leading-5 text-slate-500">{label}</dt>
          <dd className={`whitespace-pre-line break-words text-sm font-semibold ${value ? 'text-slate-900' : 'text-slate-400'}`}>{value || 'Not filled'}</dd>
        </div>
      ))}
    </dl>
  );
}

// a note one desk wrote to the other
export function PhdDeskNote({ title, note, tone = 'violet' }) {
  const look = tone === 'orange' ? 'border-orange-300 bg-orange-50' : 'border-violet-200 bg-violet-50/60';
  return (
    <div className={`rounded-xl border px-4 py-3 ${look}`}>
      <div className="text-xs font-semibold text-slate-600">{title}</div>
      <p className="mt-1 whitespace-pre-line break-words text-sm font-medium text-slate-900">{note}</p>
    </div>
  );
}
