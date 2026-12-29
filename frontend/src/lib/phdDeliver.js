// The documents made in the CRM as the PhD Coordinator gets them, after the PhD Accountant verified them: each is downloaded at
// once as a PDF file (lib/phdLetterPdf.js), without the window "Print / Save PDF". The server gives the marksheet, the certificate
// and the research letters only when they are verified.
import { phdTeamApi } from '@/lib/api';
import { downloadPhdLetterPdf } from '@/lib/phdLetterPdf';
import { openAdmissionOfferLetter, openCourseCertificate, openEntranceResultLetter, openRegistrationInstructions, openRegistrationLetter, openResearchLetter, openVerifiedCourseMarks } from '@/lib/phdLetters';

const READY = {   // everything of these is in the scholar already: [its part, how it is written]
  entrance_exam_letter: ['letter', openEntranceResultLetter], admission_offer_letter: ['offer', openAdmissionOfferLetter], registration_letter: ['registration', openRegistrationLetter],
};
const SIGNED = {   // these are read again with their signature
  course_work_marksheet:   async (id, win) => { const { marks, signature } = await phdTeamApi.verifiedCourseMarks(id); openVerifiedCourseMarks(win, marks, signature); },
  course_work_certificate: async (id, win) => { const { certificate, signature } = await phdTeamApi.verifiedCourseCertificate(id); openCourseCertificate(certificate, signature, win); },
};

// item: the deliverable ({ _id, name }). The file is named after it and the student
export function downloadPhdDeliverable(scholar, item) {
  const key = item._id;
  const write = READY[key] ? win => READY[key][1](scholar.entranceResult[READY[key][0]], win)
    : SIGNED[key] ? win => SIGNED[key](scholar._id, win)
      : win => openResearchLetter(scholar, key, win);
  return downloadPhdLetterPdf(`${item.name} - ${scholar.name}`, write);
}
// the page of instructions that goes with the registration letter
export const downloadPhdInstructions = scholar => downloadPhdLetterPdf(`Registration instructions - ${scholar.name}`, win => openRegistrationInstructions(scholar.entranceResult.registration, win));
