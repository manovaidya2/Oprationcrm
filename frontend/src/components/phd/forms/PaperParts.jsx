import { Check, ImagePlus, PenLine } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import { PAPER_UNIVERSITY, getAt, monthText, paperId, phdImageProblem, usePaper } from '@/lib/phdForms';
import { phdDate } from '@/lib/phd';

// The pieces of the university's paper forms, drawn on screen: the sheet, numbered lines, tick boxes, tables, photo and
// signature places. Each one is a field while the centre fills the form, and plain text when the sheet is only read.

// The centre is not shown whose forms these are: for its login the sheet has no university heading (logo, name, Act, address).
export function PaperSheet({ title, children }) {
  const { user } = useAuth();
  const centre = user?.role === 'Center';
  return (
    <div className="mx-auto w-full max-w-5xl rounded-sm border border-slate-300 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.08),0_12px_32px_-12px_rgba(15,23,42,0.18)]">
      {!centre && <header className="flex items-center gap-4 border-b-2 border-[#35627F] px-4 py-4 sm:gap-6 sm:px-10 sm:py-6">
        <img src="/necu-logo.png" alt="NECU logo" width="58" height="92" className="h-[72px] w-auto shrink-0 sm:h-[92px]" />
        <div className="min-w-0 flex-1 text-[#35627F] sm:text-center">
          <p className="font-serif text-lg font-bold leading-tight sm:text-3xl">{PAPER_UNIVERSITY.name}</p>
          <p className="mt-1 text-[11px] leading-snug sm:text-xs">{PAPER_UNIVERSITY.act}</p>
          <p className="mt-0.5 text-[11px] font-semibold sm:text-sm">{PAPER_UNIVERSITY.address}</p>
        </div>
      </header>}
      <div className={`px-4 pb-8 sm:px-10 ${centre ? 'pt-6 sm:pt-8' : 'pt-5'}`}>
        <h2 className="mx-auto w-fit border-b border-slate-900 pb-0.5 text-center text-base font-bold tracking-wide text-slate-900 sm:text-lg">{title}</h2>
        {children}
      </div>
    </div>
  );
}

// one numbered line of the paper
export function PaperItem({ no, title, need, hint, children }) {
  return (
    <div className="flex gap-2 py-2.5 sm:gap-3">
      <span className={`w-6 shrink-0 text-sm font-semibold tabular-nums text-[#35627F] sm:w-7 ${title ? 'pt-1' : 'sm:pt-2'}`}>{no}.</span>
      <div className="min-w-0 flex-1">
        {title && <p className="mb-1 pt-1 text-sm font-semibold text-slate-900">{title}{need && <Need />}{hint && <span className="font-normal text-slate-500"> {hint}</span>}</p>}
        {children}
      </div>
    </div>
  );
}
function Need() {
  const { readOnly } = usePaper();
  return readOnly ? null : <span className="text-red-600" title="Must be filled"> *</span>;
}

const lineOf = marked => `border-0 border-b bg-transparent px-1 text-sm font-medium text-slate-900 outline-none transition-colors focus:border-teal-700 focus:bg-teal-50 ${marked ? 'border-red-500 bg-red-50' : 'border-slate-400 border-dotted hover:bg-slate-50'}`;
const shown = (value, type) => (type === 'date' ? (value ? phdDate(value) : '') : type === 'month' ? monthText(value) : String(value ?? ''));

// a value that is only shown: the sheet is read, or it comes from the Application Form
export function PaperText({ children, className = '', locked, emptyText = 'Not in the Application Form' }) {
  const empty = children === '' || children === null || children === undefined;
  return (
    <span className={`block min-h-9 break-words border-b border-dotted px-1 py-2 text-sm font-medium ${locked ? 'border-slate-300 bg-sky-50/70 text-slate-900' : 'border-slate-300 text-slate-900'} ${className}`}>
      {empty ? <span className="font-normal text-slate-400">{locked ? emptyText : '—'}</span> : children}
    </span>
  );
}

// the bare field: used on a line (PaperField) and inside a table cell
function Control({ path, type = 'text', upper, clean, area, options, label, className = '', ...rest }) {
  const { data, set, marks } = usePaper();
  const value = getAt(data, path) ?? '';
  const marked = marks.has(path);
  const shared = { id: paperId(path), value, 'aria-invalid': marked || undefined, 'aria-label': label };
  const change = e => { let v = e.target.value; if (upper) v = v.toUpperCase(); if (clean) v = clean(v); set(path, v); };
  if (options) {
    return (
      <select {...shared} onChange={change} className={`h-9 w-full ${lineOf(marked)} ${className}`}>
        <option value="">Select…</option>
        {options.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  }
  if (area) return <textarea {...shared} rows={area} onChange={change} className={`block w-full resize-y py-1 leading-6 ${lineOf(marked)} ${className}`} {...rest} />;
  return <input {...shared} type={type} onChange={change} autoComplete="off" className={`h-9 w-full ${lineOf(marked)} ${className}`} {...rest} />;
}

// "Label ________". locked: shown, not typed (value = what to show, when it is not the field itself)
export function PaperField({ path, label, need, className = '', locked, value, type, labelClass = '', emptyText, ...rest }) {
  const { data, readOnly } = usePaper();
  const fixed = readOnly || locked;
  const Label = fixed ? 'span' : 'label';
  return (
    <div className={`min-w-0 sm:flex sm:items-end sm:gap-2 ${className}`}>
      {label && <Label htmlFor={fixed ? undefined : paperId(path)} className={`block shrink-0 text-sm text-slate-700 sm:pb-2 ${labelClass}`}>{label}{need && !locked && <Need />}</Label>}
      <div className="min-w-0 flex-1">
        {fixed ? <PaperText locked={locked && !readOnly} emptyText={emptyText}>{shown(value ?? getAt(data, path), type)}</PaperText> : <Control path={path} type={type} {...rest} />}
      </div>
    </div>
  );
}

// a line with one box for each character (PIN code, Aadhaar)
export function PaperBoxes({ path, label, need, length, locked }) {
  const { data, set, marks, readOnly } = usePaper();
  const value = String(getAt(data, path) ?? '').replace(/\D/g, '').slice(0, length);
  const marked = marks.has(path);
  const W = 24;
  const style = {
    width: length * W + 1, letterSpacing: `calc(${W}px - 1ch)`, paddingLeft: `calc((${W}px - 1ch) / 2)`,
    backgroundImage: `repeating-linear-gradient(to right, ${marked ? '#ef4444' : '#94a3b8'} 0 1px, transparent 1px ${W}px)`,
  };
  const box = `h-8 max-w-full overflow-hidden whitespace-nowrap border-y font-mono text-sm leading-8 text-slate-900 ${marked ? 'border-red-500 bg-red-50' : 'border-slate-400'}`;
  const fixed = readOnly || locked;
  const Label = fixed ? 'span' : 'label';
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
      {label && <Label htmlFor={fixed ? undefined : paperId(path)} className="shrink-0 text-sm text-slate-700">{label}{need && !locked && <Need />}</Label>}
      {fixed
        ? <span className={`block ${box} ${locked && !readOnly ? 'bg-sky-50/70' : ''}`} style={style}>{value}</span>
        : <input id={paperId(path)} aria-label={label ? undefined : 'Digits'} aria-invalid={marked || undefined} inputMode="numeric" autoComplete="off" value={value}
            onChange={e => set(path, e.target.value.replace(/\D/g, '').slice(0, length))} className={`${box} bg-transparent outline-none focus:bg-teal-50 focus:ring-2 focus:ring-teal-600`} style={style} />}
    </div>
  );
}

// tick boxes, one answer. options: 'Male' or ['General', 'GEN'] (stored, printed)
export function PaperChoice({ path, label, options, locked, value }) {
  const { data, set, marks, readOnly } = usePaper();
  const now = value ?? getAt(data, path) ?? '';
  const marked = marks.has(path);
  const fixed = readOnly || locked;
  return (
    <div role="radiogroup" aria-label={label} aria-invalid={marked || undefined} className={`flex w-fit flex-wrap gap-x-5 gap-y-1 rounded px-1 py-0.5 ${marked ? 'bg-red-50 ring-1 ring-red-500' : locked && !readOnly ? 'bg-sky-50/70' : ''}`}>
      {options.map((option, i) => {
        const [key, text] = Array.isArray(option) ? option : [option, option];
        const on = now === key;
        return (
          <label key={key} className={`relative flex min-h-8 items-center gap-1.5 text-sm ${fixed ? '' : 'cursor-pointer'} ${on ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>
            <input type="radio" id={i === 0 ? paperId(path) : undefined} name={paperId(path)} checked={on} disabled={fixed} onChange={() => set(path, key)} className="peer sr-only" />
            <span className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center border peer-focus-visible:ring-2 peer-focus-visible:ring-teal-600 peer-focus-visible:ring-offset-1 ${on ? 'border-[#35627F] bg-[#35627F] text-white' : 'border-slate-500 bg-white'}`}>{on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}</span>
            {text}
          </label>
        );
      })}
    </div>
  );
}

// the paper's tables. cols: [{ key, label, width, …field options }], rows: how many; path + index + key = the field
export function PaperTable({ path, first, rows, cols, cell, minWidth = 720, after }) {
  const { data, readOnly } = usePaper();
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full border-collapse text-sm" style={{ minWidth }}>
        <thead>
          <tr className="bg-[#35627F]/[0.07] text-left text-xs font-semibold text-slate-800">
            {first && <th scope="col" className="sticky left-0 z-[1] border border-slate-400 bg-[#f1f5f8] px-2 py-1.5">{first}</th>}
            {cols.map(c => <th key={c.key} scope="col" className="border border-slate-400 px-2 py-1.5" style={{ width: c.width }}>{c.label}</th>)}
            {after && !readOnly && <th scope="col" className="w-9 bg-white"><span className="sr-only">Remove</span></th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((name, i) => (
            <tr key={i}>
              {first && <th scope="row" className="sticky left-0 z-[1] whitespace-nowrap border border-slate-400 bg-white px-2 py-1 text-left font-semibold text-slate-800">{name}</th>}
              {cols.map(col => {
                const { key, label, type, options, inputMode, clean, placeholder } = col;
                const own = cell?.(i, key) || {};
                const at = `${path}.${i}.${key}`;
                const fixed = readOnly || own.locked;
                return (
                  <td key={key} className={`border border-slate-400 align-middle ${own.locked && !readOnly ? 'bg-sky-50/70' : ''}`}>
                    {fixed
                      ? <span className="block min-h-9 break-words px-2 py-2 font-medium text-slate-900">{shown(own.value ?? getAt(data, at), type)}</span>
                      : <Control path={at} label={`${name}: ${label}`} type={type} options={options} inputMode={inputMode} clean={clean} placeholder={placeholder} className="border-b-transparent" />}
                  </td>
                );
              })}
              {after && !readOnly && <td className="pl-1">{after(i)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function useImage(field) {
  const { images, pickImage, marks, readOnly } = usePaper();
  const choose = e => {
    const file = e.target.files?.[0] || null;
    e.target.value = '';
    if (!file) return;
    const problem = phdImageProblem(file);
    if (problem) toast.error(problem); else pickImage(field, file);
  };
  return { url: images[field] || '', marked: marks.has(field), readOnly, choose };
}
const ACCEPT = 'image/jpeg,image/png,image/webp';

// the photo box. fromFirst: the same photo, shown on the second form
export function PaperPhoto({ fromFirst }) {
  const { url, marked, readOnly, choose } = useImage('photo');
  const frame = `relative flex h-44 w-36 flex-col items-center justify-center overflow-hidden border text-center text-xs ${marked ? 'border-2 border-red-500 bg-red-50 text-red-700' : 'border-slate-500 text-slate-500'}`;
  const picture = url && <img src={url} alt="Photograph of the student" className="h-full w-full object-cover" />;
  if (readOnly || fromFirst) return <div className={frame}>{picture || 'No photograph'}</div>;
  return (
    <label className={`${frame} group cursor-pointer hover:bg-teal-50 focus-within:ring-2 focus-within:ring-teal-600`}>
      <input id={paperId('photo')} type="file" accept={ACCEPT} className="sr-only" onChange={choose} aria-label={url ? 'Change the photograph' : 'Upload the photograph'} />
      {picture || <><ImagePlus className="mb-1.5 h-6 w-6 text-teal-700" /><span className="px-3 font-semibold text-slate-700">Upload photograph</span><span className="mt-0.5 px-2">Passport size, JPG or PNG</span></>}
      {url && <span className="absolute inset-x-0 bottom-0 bg-slate-900/75 py-1 text-xs font-medium text-white">Change photo</span>}
    </label>
  );
}

// a signature place: the image of the signature on the line
export function PaperSignature({ field, caption, fromFirst }) {
  const { url, marked, readOnly, choose } = useImage(field);
  const spot = `flex h-20 w-64 max-w-full items-center justify-center border-b ${marked ? 'border-red-500 bg-red-50' : 'border-slate-700'}`;
  const picture = url && <img src={url} alt={caption} className="max-h-[72px] max-w-full object-contain" />;
  return (
    <div className="w-64 max-w-full">
      {readOnly || fromFirst ? <div className={spot}>{picture || <span className="text-xs text-slate-400">No signature</span>}</div> : (
        <label className={`relative ${spot} cursor-pointer hover:bg-teal-50 focus-within:ring-2 focus-within:ring-teal-600`}>
          <input id={paperId(field)} type="file" accept={ACCEPT} className="sr-only" onChange={choose} aria-label={`${url ? 'Change' : 'Upload'}: ${caption}`} />
          {picture || <span className="flex items-center gap-1.5 text-sm font-semibold text-teal-800"><PenLine className="h-4 w-4" />Upload signature</span>}
        </label>
      )}
      <p className="mt-1 text-center text-xs font-semibold text-slate-800">{caption}{!fromFirst && <Need />}</p>
      {!readOnly && !fromFirst && url && <p className="text-center text-xs text-slate-500">Click the signature to change it</p>}
    </div>
  );
}
