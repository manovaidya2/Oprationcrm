import { useState } from 'react';
import { FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { phdTeamApi } from '@/lib/api';
import { openResearchLetter } from '@/lib/phdLetters';
import { PhdLetterEditor } from './PhdLetterEditor';
import { PhdCheckActions } from './PhdCheckParts';
import { PhdLetterFromTf } from './PhdLetterFromTf';

const FIELDS = [
  ['name', 'Scholar name (with Mr. / Ms.)', 'text'], ['faculty', 'Department / faculty of the scholar', 'text'],
  ['supervisorName', 'Name of supervisor (can stay empty)', 'text'], ['designation', 'Designation of supervisor', 'text'],
  ['department', 'Department / faculty of supervisor', 'text'], ['date', 'Letter date', 'date'],
];

// The Ph.D. Guide / Supervisor Allotment Letter of one student: what is on it, the button that opens it, and its
// verification. The date is the session's date of the university's date sheet; the supervisor's name is the guide the
// TF Panel confirmed (empty before that), the designation is Assistant Professor and the department is the scholar's faculty. canEditLetter (PhD Accountant): corrects
// it and verifies it. PhD Inventory (canAct) has the letter only after it is verified.
export function PhdGuideAllotmentDialog({ student, canEditLetter, canAct, onClose, onChanged }) {
  const [edit, setEdit] = useState(null);
  const [saving, setSaving] = useState(false);
  const g = student.entranceResult?.guide;
  const verified = student.entranceResult?.checks?.guide_allotment_letter?.state === 'verified';

  const startEdit = () => setEdit({ values: { ...Object.fromEntries(FIELDS.map(([key]) => [key, g[key]])), date: g.isoDate }, savedAt: g.savedAt });
  const save = async changes => onChanged(await phdTeamApi.editGuideAllotment(student._id, { ...changes, savedAt: edit.savedAt }));

  return (
    <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Guide / supervisor allotment letter</DialogTitle>
          <DialogDescription>{student.name} / Session {student.session || 'unspecified'}</DialogDescription>
        </DialogHeader>
        {canEditLetter && edit ? (
          <PhdLetterEditor initial={edit.values} fields={FIELDS} busy={saving} setBusy={setSaving} onClose={() => setEdit(null)} onSave={save} />
        ) : (
          <>
            {g && (
              <section aria-label="On the letter" className="rounded-xl border border-slate-200">
                <dl className="divide-y divide-slate-100 px-4 text-sm">
                  {[
                    ['Scholar', g.name], ['Enrollment number', g.enrollmentNumber], ['Department / faculty', g.faculty],
                    ['Name of supervisor', g.supervisorName || 'Empty for now'], ['Designation', g.designation], ['Supervisor department / faculty', g.department],
                    ['Ref No.', g.ref], ['Letter date', g.date],
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-4 py-2">
                      <dt className="shrink-0 text-slate-500">{label}</dt>
                      <dd className="min-w-0 break-words text-right font-medium text-slate-900">{value || '—'}</dd>
                    </div>
                  ))}
                </dl>
                <div className="border-t border-slate-200 p-4">
                  {canEditLetter && <Button variant="outline" className="mb-2 w-full" onClick={startEdit}>Edit letter details</Button>}
                  <Button variant="outline" className="h-11 w-full border-teal-600 text-teal-800" onClick={() => openResearchLetter(student, 'guide_allotment_letter')}>
                    <FileText className="mr-1.5 h-4 w-4" />{verified ? 'Open letter' : 'Preview letter'}
                  </Button>
                  <p className="mt-2 text-xs text-slate-600">The date comes from the university's date sheet for the session, and the department from the faculty of registration.</p>
                </div>
              </section>
            )}
            <PhdLetterFromTf student={student} itemKey="guide_allotment_letter" />
            <PhdCheckActions student={student} itemKey="guide_allotment_letter" canAct={canAct} canVerify={canEditLetter} onChanged={onChanged} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
