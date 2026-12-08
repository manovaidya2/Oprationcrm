import { useState } from 'react';
import { FileSpreadsheet, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { downloadBankStatement } from '@/lib/bankStatementExcel';
import { rangeText } from '@/lib/bankRec';

// Download one bank's statement (Excel) for the chosen payment dates. compact = an icon button (a row of the bank list).
export function BankStatementButton({ bank, from, to, compact = false }) {
  const [busy, setBusy] = useState(false);
  const run = async e => {
    e?.stopPropagation();
    setBusy(true);
    try {
      const n = await downloadBankStatement({ bank, from, to });
      toast.success(`${bank.label}: statement downloaded — ${n} payment${n === 1 ? '' : 's'}, ${rangeText(from, to)}`);
    } catch (err) { toast.error(err.message || 'Could not make the Excel file'); }
    finally { setBusy(false); }
  };
  const label = `Download ${bank.label} statement (Excel)`;
  if (compact) {
    return (
      <Button type="button" variant="outline" size="sm" className="h-8 w-8 p-0" onClick={run} disabled={busy} title={label} aria-label={label}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin"/> : <FileSpreadsheet className="h-4 w-4 text-emerald-700"/>}
      </Button>
    );
  }
  return (
    <Button type="button" variant="outline" className="h-9 gap-1.5 border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50" onClick={run} disabled={busy} title={label}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin"/> : <FileSpreadsheet className="h-4 w-4"/>}Download Excel
    </Button>
  );
}
