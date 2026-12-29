import { useAuth } from '@/context/AuthContext';
import PhdPayments from '@/components/phd/admin/PhdPayments';
import { PhdPageHead } from '@/components/phd/team/PhdListParts';

const TEXT = {
  coordinator: {
    admission: ['Fees Submitted by Centre', 'Every admission fee payment the centres submitted. Open the proof, then send the payment to the PhD Accountant for verification.'],
    work: ['Research Work Payments', 'Every Research Work payment the centres submitted. Open the proof, then send the payment to the PhD Accountant for verification.'],
  },
  accountant: {
    admission: ['PhD Payments', 'Admission fee payments the PhD Coordinator sent to you. Open a waiting payment to match it with the screenshot, then verify or reject it.'],
    work: ['Research Work Payments', 'Research Work payments the PhD Coordinator sent to you. Open a waiting payment to match it with the screenshot, then verify or reject it.'],
  },
};

// The payments of the centres, in two pages kept apart: the admission fee, and the Research Work charge (work).
// The PhD Coordinator sends each one to the PhD Accountant; the PhD Accountant verifies or rejects what was sent.
export default function PhdFeesPage({ work = false }) {
  const { user } = useAuth();
  const coordinator = user?.role === 'PhdCoordinator';
  const purpose = work ? 'work' : 'admission';
  const [title, about] = TEXT[coordinator ? 'coordinator' : 'accountant'][purpose];
  return <PhdPayments key={purpose} purpose={purpose} canSend={coordinator} canCheck={user?.role === 'PhdAccountant'} heading={<PhdPageHead title={title} about={about} />} />;
}
