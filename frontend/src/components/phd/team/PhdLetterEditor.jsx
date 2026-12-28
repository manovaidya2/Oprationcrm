import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function PhdLetterEditor({ fields, initial, optional = [], onSave, onClose, busy, setBusy }) {
  const [values, setValues] = useState(initial);
  async function submit(event) {
    event.preventDefault();
    const changes = Object.fromEntries(Object.entries(values).filter(([key, value]) => value !== initial[key]));
    if ('marks' in changes) changes.marks = Number(changes.marks);
    if (!Object.keys(changes).length) return onClose();
    setBusy(true);
    try {
      await onSave(changes);
      toast.success('Letter updated');
      onClose();
    } catch (err) { toast.error(err.message || 'Could not update the letter'); }
    finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      {fields.map(([key, label, type, options]) => {
        const props = { value: values[key], disabled: busy, onChange: e => setValues({ ...values, [key]: e.target.value }) };
        return <label key={key} className="block text-sm font-medium">{label}
          {options ? <select {...props} className="block h-10 w-full rounded-md border px-3">
            {options.map(option => <option key={option}>{option}</option>)}
          </select> : <Input {...props} type={type} required={!['childOf', 'address', 'supervisorName', ...optional].includes(key)}
            maxLength={key === 'address' ? 1000 : key === 'topic' ? 300 : 200} min={type === 'number' ? 0 : undefined}
            max={type === 'number' ? 100 : undefined} step="any" />}
        </label>;
      })}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>Save changes</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}
