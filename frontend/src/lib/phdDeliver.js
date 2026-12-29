// The documents made in the CRM as the PhD Coordinator gets them, after the PhD Accountant verified them: each opens in a window
// with "Print / Save PDF". The server gives the marksheet, the certificate and the research letters only when they are verified.
import { toast } from 'sonner';
import { phdTeamApi } from '@/lib/api';
import { openAdmissionOfferLetter, openCourseCertificate, openEntranceResultLetter, openRegistrationLetter, openResearchLetter, openVerifiedCourseMarks } from '@/lib/phdLetters';

const READY = {   // everything of these is in the scholar already: [its part, how it opens]
  entrance_exam_letter: ['letter', openEntranceResultLetter], admission_offer_letter: ['offer', openAdmissionOfferLetter], registration_letter: ['registration', openRegistrationLetter],
};
const SIGNED = {   // these are read again with their signature
  course_work_marksheet:   async (id, win) => { const { marks, signature } = await phdTeamApi.verifiedCourseMarks(id); if (!win.closed) openVerifiedCourseMarks(win, marks, signature); },
  course_work_certificate: async (id, win) => { const { certificate, signature } = await phdTeamApi.verifiedCourseCertificate(id); if (!win.closed) openCourseCertificate(certificate, signature, win); },
};

export async function openPhdDeliverable(scholar, key) {
  if (READY[key]) return READY[key][1](scholar.entranceResult[READY[key][0]]);
  if (!SIGNED[key]) return openResearchLetter(scholar, key);
  const win = window.open('', '_blank');
  if (!win) return toast.error('Allow popups to open the document.');
  try { await SIGNED[key](scholar._id, win); }
  catch (e) { win.close(); toast.error(e.message || 'Could not open the document.'); }
}
