import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { phdTeamApi } from '@/lib/api';
import { autoCourseResult, courseGrade, courseSummary, initialCourseScores, PASS_CGPA } from '@/lib/phdCourseMarks';
import { FileText, Pencil } from 'lucide-react';
import { openVerifiedCourseMarks } from '@/lib/phdLetters';
import { phdAskOf, phdCheckOf, phdCheckWaiting } from '@/lib/phd';
import { PhdCheckActions } from './PhdCheckParts';

const fields = [
  ['name', 'Student'], ['childOf', 'Parent / guardian'], ['enrollmentNumber', 'Enrollment number'],
  ['faculty', 'Faculty'], ['subject', 'Research area'], ['issued', 'Issue date', 'date'],
  ['start', 'Course start', 'date'], ['end', 'Course end', 'date'],
];

function editableMarks(saved, studentId) {
  const values = Object.fromEntries(fields.map(([key]) => [key, saved[key] || '']));
  const scores = initialCourseScores(saved, studentId);
  // CGPA 6.00 or more: Pass is selected by itself and follows the marks. A result the accountant chose against that
  // (resultChosen) stays as chosen.
  const auto = autoCourseResult({ ...values, scores });
  const resultChosen = !!saved.result && saved.result !== auto;
  return { ...values, scores, result: resultChosen ? saved.result : auto, resultChosen, savedAt: saved.savedAt, verifiedAt: saved.verifiedAt ?? null };
}

export function PhdCourseMarksDialog({ student, canEdit, onSaved, onClose }) {
  const saved = student.entranceResult.courseMarks;
  const [edit, setEdit] = useState(() => canEdit && !saved.savedAt ? editableMarks(saved, student._id) : null);
  const [busy, setBusy] = useState(false);
  const data = edit || saved;
  const { rows, cgpa, ref } = courseSummary(data);
  // a request of PhD Inventory or of the PhD Coordinator waits for the accountant: verified marks are verified again for it
  const check = phdCheckOf(student, 'course_work_marksheet');
  const waits = phdCheckWaiting(check) || (canEdit && phdAskOf(student, 'course_work_marksheet')?.state === 'waiting');
  const toVerify = canEdit && (!saved.verifiedAt || waits);


  async function generate(verify) {
    const win = window.open('', '_blank');
    if (!win) return toast.error('Allow popups to open the marksheet');
    win.document.body.textContent = 'Preparing marksheet…';
    setBusy(true);
    try {
      if (verify) onSaved(await phdTeamApi.verifyCourseMarks(student._id, saved.savedAt));
      const { marks, signature } = await phdTeamApi.verifiedCourseMarks(student._id);
      if (marks.savedAt !== saved.savedAt) throw new Error('Marks changed. Refresh Inventory and reopen the marksheet');
      if (!win.closed) openVerifiedCourseMarks(win, marks, signature);
    } catch (error) {
      win.close();
      toast.error(error.message || 'Could not generate marksheet');
    } finally { setBusy(false); }
  }

  function changeScore(index, key, value) {
    const scores = edit.scores.map((row, i) => {
      if (i !== index) return row;
      const next = { ...row, [key]: value };
      // the grade follows the total marks (the accountant can still type another grade after it)
      if ((key === 'external' || key === 'internal') && next.external !== '' && next.internal !== '') next.grade = courseGrade(Number(next.external) + Number(next.internal));
      return next;
    });
    setEdit({ ...edit, scores, result: edit.resultChosen ? edit.result : autoCourseResult({ ...edit, scores }) });
  }

  async function save(event) {
    event.preventDefault();
    if (!edit || busy) return;
    const scores = edit.scores.map(({ code, title, credits, external, internal, grade }) => ({
      code, title, credits: Number(credits), external: Number(external), internal: Number(internal), grade,
    }));
    if (edit.start >= edit.end || edit.end > edit.issued) return toast.error('Check the course period and issue date');
    if ([0, 6].includes(new Date(edit.issued).getUTCDay()) && edit.issued !== student.entranceResult.scheduledMarksheet) return toast.error('Choose a weekday for the issue date');
    setBusy(true);
    try {
      const { resultChosen: _chosen, ...marks } = edit;   // only the editor's own note
      onSaved(await phdTeamApi.saveCourseMarks(student._id, { ...marks, scores }));
      setEdit(null);
      toast.success('Course marks saved. Review the marksheet before verification.');
    } catch (error) { toast.error(error.message || 'Could not save marks'); }
    finally { setBusy(false); }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Course Work Statement of Marks</DialogTitle>
          <DialogDescription>{student.name} · Ref. {ref}</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="min-w-0 space-y-4 text-sm">
          <div className="grid gap-x-6 gap-y-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
            {fields.map(([key, label, type = 'text']) => (
              <label key={key} className="min-w-0 break-words text-slate-600">{label}
                {edit ? <Input type={type} required={key !== 'childOf'} maxLength={200}
                  pattern={key === 'enrollmentNumber' ? '.*[0-9]{4}' : undefined}
                  value={data[key]} onChange={e => setEdit({ ...edit, [key]: e.target.value })} />
                  : <span className="block font-medium text-slate-900">{type === 'date' ? data[key].split('-').reverse().join('/') : data[key] || '—'}</span>}
              </label>
            ))}
          </div>
          {edit && !saved.savedAt && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
              Marks are auto-filled suggestions. Check each subject against the university record. The grade follows the total marks (90 A+, 80 A, 70 B+, 60 B, 50 C+, 40 C). With a CGPA of {PASS_CGPA.toFixed(2)} or more the result Pass is selected automatically; check it against the recorded result.
            </p>
          )}
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-center tabular-nums">
              <thead className="bg-slate-50"><tr>{['Code', 'Subject name', 'Credits', 'Grade', 'External /70', 'Internal /30', 'Total /100'].map(label =>
                <th key={label} className="p-2">{label}</th>)}</tr></thead>
              <tbody>{rows.map((row, index) => (
                <tr key={index} className="border-t">
                  <td className="p-2 font-semibold">{edit ?
                    <Input required className="min-w-20" aria-label={`Subject ${index + 1} code`} maxLength={20} value={row.code}
                      onChange={e => changeScore(index, 'code', e.target.value)} /> : row.code}</td>
                  <td className="min-w-44 p-2 text-left">{edit ?
                    <textarea required className="w-full rounded-md border p-2" aria-label={`Subject ${index + 1} name`} maxLength={200}
                      value={row.title} onChange={e => changeScore(index, 'title', e.target.value)} /> : row.title}</td>
                  <td className="p-2">{edit ?
                    <Input required type="number" min="0.01" max="100" step="0.01" className="min-w-16" aria-label={row.code + ' credits'}
                      value={row.credits} onChange={e => changeScore(index, 'credits', e.target.value)} /> : row.credits}</td>
                  {['grade', 'external', 'internal'].map(key => (
                    <td key={key} className="p-2">{edit ? <Input className="min-w-20" required aria-label={row.code + ' ' + key}
                      type={key === 'grade' ? 'text' : 'number'} maxLength={5} min={0} step="0.01"
                      max={key === 'external' ? 70 : 30} value={row[key]}
                      onChange={e => changeScore(index, key, e.target.value)} /> : row[key] === '' ? '—' : row[key]}</td>
                  ))}
                  <td className="p-2 font-semibold">{row.total ?? '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <div className="mx-auto grid max-w-sm grid-cols-2 items-center divide-x rounded-lg border text-center font-semibold">
            <output className="p-3" aria-live="polite">CGPA <span className="block text-lg">{cgpa}</span></output>
            <div className="p-3">Result
            {edit ? <select required aria-label="Result" className="rounded-md border p-2" value={edit.result} onChange={e => setEdit({ ...edit, result: e.target.value, resultChosen: true })}>
              <option value="">Select result</option><option>Pass</option><option>Fail</option>
            </select> : <span className="block text-lg">{saved.result || 'Awaiting marks'}</span>}
            </div>
          </div>
          {edit && !edit.resultChosen && edit.result === 'Pass' && (
            <p className="text-center text-xs text-slate-500">CGPA is {PASS_CGPA.toFixed(2)} or more, so Pass is selected automatically. You can change it.</p>
          )}
          {!edit && check && (check.state !== 'none' || waits) && <PhdCheckActions student={student} itemKey="course_work_marksheet" onChanged={onSaved} />}
          {saved.verifiedAt && !waits && <p className="text-sm text-teal-800">{edit ? 'Saving changes requires fresh verification.' : 'Verified on ' + new Date(saved.verifiedAt).toLocaleDateString('en-IN')}</p>}
          {/* Keep the clicked Edit button from becoming a submit button during the same click. */}
          <div key={edit ? 'editing' : 'review'} className="grid gap-2 border-t pt-4 sm:grid-flow-col sm:auto-cols-fr">
            {edit ? <>
              <Button type="submit" disabled={busy}>{saved.savedAt ? 'Save changes' : 'Save for review'}</Button>
              <Button type="button" disabled={busy} variant="outline" onClick={() => setEdit(null)}>Cancel</Button>
            </> : <>
              {canEdit && <Button type="button" disabled={busy} variant="outline" onClick={() => setEdit(editableMarks(saved, student._id))}><Pencil className="h-4 w-4" />Edit marksheet</Button>}
              {saved.savedAt && (canEdit || saved.verifiedAt) && (
                <Button type="button" disabled={busy} className="bg-teal-700 text-white hover:bg-teal-800" onClick={() => generate(toVerify)}>
                  <FileText className="h-4 w-4" />{toVerify ? 'Verify & Generate' : 'Open marksheet'}
                </Button>
              )}
            </>}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
