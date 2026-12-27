import { useState } from 'react';
import { FileText } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { phdTeamApi } from '@/lib/api';
import { openCourseCertificate } from '@/lib/phdLetters';
import { PhdLetterEditor } from './PhdLetterEditor';
import { PhdCheckActions } from './PhdCheckParts';

const FIELDS = [
  ['name', 'Name in the first line (with Mr. / Ms.)', 'text'], ['scholarName', 'Name of research scholar', 'text'],
  ['faculty', 'Department / faculty', 'text'], ['subject', 'Subject / discipline', 'text'],
  ['session', 'Academic session', 'text'], ['registrationDate', 'Date of Ph.D. registration (DD/MM/YYYY)', 'text'],
  ['date', 'Certificate date', 'date'],
];

// The Course Work Completion Certificate of one student: what is on it (from the verified marksheet and the registration
// letter), the button that opens it, and its verification. canEditLetter (PhD Accountant): corrects it and verifies it.
export function PhdCourseCertificateDialog({ student, canEditLetter, canAct, onClose, onChanged }) {
  const [edit, setEdit] = useState(null);
  const [saving, setSaving] = useState(false);
  const c = student.entranceResult?.certificate;
  if (!c) return null;
  const verified = student.entranceResult.checks?.course_work_certificate?.state === 'verified';
  const open = async () => {
    if (!verified) return openCourseCertificate(c);
    const win = window.open('', '_blank');
    if (!win) return toast.error('Allow popups to open the certificate.');
    try {
      const { certificate, signature } = await phdTeamApi.verifiedCourseCertificate(student._id);
      if (!signature) throw new Error('Certificate signature unavailable.');
      if (!win.closed) openCourseCertificate(certificate, signature, win);
    } catch (error) {
      win.close();
      toast.error(error.message);
    }
  };

  const startEdit = () => setEdit({ values: { ...Object.fromEntries(FIELDS.map(([key]) => [key, c[key]])), date: c.isoDate }, savedAt: c.savedAt });
  const save = async changes => onChanged(await phdTeamApi.editCourseCertificate(student._id, { ...changes, savedAt: edit.savedAt }));

  return (
    <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Course work completion certificate</DialogTitle>
          <DialogDescription>{student.name} / Session {student.session || 'unspecified'}</DialogDescription>
        </DialogHeader>
        {canEditLetter && edit ? (
          <PhdLetterEditor initial={edit.values} fields={FIELDS} busy={saving} setBusy={setSaving} onClose={() => setEdit(null)} onSave={save} />
        ) : (
          <>
            <section aria-label="On the certificate" className="rounded-xl border border-slate-200">
              <dl className="divide-y divide-slate-100 px-4 text-sm">
                {[
                  ['Scholar', c.name], ['Enrollment number', c.enrollmentNumber], ['Department / faculty', c.faculty], ['Subject / discipline', c.subject],
                  ['Academic session', c.session], ['Date of Ph.D. registration', c.registrationDate],
                  ['Total credits earned', c.credits], ['Overall CGPA', c.cgpa], ['Ref No.', c.ref], ['Certificate date', c.date],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-4 py-2">
                    <dt className="shrink-0 text-slate-500">{label}</dt>
                    <dd className="min-w-0 break-words text-right font-medium text-slate-900">{value || '—'}</dd>
                  </div>
                ))}
              </dl>
              <div className="border-t border-slate-200 p-4">
                {canEditLetter && <Button variant="outline" className="mb-2 w-full" onClick={startEdit}>Edit certificate details</Button>}
                <Button variant="outline" className="h-11 w-full border-teal-600 text-teal-800" onClick={open}>
                  <FileText className="mr-1.5 h-4 w-4" />{verified ? 'Open signed certificate' : 'Preview certificate'}
                </Button>
                <p className="mt-2 text-xs text-slate-600">Credits and CGPA come from the marksheet. The signature and stamp appear after certificate verification.</p>
              </div>
            </section>
            <PhdCheckActions student={student} itemKey="course_work_certificate" canAct={canAct} canVerify={canEditLetter} onChanged={onChanged} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
