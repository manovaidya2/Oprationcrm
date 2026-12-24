import PhdPayments from '@/components/phd/admin/PhdPayments';
import PhdAccountantScholar from '@/components/phd/accountant/PhdAccountantScholar';

// The PhD Accountant's payments page: every PhD payment the centres entered, the ones waiting for the check first.
// "Check" opens the payment with its screenshot to verify or reject it.
export default function PhdAccountantPaymentsPage() {
  return (
    <PhdPayments canCheck
      heading={(
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-800">PhD Payments</h1>
            <span className="rounded-full bg-teal-700 px-2.5 py-0.5 text-xs font-bold text-white">PhD</span>
          </div>
          <p className="mt-1 text-sm text-slate-500">Every PhD payment entered by the centres, with its PhD bank. Open a waiting payment to match it with the screenshot, then verify or reject it.</p>
        </div>
      )}
      renderScholar={(id, onBack) => <PhdAccountantScholar key={id} scholarId={id} backLabel="PhD Payments" onBack={onBack} />} />
  );
}
