import { useState } from 'react';
import { FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { phdTeamApi } from '@/lib/api';
import { openResearchLetter } from '@/lib/phdLetters';
import { PhdLetterEditor } from './PhdLetterEditor';
import { PhdCheckActions } from './PhdCheckParts';
import { PhdLetterFromTf } from './PhdLetterFromTf';

const rdcFields = [
  ['name', 'Scholar name (with title)', 'text'], ['fatherName', "Father's name", 'text'],
  ['faculty', 'Department / faculty', 'text'], ['subject', 'Research area', 'text'],
  ['topic', 'Approved title', 'text'], ['supervisorName', 'Guide / supervisor', 'text'],
  ['meeting', 'RDC meeting date', 'date'], ['date', 'Letter date', 'date'],
];

const letters = {
  rdc_letter: ['rdc', 'RDC letter', phdTeamApi.editRdcLetter, rdcFields],
  pre_thesis_letter: ['preThesis', 'Pre-thesis certificate', phdTeamApi.editPreThesis, rdcFields.filter(([k]) => ['name', 'fatherName', 'topic', 'date'].includes(k))],
  thesis_letter: ['thesis', 'Thesis certificate', phdTeamApi.editThesis, rdcFields.filter(([k]) => ['name', 'fatherName', 'subject', 'topic', 'date'].includes(k))],
  viva_voce_letter: ['viva', 'Viva-Voce letter', phdTeamApi.editViva, rdcFields.filter(([k]) => k !== 'meeting')],
  notification: ['notification', 'Notification letter', phdTeamApi.editNotification, [
    ...rdcFields.filter(([k]) => ['name', 'subject', 'topic', 'date'].includes(k)), ['awardDate', 'Degree award date', 'date'],
  ]],
};

export function PhdRdcLetterDialog({ itemKey, student, canEditLetter, canAct, onClose, onChanged }) {
  const [edit, setEdit] = useState(null);
  const [saving, setSaving] = useState(false);
  const [part, title, update, fields] = letters[itemKey];
  const r = student.entranceResult?.[part];
  if (!r) return null;
  const verified = student.entranceResult.checks[itemKey].state === 'verified';
  const values = Object.fromEntries(fields.map(([key]) => [key, key === 'date' ? r.isoDate : r[key]]));
  const save = async changes => onChanged(await update(student._id, { ...changes, savedAt: edit.savedAt }));
  return (
    <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{student.name} / Session {student.session}</DialogDescription>
        </DialogHeader>
        {canEditLetter && edit ? (
          <PhdLetterEditor initial={edit.values} fields={fields} optional={['awardDate', 'topic', 'fatherName', 'faculty', 'subject']}
            busy={saving} setBusy={setSaving} onClose={() => setEdit(null)} onSave={save} />
        ) : <>
          <dl className="divide-y rounded-xl border px-4 text-sm">
            {[['ref', 'Ref No.'], ['enrollmentNumber', 'Registration number'], ...fields].map(([key, label]) => (
              <div key={key} className="flex justify-between gap-4 py-2">
                <dt className="shrink-0 text-slate-500">{label}</dt>
                <dd className="min-w-0 break-words text-right font-medium">{['meeting', 'awardDate'].includes(key) ? r[key].split('-').reverse().join('/') : r[key]}</dd>
              </div>
            ))}
          </dl>
          {canEditLetter && <Button variant="outline" onClick={() => setEdit({ values, savedAt: r.savedAt })}>Edit letter details</Button>}
          <Button variant="outline" onClick={() => openResearchLetter(student, itemKey)}>
            <FileText className="mr-1.5 h-4 w-4" />{verified ? 'Open letter' : 'Preview letter'}
          </Button>
          <PhdLetterFromTf student={student} itemKey={itemKey} />
          <PhdCheckActions student={student} itemKey={itemKey} canAct={canAct} canVerify={canEditLetter} onChanged={onChanged} />
        </>}
      </DialogContent>
    </Dialog>
  );
}
