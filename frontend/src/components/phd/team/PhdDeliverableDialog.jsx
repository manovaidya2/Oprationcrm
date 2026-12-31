import { PhdRdcLetterDialog } from './PhdRdcLetterDialog';
import { PhdEntranceResultDialog } from './PhdEntranceResultDialog';
import { PhdLetterDialog } from './PhdLetterDialog';
import { PhdCourseMarksDialog } from './PhdCourseMarksDialog';
import { PhdCourseCertificateDialog } from './PhdCourseCertificateDialog';
import { PhdGuideAllotmentDialog } from './PhdGuideAllotmentDialog';
import { PhdSynopsisLetterDialog } from './PhdSynopsisLetterDialog';

// The window of one document made in the CRM, by its deliverable key. Used in PhD Inventory and in the PhD Accountant's
// Deliverable Soft Copy Verification. canAct: PhD Inventory; canEditLetter: PhD Accountant.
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
  if (itemKey === 'guide_allotment_letter') {
    return <PhdGuideAllotmentDialog student={student} canAct={canAct} canEditLetter={canEditLetter} onClose={onClose} onChanged={onChanged} />;
  }
  if (itemKey === 'rdc_letter' || itemKey === 'pre_thesis_letter' || itemKey === 'thesis_letter' || itemKey === 'viva_voce_letter' || itemKey === 'notification') {
    return <PhdRdcLetterDialog itemKey={itemKey} student={student} canAct={canAct} canEditLetter={canEditLetter} onClose={onClose} onChanged={onChanged} />;
  }
  if (itemKey === 'synopsis_letter') {
    return <PhdSynopsisLetterDialog student={student} canAct={canAct} canEditLetter={canEditLetter} onClose={onClose} onChanged={onChanged} />;
  }
  return <PhdLetterDialog student={student} kind={itemKey === 'registration_letter' ? 'registration' : 'offer'} canAct={canAct} canEditLetter={canEditLetter} onClose={onClose} onChanged={onChanged} />;
}
