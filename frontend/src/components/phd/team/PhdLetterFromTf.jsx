import { phdDate, phdLetterFromTf } from '@/lib/phd';

// In a letter's window: what the letter takes from the TF Panel, and what the TF Panel has not confirmed yet
export function PhdLetterFromTf({ student, itemKey }) {
  const { have, wait } = phdLetterFromTf(student, itemKey);
  if (!have.length && !wait.length) return null;
  return (
    <div className="space-y-1 rounded-xl border border-violet-200 bg-violet-50/60 px-4 py-3 text-sm">
      {have.length > 0 && <p className="text-slate-800"><span className="font-semibold">{have.join(' and ')}</span>: confirmed by the TF Panel on {phdDate(student.topicsSaved.confirmedAt)}.</p>}
      {wait.length > 0 && <p className="text-amber-900"><span className="font-semibold">{wait.join(' and ')}</span>: not confirmed by the TF Panel yet.</p>}
    </div>
  );
}
