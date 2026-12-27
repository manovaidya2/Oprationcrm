import { useState } from 'react';
import { FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { phdTeamApi } from '@/lib/api';
import { openAdmissionOfferLetter, openRegistrationInstructions, openRegistrationLetter } from '@/lib/phdLetters';
import { PhdLetterEditor } from './PhdLetterEditor';
import { PhdCheckActions } from './PhdCheckParts';

// The admission offer letter (kind 'offer') or the PhD registration letter (kind 'registration') of one student: what is
// on it, the button that opens it, and its verification. canEditLetter (PhD Accountant): corrects it and verifies it.
export function PhdLetterDialog({ student, kind, canEditLetter, canAct, onClose, onChanged }) {
  const [edit, setEdit] = useState(null);
  const [saving, setSaving] = useState(false);
  const registration = kind === 'registration';
  const itemKey = registration ? 'registration_letter' : 'admission_offer_letter';
  const letter = student.entranceResult?.[kind];
  if (!letter) return null;
  const missing = [];
  if (registration) {
    if (!letter.ref) missing.push('university enrollment number ending in four digits');
    if (!letter.faculty) missing.push('faculty');
    if (!letter.mode) missing.push('registration mode');
    if (!letter.subject) missing.push('subject');
  }

  function startEdit() {
    const fields = [
      ['name', 'Student name', 'text'], ['childOf', 'Parent / guardian line', 'text'],
      ...(registration ? [
        ['faculty', 'Faculty / department', 'text'],
        ['mode', 'Mode of registration', 'text', ['Full-Time', 'Part-Time']],
      ] : [['address', 'Address', 'text']]),
      ['subject', registration ? 'Subject / discipline' : 'Research area', 'text'],
      ['date', registration ? 'Registration date' : 'Offer date', 'date', letter.dateOptions],
    ];
    const values = Object.fromEntries(fields.map(([key]) => [key, letter[key]]));
    values.date = letter.date.split('/').reverse().join('-');
    const versions = { savedAt: letter.savedAt, sourceSavedAt: student.entranceResult.savedAt ?? null };
    if (registration) versions.offerSavedAt = student.entranceResult.offer.savedAt;
    setEdit({ values, fields, versions });
  }
  async function saveLetter(changes) {
    const save = registration ? phdTeamApi.editRegistration : phdTeamApi.editAdmissionOffer;
    onChanged(await save(student._id, { ...changes, ...edit.versions }));
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{registration ? 'PhD registration letter' : 'Admission offer letter'}</DialogTitle>
          <DialogDescription>{student.name} / Session {student.session || 'unspecified'}</DialogDescription>
        </DialogHeader>
        {canEditLetter && edit ? (
          <PhdLetterEditor initial={edit.values} fields={edit.fields} busy={saving} setBusy={setSaving} onClose={() => setEdit(null)} onSave={saveLetter} />
        ) : (
          <>
            <section aria-label="On the letter" className="rounded-xl border border-slate-200">
              <dl className="divide-y divide-slate-100 px-4 text-sm">
                {[
                  ['Student', letter.name], ['Parent / guardian', letter.childOf],
                  ...(registration ? [
                    ['Enrollment number', letter.enrollmentNumber], ['Faculty / department', letter.faculty],
                    ['Mode', letter.mode], ['Subject / discipline', letter.subject],
                  ] : [['Address', letter.address], ['Research area', letter.subject]]),
                  ['Ref No.', letter.ref], [registration ? 'Registration date' : 'Offer date', letter.date],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-4 py-2">
                    <dt className="shrink-0 text-slate-500">{label}</dt>
                    <dd className="min-w-0 break-words text-right font-medium text-slate-900">{value || '—'}</dd>
                  </div>
                ))}
              </dl>
              <div className="border-t border-slate-200 p-4">
                {missing.length > 0 && <p className="mb-3 text-sm text-amber-800">Required before printing: {missing.join(', ')}.</p>}
                {canEditLetter && !missing.length && <Button variant="outline" className="mb-2 w-full" onClick={startEdit}>Edit letter details</Button>}
                <Button variant="outline" disabled={missing.length > 0} className="h-11 w-full border-teal-600 text-teal-800"
                  onClick={() => (registration ? openRegistrationLetter(letter) : openAdmissionOfferLetter(letter))}>
                  <FileText className="mr-1.5 h-4 w-4" />{registration ? 'Open registration letter' : 'Open letter'}
                </Button>
                {registration && (
                  <Button variant="outline" disabled={missing.length > 0} className="mt-2 h-11 w-full border-teal-600 text-teal-800"
                    onClick={() => openRegistrationInstructions(letter)}>
                    <FileText className="mr-1.5 h-4 w-4" />Open scholar instructions
                  </Button>
                )}
              </div>
            </section>
            {!missing.length && <PhdCheckActions student={student} itemKey={itemKey} canAct={canAct} canVerify={canEditLetter} onChanged={onChanged} />}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
