import { useState } from 'react';
import { FileText, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { phdTeamApi } from '@/lib/api';
import { phdDate } from '@/lib/phd';
import { openEntranceResultLetter } from '@/lib/phdLetters';

export function PhdEntranceResultDialog({ student, canAct, canEditLetter, onClose, onSaved }) {
  const saved = student.entranceResult;
  const [busy, setBusy] = useState(false);
  const letter = saved?.letter;

  const [edit, setEdit] = useState(null);

  function startEdit() {
    const values = { name: letter.name, childOf: letter.childOf, subject: letter.subject, marks: String(saved.marks), date: saved.date };
    setEdit({ values, original: values, savedAt: saved.savedAt ?? null });
  }

  async function saveChanges(event) {
    event.preventDefault();
    const changes = Object.fromEntries(Object.entries(edit.values).filter(([field, value]) => value !== edit.original[field]));
    if (!Object.keys(changes).length) { setEdit(null); return; }
    if ('marks' in changes) changes.marks = Number(changes.marks);
    setBusy(true);
    try {
      onSaved(await phdTeamApi.editEntranceResult(student._id, { ...changes, savedAt: edit.savedAt }));
      setEdit(null);
      toast.success('Letter updated');
    } catch (err) { toast.error(err.message || 'Could not update the letter'); }
    finally { setBusy(false); }
  }

  async function generate() {
    setBusy(true);
    try { onSaved(await phdTeamApi.saveEntranceResult(student._id)); toast.success('Result saved. The letter is ready.'); }
    catch (err) { toast.error(err.message || 'Could not save the result'); }
    finally { setBusy(false); }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Entrance exam result</DialogTitle>
          <DialogDescription>{student.name} / Session {student.session || "unspecified"}</DialogDescription>
        </DialogHeader>

        {canAct && !letter && (
          <Button type="button" disabled={busy} onClick={generate}>
            {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Generate result letter
          </Button>
        )}

        {canEditLetter && edit && (
          <form onSubmit={saveChanges} className="space-y-3">
            {[
              ['name', 'Student name', 'text'], ['childOf', 'Parent / guardian line', 'text'],
              ['subject', 'Subject / discipline', 'text'], ['marks', 'Marks out of 100', 'number'], ['date', 'Result date', 'date'],
            ].map(([field, label, type]) => (
              <label key={field} className="block text-sm font-medium">{label}
                <Input type={type} required={field !== 'childOf'} disabled={busy} maxLength={200}
                  min={type === 'number' ? 0 : undefined} max={type === 'number' ? 100 : undefined} step="any"
                  value={edit.values[field]} onChange={e => setEdit({ ...edit, values: { ...edit.values, [field]: e.target.value } })} />
              </label>
            ))}
            <div className="flex gap-2">
              <Button type="submit" disabled={busy}>Save changes</Button>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setEdit(null)}>Cancel</Button>
            </div>
          </form>
        )}

        {letter && !edit && (
          <section aria-label="On the letter" className="rounded-xl border border-slate-200">
            <dl className="divide-y divide-slate-100 px-4 text-sm">
              {[['Student', [letter.name, letter.childOf].filter(Boolean).join(', ')], ['Subject', letter.subject], ['Ref No.', letter.ref], ['Application No.', letter.applicationNo],
                ['Marks', `${letter.marks} of ${letter.maxMarks}`], ['Date', letter.date], ['Result', letter.qualified ? 'QUALIFIED' : 'NOT QUALIFIED']].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 py-2">
                  <dt className="shrink-0 text-slate-500">{label}</dt>
                  <dd className={`text-right font-medium ${label === 'Result' ? (letter.qualified ? 'text-emerald-700' : 'text-red-700') : 'text-slate-900'}`}>{value}</dd>
                </div>
              ))}
            </dl>
            <div className="border-t border-slate-200 p-4">
              {canEditLetter && <Button variant="outline" className="mb-2 w-full" onClick={startEdit}>Edit letter details</Button>}
              <Button type="button" onClick={() => openEntranceResultLetter(letter)} variant="outline" className="h-11 w-full border-teal-600 text-teal-800 hover:bg-teal-50">
                <FileText className="mr-1.5 h-4 w-4" />Open letter
              </Button>
              <p className="mt-2 text-xs text-slate-600">{`Saved${saved.savedBy?.name ? ' by ' + saved.savedBy.name : ''} on ${phdDate(saved.savedAt)}. The university signs and stamps it.`}</p>
            </div>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}
