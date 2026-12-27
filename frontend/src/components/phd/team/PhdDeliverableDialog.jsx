import { PhdEntranceResultDialog } from './PhdEntranceResultDialog';
import { PhdLetterDialog } from './PhdLetterDialog';
import { PhdCourseMarksDialog } from './PhdCourseMarksDialog';
import { PhdCourseCertificateDialog } from './PhdCourseCertificateDialog';

// The window of one document made in the CRM, by its deliverable key. Used in PhD Inventory and in the PhD Accountant's
// Deliverable Verification. canAct: PhD Coordinator; canEditLetter: PhD Accountant.
export function PhdDeliverableDialog({ student, itemKey, canAct, canEditLetter, onClose, onChanged }) {
  if (itemKey === 'entrance_exam_letter') {
    return <PhdEntranceResultDialog student={student} canAct={canAct} canEditLetter={canEditLetter} onClose={onClose} onSaved={onChanged} />;
  }
  if (itemKey === 'course_work_marksheet') {
    return student.entranceResult?.courseMarks ? <PhdCourseMarksDialog student={student} canEdit={canEditLetter} onClose={onClose} onSaved={onChanged} /> : null;
  }
  if (itemKey === 'course_work_certificate') {
    return <PhdCourseCertificateDialog student={student} canAct={canAct} canEditLetter={canEditLetter} onClose={onClose} onChanged={onChanged} />;
  }
  return <PhdLetterDialog student={student} kind={itemKey === 'registration_letter' ? 'registration' : 'offer'} canAct={canAct} canEditLetter={canEditLetter} onClose={onClose} onChanged={onChanged} />;
}
