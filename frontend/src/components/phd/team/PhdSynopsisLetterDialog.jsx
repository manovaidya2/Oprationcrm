import { useState } from 'react';
import { FileText, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { phdTeamApi } from '@/lib/api';
import { phdCheckOf, phdTfConfirmed } from '@/lib/phd';
import { openResearchLetter } from '@/lib/phdLetters';
import { PhdLetterEditor } from './PhdLetterEditor';
import { PhdCheckActions } from './PhdCheckParts';
import { PhdLetterFromTf } from './PhdLetterFromTf';

const FIELDS = [
  ['name', 'Scholar name (with Mr. / Ms.)', 'text'], ['department', 'Department (the subject)', 'text'],
  ['topic', 'Topic of research', 'text'], ['supervisorName', 'Name of supervisor (can stay empty)', 'text'], ['date', 'Letter date', 'date'],
];

// The Synopsis Letter of one student. The topic is the one the TF Panel confirmed; for a student who is not with the TF Panel
// PhD Inventory (canAct) writes it here. PhD Inventory sends the letter for verification, and has it only after that. The PhD Accountant (canEditLetter) reads what is
// on it, corrects it and verifies it. The date is the session's date of the university's date sheet.
export function PhdSynopsisLetterDialog({ student, canEditLetter, canAct, onClose, onChanged }) {
  const [edit, setEdit] = useState(null);
  const [saving, setSaving] = useState(false);
  const [topic, setTopic] = useState(student.researchTopic || '');
  const x = student.entranceResult?.synopsis;
  const check = phdCheckOf(student, 'synopsis_letter');
  const verified = check?.state === 'verified';
  const fromTf = student.workStage === 'tf' || !!phdTfConfirmed(student, 'synopsis');
  const saved = phdTfConfirmed(student, 'synopsis') || student.researchTopic || '';

  async function saveTopic(event) {
    event.preventDefault();
    setSaving(true);
    try { onChanged(await phdTeamApi.saveResearchTopic(student._id, topic.trim())); toast.success('Topic saved'); }
    catch (e) { toast.error(e.message || 'Could not save the topic'); }
    finally { setSaving(false); }
  }
  const startEdit = () => setEdit({ values: { ...Object.fromEntries(FIELDS.map(([key]) => [key, x[key]])), date: x.isoDate }, savedAt: x.savedAt });
  const save = async changes => onChanged(await phdTeamApi.editSynopsisLetter(student._id, { ...changes, savedAt: edit.savedAt }));

  return (
    <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Synopsis letter</DialogTitle>
          <DialogDescription>{student.name} / Session {student.session || 'unspecified'}</DialogDescription>
        </DialogHeader>
        {canEditLetter && edit ? (
          <PhdLetterEditor initial={edit.values} fields={FIELDS} busy={saving} setBusy={setSaving} onClose={() => setEdit(null)} onSave={save} />
        ) : (
          <>
            {canAct && !fromTf && (
              <form onSubmit={saveTopic} className="rounded-xl border border-slate-200 p-4">
                <label htmlFor="phd-research-topic" className="text-sm font-medium text-slate-900">Topic of research</label>
                <Textarea id="phd-research-topic" rows={3} maxLength={300} required value={topic} onChange={e => setTopic(e.target.value)} className="mt-1 border-slate-200" />
                <p className="mt-1 text-xs text-slate-600">
                  It is printed on the synopsis letter.{check && check.state !== 'none' ? ' The letter was already sent: a change here needs verification again.' : ''}
                </p>
                <Button type="submit" disabled={saving || !topic.trim() || topic.trim() === saved} className="mt-3 h-10 bg-teal-700 text-white hover:bg-teal-800">
                  {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{saved ? 'Save changed topic' : 'Save topic'}
                </Button>
              </form>
            )}
            {x && (
              <section aria-label="On the letter" className="rounded-xl border border-slate-200">
                <dl className="divide-y divide-slate-100 px-4 text-sm">
                  {[
                    ['Scholar', x.name], ['Department', x.department], ['Enrollment number', x.enrollmentNumber], ['Topic of research', x.topic],
                    ['Supervisor', x.supervisorName || 'Empty for now'], ['Ref No.', x.ref], ['Letter date', x.date],
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-4 py-2">
                      <dt className="shrink-0 text-slate-500">{label}</dt>
                      <dd className="min-w-0 break-words text-right font-medium text-slate-900">{value || '—'}</dd>
                    </div>
                  ))}
                </dl>
                <div className="border-t border-slate-200 p-4">
                  {canEditLetter && <Button variant="outline" className="mb-2 w-full" onClick={startEdit}>Edit letter details</Button>}
                  <Button variant="outline" className="h-11 w-full border-teal-600 text-teal-800" onClick={() => openResearchLetter(student, 'synopsis_letter')}>
                    <FileText className="mr-1.5 h-4 w-4" />{verified ? 'Open letter' : 'Preview letter'}
                  </Button>
                  <p className="mt-2 text-xs text-slate-600">The date comes from the university's date sheet for the session. The supervisor is the one of the guide allotment letter.</p>
                </div>
              </section>
            )}
            <PhdLetterFromTf student={student} itemKey="synopsis_letter" />
            {canAct && !saved
              ? !fromTf && <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">Save the topic first. Then you can send the letter to the PhD Accountant for verification.</p>
              : <PhdCheckActions student={student} itemKey="synopsis_letter" canAct={canAct} canVerify={canEditLetter} onChanged={onChanged} />}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
