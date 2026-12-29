import { useState } from 'react';
import { MEDIA } from '@/lib/api';

// The scholar's photo; the first letter of the name when there is no photo, or when its file cannot be opened
export function PhdTfPhoto({ src, name, className, letterClass }) {
  const [broken, setBroken] = useState('');   // the photo that did not open: a new one is tried again
  if (src && broken !== src) return <img src={`${MEDIA}${src}`} alt="" loading="lazy" onError={() => setBroken(src)} className={`${className} shrink-0 border border-slate-200 object-cover`} />;
  return <span className={`${className} ${letterClass} flex shrink-0 items-center justify-center font-bold`}>{name?.charAt(0)?.toUpperCase() || '?'}</span>;
}
