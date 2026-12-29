import { ExternalLink, FileText } from 'lucide-react';
import { MEDIA } from '@/lib/api';

const look = 'inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600';

// What the TF Panel put on a demand: the final PDF and the link, to open
export function PhdDemandFiles({ item, className = '' }) {
  if (!item.file && !item.link) return null;
  return (
    <span className={`flex flex-wrap gap-2 ${className}`}>
      {item.file && <a href={`${MEDIA}${item.file.fileUrl}`} target="_blank" rel="noreferrer" title={item.file.fileName} className={look}><FileText className="h-3.5 w-3.5" />Open file</a>}
      {item.link && <a href={item.link} target="_blank" rel="noreferrer" title={item.link} className={look}><ExternalLink className="h-3.5 w-3.5" />Open link</a>}
    </span>
  );
}
