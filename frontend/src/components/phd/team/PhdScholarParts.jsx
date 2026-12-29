import { useState } from 'react';
import { CalendarClock, FileText, ImageOff, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PHD_TIMELINE_STATUSES, phdIsImage } from '@/lib/phd';
import { monthText } from '@/lib/phdForms';
import { PhdTimelineView } from '../PhdTimelineView';

// ── the parts of a scholar's page that its Admission side and its Research Work side share ──

export function PhdCard({ id, title, about, aside, children, flush = false }) {
  return (
    <section id={id} className="scroll-mt-4 rounded-2xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-slate-200 px-5 py-3.5">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
          {about && <p className="mt-0.5 text-xs text-slate-500">{about}</p>}
        </div>
        {aside}
      </div>
      <div className={flush ? '' : 'p-5'}>{children}</div>
    </section>
  );
}

// the payment screenshot as a small picture; a PDF, or a file that is not on the server, shows a mark instead
export function PhdProofThumb({ src }) {
  const [broken, setBroken] = useState('');   // the address that did not load
  if (!src || !phdIsImage(src)) return <FileText className="h-6 w-6 text-slate-400" />;
  if (broken === src) return <ImageOff className="h-6 w-6 text-slate-400" />;
  return <img src={src} alt="" loading="lazy" onError={() => setBroken(src)} className="h-full w-full object-cover" />;
}

// One timeline in its own card, with its own button. kind: 'admission' | 'work'.
// canMake: the coordinator can make or change it now. onMake opens the form.
export function PhdTimelineCard({ kind, scholar, canMake, onMake }) {
  const isWork = kind === 'work';
  const timeline = isWork ? scholar.workTimeline : scholar.timeline;
  const made = !!timeline?.startDate;
  const cancelled = scholar.status === 'Cancelled';
  const sentOn = PHD_TIMELINE_STATUSES.includes(scholar.status);
  const button = isWork ? 'bg-violet-700 text-white hover:bg-violet-800' : 'bg-teal-700 text-white hover:bg-teal-800';
  return (
    <PhdCard title={isWork ? 'Research Work timeline' : 'Admission timeline'}
      about={isWork ? '2 phases, apart from the admission' : '4 phases'}
      aside={made && canMake && (
        <Button size="sm" variant="outline" onClick={onMake} className="border-slate-300 text-slate-800"><Pencil className="mr-1.5 h-3.5 w-3.5" />Change timeline</Button>
      )}>
      {made ? (
        <PhdTimelineView timeline={timeline} now={isWork ? scholar.workTimelineNow : scholar.timelineNow} fees={scholar.fees} work={isWork} cancelled={cancelled} />
      ) : (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <span className={`flex h-12 w-12 items-center justify-center rounded-2xl ${isWork ? 'bg-violet-50 text-violet-700' : 'bg-teal-50 text-teal-700'}`}><CalendarClock className="h-6 w-6" /></span>
          <div>
            <p className="text-sm font-semibold text-slate-900">{isWork ? 'Research Work timeline is not made' : 'Admission timeline is not made'}</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
              {canMake ? (isWork ? 'Choose the start date and the days in a phase. The Research Work has 2 phases.' : 'Choose the start date and the days in a phase. The admission has 4 phases.')
                : cancelled ? 'This admission is cancelled.'
                : sentOn ? 'The PhD Coordinator makes it.'
                : scholar.status === 'Changes_Requested' ? 'The admission is with the centre to correct. The timeline is made after it comes back.'
                : 'The PhD Coordinator makes it, then sends the admission to the PhD Accountant.'}
            </p>
          </div>
          {canMake && <Button onClick={onMake} className={`h-10 ${button}`}><CalendarClock className="mr-1.5 h-4 w-4" />{isWork ? 'Make Research Work timeline' : 'Make admission timeline'}</Button>}
        </div>
      )}
    </PhdCard>
  );
}

// the exams the scholar has passed
export function PhdQualifications({ rows }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full min-w-[520px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-500">
            {['Exam', 'Course', 'Board / university', 'Year'].map(h => <th key={h} scope="col" className="px-3 py-2 font-semibold">{h}</th>)}
            <th scope="col" className="px-3 py-2 text-right font-semibold">Marks %</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(q => (
            <tr key={q.exam} className="border-b border-slate-100 last:border-0">
              <th scope="row" className="px-3 py-2 text-left font-semibold text-slate-900">{q.exam}</th>
              <td className="px-3 py-2 text-slate-800">{q.course || '—'}</td>
              <td className="px-3 py-2 text-slate-800">{q.board || '—'}</td>
              <td className="px-3 py-2 tabular-nums text-slate-800">{monthText(q.year) || '—'}</td>
              <td className="px-3 py-2 text-right tabular-nums text-slate-800">{q.percent || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
