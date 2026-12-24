// The PhD letters as printable A4 pages in a new window (Print / Save as PDF). What stands on them comes ready from the
// server (backend utils/phdEntranceResult.js); the letterhead's pictures are in public/phd-letter/.
import { toast } from 'sonner';

const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');

// positions in mm, measured on the university's own letter
const STYLE = `
  * { box-sizing: border-box; }
  body { margin: 0; background: #e8edf3; color: #000; font-family: Cambria, Caladea, 'Noto Serif', Georgia, serif; }
  .actions { position: sticky; top: 0; z-index: 2; display: flex; justify-content: flex-end; gap: 8px; padding: 12px 20px; background: rgba(232,237,243,.94); font-family: Arial, sans-serif; }
  button { border: 0; border-radius: 8px; padding: 10px 14px; cursor: pointer; font-weight: 700; }
  .primary { background: #0f766e; color: #fff; } .ghost { background: #cbd5e1; color: #0f172a; }
  .page { position: relative; width: 210mm; height: 297mm; margin: 0 auto 24px; background: #fff; overflow: hidden; box-shadow: 0 16px 45px rgba(15,23,42,.18); -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .head { position: absolute; left: 0; top: 0; width: 210mm; } .foot { position: absolute; left: 0; bottom: 0; width: 210mm; }
  .mark { position: absolute; left: 76.6mm; top: 93.1mm; width: 56.3mm; }
  .body { position: absolute; left: 25.4mm; right: 25.4mm; top: 63.5mm; font-size: 12pt; line-height: 7.5mm; }
  h1 { margin: 0; text-align: center; font: 400 17.5pt/8mm 'Lucida Sans Unicode', 'Lucida Sans', 'Open Sans', 'Segoe UI', sans-serif; text-decoration: underline; text-underline-offset: 1.2mm; text-decoration-thickness: .35mm; }
  .line { display: flex; justify-content: space-between; margin-top: 3mm; padding-right: 3.6mm; font-weight: 700; }
  p { margin: 5mm 0 0; } p.first { margin-top: 12.4mm; } p.near { margin-top: 0; }
  h2 { margin: 5mm 0 0; font-size: 14pt; line-height: 8mm; }
  ul { margin: 5.2mm 0 0; padding-left: 12.7mm; }
  .sign { position: absolute; right: 15mm; top: 237mm; width: 65mm; text-align: left; font-weight: 700; font-size: 12pt; line-height: 7.5mm; }
  .sign-images { display: flex; align-items: center; gap: 1mm; }
  .sign-images img { display: block; height: auto; }
  .seal { width: 26mm; } .signature { width: 38mm; }
  .sign-caption { margin-left: 2mm; }
  @page { size: A4; margin: 0; }
  @media print { body { background: #fff; } .actions { display: none; } .page { margin: 0; box-shadow: none; } }`;

const file = name => `${window.location.origin}/phd-letter/${name}`;

function page(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${STYLE}</style></head><body>
  <div class="actions"><button class="ghost" onclick="window.close()">Close</button><button class="primary" onclick="window.print()">Print / Save PDF</button></div>
  <main class="page"><img class="mark" src="${file('watermark.png')}" alt=""><img class="head" src="${file('header.webp')}" alt="North East Christian University"><img class="foot" src="${file('footer.png')}" alt="">${body}</main>
</body></html>`;
}

function show(html) {
  const win = window.open('', '_blank');
  if (!win) return toast.error('Popup blocked. Allow popups to open the letter.');
  win.document.open();
  win.document.write(html);
  win.document.close();
}

// Ph.D. Entrance Exam Result. The space above "Controller of Examinations" is for the university's signature and stamp.
export function openEntranceResultLetter(l) {
  show(page(`Entrance Exam Result ${l.applicationNo} ${l.name}`, `
  <div class="body">
    <h1>Ph.D. ENTRANCE EXAM RESULT</h1>
    <div class="line"><span>Date: ${esc(l.date)}</span><span>Ref: ${esc(l.ref)}</span></div>
    <p class="first">This is to certify that:</p>
    <p><b>${esc(l.name)}</b></p>
    ${l.childOf ? `<p class="near">${esc(l.childOf)}</p>` : ''}
    <p>Application No. &nbsp;${esc(l.applicationNo)}</p>
    <p>Subject/Discipline : ${esc(l.subject)}</p>
    <p>has appeared in the Ph.D. Entrance Examination conducted by North East Christian University for admission to the Ph.D. Programme.</p>
    <h2>Examination Result</h2>
    <ul><li>Entrance Examination Marks Obtained: ${esc(l.marks)}</li><li>Maximum Marks: ${esc(l.maxMarks)}</li><li>Result Status: <b>${l.qualified ? 'QUALIFIED' : 'NOT QUALIFIED'}</b></li></ul>
    <p>${l.qualified
      ? 'The candidate is hereby declared <b>Qualified for Interview</b> for admission to the Ph.D. Programme, subject to fulfillment of all eligibility conditions prescribed by the University and applicable regulations.'
      : 'The candidate is hereby declared <b>Not Qualified for Interview</b> for admission to the Ph.D. Programme.'}</p>
  </div>
  <div class="sign">
    <div class="sign-images"><img class="seal" src="${file('stamp.png')}" alt="University seal"><img class="signature" src="${file('signature.png')}" alt="Controller's signature"></div>
    <div class="sign-caption">Controller of Examinations</div>
  </div>`));
}
