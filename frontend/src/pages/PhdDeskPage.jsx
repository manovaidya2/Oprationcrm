import { Inbox } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { PhdEmpty, PhdPageHead } from '@/components/phd/team/PhdListParts';
import { phdRoleLabel } from '@/lib/phd';

// The first page of the PhD-team logins whose work is not decided yet (PhD Inventory, PhD Dispatch, Research Work
// Coordinator, TF Panel). When a role gets its work, it gets pages of its own and leaves this one.
export default function PhdDeskPage() {
  const { user } = useAuth();
  return (
    <div className="space-y-6">
      <PhdPageHead title={phdRoleLabel(user?.role)} />
      <PhdEmpty icon={Inbox} title="Nothing here yet" about="The work of this panel will show here once it is added." />
    </div>
  );
}
