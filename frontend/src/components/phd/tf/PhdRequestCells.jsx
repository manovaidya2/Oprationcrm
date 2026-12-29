import { MEDIA } from '@/lib/api';
import { phdDateTime, phdTfStep } from '@/lib/phd';

// ── the cells of the Research Work lists ──
export function SubjectCell({ s }) {
  return <>{s.subject || '—'}{s.session && <div className="text-xs text-slate-500">Session {s.session}</div>}</>;
}
export function OrcidCell({ work }) {
  return (
    <>
      <div className="whitespace-nowrap tabular-nums">{work.orcidId}</div>
      {work.document && <a href={`${MEDIA}${work.document.fileUrl}`} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} title={work.document.fileName}
        className="mt-1 block w-fit whitespace-nowrap text-xs font-medium text-violet-800 hover:underline">Open document</a>}
    </>
  );
}
export function TimeCell({ at, by }) {
  return <><div className="whitespace-nowrap">{at ? phdDateTime(at) : '—'}</div>{by && <div className="text-xs text-slate-500">{by}</div>}</>;
}
// how many of the student's demands are filled
export function FilledCell({ list }) {
  const done = list.filter(w => w.done).length;
  return (
    <div className="w-24">
      <div className="whitespace-nowrap"><span className="font-semibold tabular-nums">{done} of {list.length}</span></div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${(done / list.length) * 100}%` }} /></div>
    </div>
  );
}
// works with what is happening with each. works: [{ item, name, step: { label, at, color } }]
export function StepsCell({ works }) {
  return (
    <ul className="space-y-1.5">
      {works.map(({ item, name, step }) => (
        <li key={item} className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-medium text-slate-900">{name}</span>
          <span title={phdDateTime(step.at)} className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${step.color}`}>{step.label}</span>
        </li>
      ))}
    </ul>
  );
}
// the demands something is happening with now
export function NowCell({ list }) {
  const works = list.map(w => ({ ...w, step: phdTfStep(w) })).filter(w => w.step);
  return works.length ? <StepsCell works={works} /> : <span className="text-xs text-slate-600">Nothing is sent now</span>;
}
