import { useAuth } from '@/context/AuthContext';
import PhdTeamScholarPage from './PhdTeamScholarPage';

// A scholar's page as the PhD team opens it (every centre). Who is looking decides the part beside the details:
// the PhD Coordinator checks and sends on and makes the timeline, the PhD Accountant checks the payments and decides,
// Admin looks, and can delete the student for good (to do the work of a login, Admin opens that login's panel: lib/phdAs.js). area / section: the side it opens on (the Research Work list opens the Research Work side); make: the timeline form of that side is open at once.
export default function PhdTeamScholar({ scholarId, onBack, backLabel, area, section, make }) {
  const { user } = useAuth();
  const role = user?.role;
  return (
    <PhdTeamScholarPage key={scholarId} scholarId={scholarId} startArea={area} startSection={section} startMaking={make} onBack={onBack} backLabel={backLabel}
      mode={role === 'PhdAccountant' ? 'accountant' : 'coordinator'} canAct={role === 'PhdCoordinator' || role === 'PhdAccountant'} canDelete={role === 'Admin'} anyStage={!!user?.adminAs} />
  );
}
