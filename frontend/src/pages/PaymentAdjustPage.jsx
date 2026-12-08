import { useSearchParams } from 'react-router-dom';
import { Building2, Scale, Wallet } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import CentreLedger from './paymentadjust/CentreLedger';
import AdvanceTab from './paymentdesk/AdvanceTab';

// A centre-by-centre ledger for adjusting payments, and the Payment Desk's Centre Advance (the same component as
// there, so an advance entered on either page shows on the other).
const TABS = [
  { value: 'ledger', label: 'Ledger', icon: Building2, Comp: CentreLedger },
  { value: 'advance', label: 'Centre Advance', icon: Wallet, Comp: AdvanceTab },
];

export default function PaymentAdjustPage() {
  const [search, setSearch] = useSearchParams();
  const tab = search.get('tab') === 'advance' ? 'advance' : 'ledger';

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-100 text-sky-700"><Scale className="h-5 w-5" /></span>
          Payment Adjust
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-500">
          Adjust student balances centre by centre, and keep each centre's advance account. Click a centre to see its students.
        </p>
      </div>

      <Tabs value={tab} onValueChange={v => setSearch(v === 'ledger' ? {} : { tab: v }, { replace: true })}>
        <TabsList className="h-auto flex-wrap justify-start gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1.5">
          {TABS.map(t => (
            <TabsTrigger key={t.value} value={t.value} className="gap-2 rounded-lg px-4 py-2 text-sm data-[state=active]:bg-white data-[state=active]:shadow-sm">
              <t.icon className="h-4 w-4" />{t.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {TABS.map(t => (
          <TabsContent key={t.value} value={t.value} className="mt-5">{tab === t.value && <t.Comp />}</TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
