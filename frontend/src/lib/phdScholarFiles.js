// The photograph and the signatures of PhD scholars, saved to the computer: one image, or a ZIP file with a folder for
// each scholar. The ZIP is written here (stored, not compressed: the images are compressed already), so nothing is loaded for it.
import { MEDIA } from '@/lib/api';

// [field, label on screen, file name]
export const PHD_SCHOLAR_IMAGES = [
  ['photo', 'Photograph', 'photograph'],
  ['studentSignature', "Student's signature", 'student-signature'],
  ['guardianSignature', "Father / guardian's signature", 'guardian-signature'],
];

export const phdFileUrl = path => (!path ? '' : /^https?:/.test(path) ? path : `${MEDIA}${path}`);
const clean = text => String(text || '').replace(/[\\/]+/g, '-').replace(/[:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
const extension = path => (String(path).match(/\.[a-z0-9]{2,5}$/i) || ['.jpg'])[0].toLowerCase();
const scholarName = s => clean([s.name, s.enrollmentNumber].filter(Boolean).join(' ')) || 'scholar';
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function bytesOf(path) {
  const res = await fetch(phdFileUrl(path));
  if (!res.ok) throw new Error(`The file could not be read (${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
}

// ── a ZIP file of [{ name, bytes }] ──
const CRC = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
  return table;
})();
function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
export function zipBlob(files) {
  if (files.length > 65000) throw new Error('Too many files for one ZIP file. Search or filter the list and download in parts.');
  const text = new TextEncoder();
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const body = []; const index = [];
  let offset = 0;
  for (const file of files) {
    const name = text.encode(file.name);
    const size = file.bytes.length;
    const crc = crc32(file.bytes);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);   // 0x0800: the name is UTF-8
    local.setUint16(10, time, true); local.setUint16(12, date, true);
    local.setUint32(14, crc, true); local.setUint32(18, size, true); local.setUint32(22, size, true); local.setUint16(26, name.length, true);
    body.push(local.buffer, name, file.bytes);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true); entry.setUint16(6, 20, true); entry.setUint16(8, 0x0800, true);
    entry.setUint16(12, time, true); entry.setUint16(14, date, true);
    entry.setUint32(16, crc, true); entry.setUint32(20, size, true); entry.setUint32(24, size, true); entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    index.push(entry.buffer, name);
    offset += 30 + name.length + size;
    if (offset > 0xFFF00000) throw new Error('The files are too large for one ZIP file. Search or filter the list and download in parts.');
  }
  const indexSize = index.reduce((n, part) => n + part.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, indexSize, true); end.setUint32(16, offset, true);
  return new Blob([...body, ...index, end.buffer], { type: 'application/zip' });
}

// one image of one scholar, e.g. "RAHUL SHARMA NECU-PHD-26-0412 photograph.jpg"
export async function downloadPhdScholarImage(scholar, field) {
  const [, , file] = PHD_SCHOLAR_IMAGES.find(([key]) => key === field);
  const bytes = await bytesOf(scholar[field]);
  saveBlob(new Blob([bytes]), `${scholarName(scholar)} ${file}${extension(scholar[field])}`);
}

// one uploaded file of a scholar, e.g. "RAHUL SHARMA NECU-PHD-26-0412 Thesis.pdf"
export async function downloadPhdFile(scholar, name, path) {
  saveBlob(new Blob([await bytesOf(path)]), `${scholarName(scholar)} ${clean(name)}${extension(path)}`);
}

// The photographs and signatures of these scholars in one ZIP file, a folder for each scholar.
// Answers { files, scholars, failed }: how many images are in it, of how many scholars, and how many could not be read.
export async function downloadPhdScholarImages(rows, label) {
  const wanted = [];
  rows.forEach((s, i) => {
    const folder = rows.length === 1 ? scholarName(s) : `${String(i + 1).padStart(3, '0')} ${scholarName(s)}`;
    PHD_SCHOLAR_IMAGES.forEach(([field, , file]) => { if (s[field]) wanted.push({ scholar: s._id, path: s[field], name: `${folder}/${file}${extension(s[field])}` }); });
  });
  if (!wanted.length) throw new Error('No photograph or signature is uploaded');
  const files = new Array(wanted.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < wanted.length) {
      const at = next++;
      try { files[at] = { name: wanted[at].name, bytes: await bytesOf(wanted[at].path) }; } catch { /* counted below */ }
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, wanted.length) }, worker));
  const got = files.filter(Boolean);
  if (!got.length) throw new Error('The photographs and signatures could not be read. Try again.');
  saveBlob(zipBlob(got), `${rows.length === 1 ? scholarName(rows[0]) : `phd-${label}`} photos-and-signatures ${today()}.zip`);
  return { files: got.length, scholars: new Set(wanted.filter((_, i) => files[i]).map(w => w.scholar)).size, failed: wanted.length - got.length };
}
