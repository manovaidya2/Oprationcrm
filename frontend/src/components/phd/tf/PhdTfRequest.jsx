import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Building2, CalendarClock, Check, CheckCircle2, Copy, ExternalLink, FileText, Loader2, Mail, Phone, Play, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { MEDIA, phdTfApi } from '@/lib/api';
import { refreshNavCounts } from '@/lib/navCounts';
import { useLiveRefresh } from '@/lib/realtime';
import { PHD_TF_STATUS, phdDate, phdDetailGroups, phdTfConfirmed } from '@/lib/phd';
import { PhdCard, PhdQualifications } from '@/components/phd/team/PhdScholarParts';
import { PhdTimelineView } from '../PhdTimelineView';
import { PhdTfPhoto } from './PhdTfPhoto';
import { PhdTfTopics } from './PhdTfTopics';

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
function FileLink({ file }) {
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

// Where the request is (Opened, Working, Completed) and the one step that moves it on. A completed one can be taken back.
function StatusBar({ id, work, cancelled, onDone }) {
  const [busy, setBusy] = useState(false);
  const move = async status => {
    setBusy(true);
    try { onDone(await phdTfApi.setStatus(id, status)); toast.success(`Moved to ${PHD_TF_STATUS[status].label}`); }
    catch (e) { toast.error(e.message || 'Could not change the status'); }
    finally { setBusy(false); }
  };
  const status = work.status === 'new' ? 'opened' : work.status;   // it is open now
  const by = name => (name ? ` by ${name}` : '');
  const text = {
    opened: 'The work on this request is not started yet.',
    working: `Work started on ${phdDate(work.startedAt)}${by(work.startedBy)}.`,
    completed: `Completed on ${phdDate(work.completedAt)}${by(work.completedBy)}.`,
  }[status];
  const [to, Icon, label, tone] = {
    opened:    ['working',   Play,         'Start work',      'bg-violet-700 text-white hover:bg-violet-800'],
    working:   ['completed', CheckCircle2, 'Mark completed',  'bg-emerald-700 text-white hover:bg-emerald-800'],
    completed: ['working',   Undo2,        'Back to Working', 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'],
  }[status];
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
      <p className="flex flex-wrap items-center gap-2 text-sm text-slate-700"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${PHD_TF_STATUS[status].color}`}>{PHD_TF_STATUS[status].label}</span>{text}</p>
      {!cancelled && (
        <button type="button" disabled={busy} onClick={() => move(to)}
          className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600 focus-visible:ring-offset-2 disabled:opacity-60 ${tone}`}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon className="h-4 w-4" />}{label}
        </button>
      )}
    </div>
  );
}

// One Research Work request as the TF Panel sees it: the Research Work on top (ORCID iD, document), its timeline,
// the scholar's documents and details, with the topics and the guide's name to fill. Opening it the first time moves it from New to Opened. No money is on it.
// onMoved(status): it was moved to Working or Completed here
export function PhdTfRequest({ id, onBack, onMoved }) {
  const [scholar, setScholar] = useState(null);
  const [failed, setFailed] = useState('');
  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => {
    let alive = true;
    phdTfApi.get(id)
      .then(fresh => {
        if (!alive) return;
        setScholar(fresh); setFailed('');
        if (!fresh.work.openedAt) phdTfApi.opened(id).then(refreshNavCounts).catch(() => {});   // it stays New and is moved the next time
      })
      .catch(e => { if (alive) setFailed(e.message || 'Could not load the request'); });
    return () => { alive = false; };
  }, [id, tick]);
  useLiveRefresh(['phd'], load);

  const back = (
    <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:text-teal-900">
      <ArrowLeft className="h-4 w-4" />Research Work
    </button>
  );
  if (!scholar) {
    return (
      <div className="space-y-4">
        {back}
        {failed
          ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{failed} <button type="button" onClick={load} className="ml-2 font-semibold underline">Try again</button></div>
          : <div className="flex h-48 items-center justify-center"><Loader2 className="h-7 w-7 animate-spin text-teal-600" /></div>}
      </div>
    );
  }

  const { work } = scholar;
  const file = work.document;
  // the Aadhaar number does not come here
  const groups = phdDetailGroups(scholar).map(g => ({ ...g, rows: g.rows.filter(([label]) => label !== 'Aadhaar number') }));
  groups.find(g => g.title === 'PhD').rows.push(['Enrollment number', scholar.enrollmentNumber || '']);

  return (
    <div className="space-y-4">
      {back}

      {scholar.cancelled && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">The admission of this scholar is cancelled. No work is to be done on this request.</p>}

      <header className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-start gap-4 p-5">
          <PhdTfPhoto src={scholar.photo} name={scholar.name} className="h-20 w-16 rounded-lg" letterClass="bg-violet-100 text-2xl text-violet-800" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">{scholar.name}</h1>
              <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-semibold text-violet-800">Research Work</span>
            </div>
            <p className="mt-1 text-sm text-slate-700">{[scholar.subject && `PhD in ${scholar.subject}`, scholar.universityName, scholar.session && `Session ${scholar.session}`].filter(Boolean).join(' · ')}</p>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
              <span className="flex items-center gap-1.5 font-medium text-slate-800"><Building2 className="h-3.5 w-3.5 text-slate-500" />{[scholar.center?.name, scholar.center?.city].filter(Boolean).join(', ') || 'Centre not found'}</span>
              {scholar.phone && <span className="flex items-center gap-1.5"><Phone className="h-3.5 w-3.5" />{scholar.phone}</span>}
              {scholar.email && <span className="flex min-w-0 items-center gap-1.5 break-all"><Mail className="h-3.5 w-3.5 shrink-0" />{scholar.email}</span>}
            </div>
          </div>
        </div>
        <StatusBar id={id} work={work} cancelled={scholar.cancelled} onDone={fresh => { setScholar(fresh); onMoved(fresh.work.status); }} />
      </header>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
        <section className="overflow-hidden rounded-2xl border border-violet-200 bg-white xl:col-span-2">
          <div className="border-b border-violet-100 bg-violet-50/70 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Research Work</h2>
            <p className="mt-0.5 text-xs text-slate-600">Sent to you on {phdDate(work.sentAt)}{work.askedAt ? ` · Asked by the centre on ${phdDate(work.askedAt)}` : ''}</p>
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
            {scholar.researchTopic && !phdTfConfirmed(scholar, 'synopsis') && (   // written by PhD Inventory: on the letter until the TF Panel confirms its own topic in the student details
              <div className="px-5 py-4">
                <div className="text-xs font-medium text-slate-500">Topic on the synopsis letter</div>
                <p className="mt-0.5 break-words text-base font-semibold text-slate-900">{scholar.researchTopic}</p>
              </div>
            )}
            <div className="px-5 py-4">
              <div className="text-xs font-medium text-slate-500">Research Work document</div>
              {file ? (
                <div className="mt-2"><FileLink file={file} /></div>
              ) : <p className="mt-0.5 text-base font-semibold text-slate-400">Not uploaded</p>}
            </div>
          </div>
        </section>

        <PhdCard title="Research Work timeline" about="2 phases">
          {scholar.workTimeline
            ? <PhdTimelineView work timeline={scholar.workTimeline} now={scholar.workTimelineNow} cancelled={scholar.cancelled} />
            : <p className="flex items-center gap-2 text-sm text-slate-600"><CalendarClock className="h-4 w-4 shrink-0" />The timeline is not made yet.</p>}
        </PhdCard>
      </div>

      <PhdCard title="Student documents" about="Marksheets, ID proof and the other documents the centre uploaded with the admission.">
        {(scholar.documents || []).length === 0 ? <p className="text-sm text-slate-500">No document is uploaded.</p>
          : <div className="space-y-2">{scholar.documents.map(d => <FileLink key={d._id} file={d} />)}</div>}
      </PhdCard>

      <PhdCard title="Student details">
        <div className="space-y-5">
          <PhdTfTopics scholar={scholar} onSaved={setScholar} />
          {groups.map(group => (
            <div key={group.title}>
              <h3 className="text-xs font-semibold text-slate-500">{group.title}</h3>
              <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-3">
                {group.rows.map(([label, value]) => (
                  <div key={label} className={`min-w-0 ${label === 'Address' ? 'col-span-2 md:col-span-3' : ''}`}>
                    <dt className="text-xs text-slate-500">{label}</dt>
                    <dd className={`break-words text-sm font-medium ${value ? 'text-slate-900' : 'text-slate-400'}`}>{value || (label === 'Enrollment number' ? 'Not given yet' : 'Not filled')}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
          {(scholar.qualifications || []).length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-slate-500">Qualifications</h3>
              <div className="mt-2"><PhdQualifications rows={scholar.qualifications} /></div>
            </div>
          )}
        </div>
      </PhdCard>
    </div>
  );
}
