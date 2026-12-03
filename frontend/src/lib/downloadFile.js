import { MEDIA } from '@/lib/api';

// Save an uploaded file (e.g. /uploads/123.pdf) under a readable name. Falls back to opening it in a new tab.
export async function downloadFile(url, name) {
  const full = /^https?:/.test(url) ? url : `${MEDIA}${url}`;
  const ext = (String(url).match(/\.[a-z0-9]{2,5}$/i) || [''])[0];
  const fileName = `${String(name || 'file').replace(/[\\/:*?"<>|]+/g, ' ').trim()}${ext && !String(name).toLowerCase().endsWith(ext.toLowerCase()) ? ext : ''}`;
  try {
    const res = await fetch(full);
    if (!res.ok) throw new Error(String(res.status));
    const href = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = href; a.download = fileName;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  } catch {
    window.open(full, '_blank', 'noopener');
  }
}
