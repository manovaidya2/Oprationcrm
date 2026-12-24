import { phdMoney, rupee } from '@/lib/phd';

// How much of the fee has come, as one bar: verified money, money waiting for the accountant's check, and what is not
// paid yet (the empty part). The figures are always written with it: in the legend here, or in the page's own tiles
// or columns when legend is false, so the colours are never the only sign.
// thin: for a row of a list.
export function PhdMoneyBar({ fees, legend = true, thin = false, className = '' }) {
  const m = phdMoney(fees);
  const label = `Verified ${rupee(m.verified)}, waiting for check ${rupee(m.waiting)}, not paid yet ${rupee(m.notPaid)}, of a total fee of ${rupee(m.total)}`;
  return (
    <div className={className}>
      <div role="img" aria-label={label} className={`flex w-full gap-0.5 overflow-hidden rounded-full bg-slate-200 ${thin ? 'h-1.5' : 'h-3'}`}>
        {m.verified > 0 && <span className="min-w-1.5 bg-emerald-600" style={{ width: `${m.verifiedPct}%` }} />}
        {m.waiting > 0 && <span className="min-w-1.5 bg-amber-400" style={{ width: `${m.waitingPct}%` }} />}
      </div>
      {legend && (
        <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
          <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />Verified <span className="font-semibold tabular-nums text-slate-900">{rupee(m.verified)}</span></li>
          <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-amber-400" />Waiting for check <span className="font-semibold tabular-nums text-slate-900">{rupee(m.waiting)}</span></li>
          <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-slate-300" />Not paid yet <span className="font-semibold tabular-nums text-slate-900">{rupee(m.notPaid)}</span></li>
        </ul>
      )}
    </div>
  );
}
