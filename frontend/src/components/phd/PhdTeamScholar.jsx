import { useAuth } from '@/context/AuthContext';
import PhdScholarDetail from './PhdScholarDetail';
import { PhdCoordinatorPanel } from './PhdCoordinatorPanel';

// A scholar's page as the PhD team opens it (every centre): the centre's page without the centre's buttons, with the
// coordinator's part on top. Only the PhD Coordinator acts there; Admin looks.
export default function PhdTeamScholar({ scholarId, onBack, backLabel }) {
  const { user } = useAuth();
  const canAct = user?.role === 'PhdCoordinator';
  return (
    <PhdScholarDetail key={scholarId} scholarId={scholarId} readOnly onBack={onBack} backLabel={backLabel}
      teamPanel={(scholar, apply) => <PhdCoordinatorPanel scholar={scholar} apply={apply} canAct={canAct} />} />
  );
}
