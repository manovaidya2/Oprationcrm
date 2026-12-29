// A PhD letter as a PDF file that is downloaded at once, without the window "Print / Save PDF" (the PhD Coordinator's downloads).
// The letter is made as for printing (lib/phdLetters.js), in a frame nobody sees. Each of its pages is drawn by the browser itself,
// so it looks exactly as the printed one, and is put on a page of the PDF as a picture of 288 dots per inch.
const SCALE = 3;
const MM = 25.4 / 96;   // one CSS pixel in mm

const loaded = win => new Promise(done => (win.document.readyState === 'complete' ? done() : win.addEventListener('load', done, { once: true })));
const pause = ms => new Promise(done => setTimeout(done, ms));
async function asDataUrl(src) {
  const answer = await fetch(src);
  if (!answer.ok) throw new Error('A picture of the letter could not be read. Try again.');
  const blob = await answer.blob();
  return new Promise((done, fail) => { const reader = new FileReader(); reader.onload = () => done(reader.result); reader.onerror = () => fail(reader.error); reader.readAsDataURL(blob); });
}

// one page of the letter as a canvas: the page with its styles and pictures is put in an SVG picture, which the browser draws
async function draw(page) {
  const doc = page.ownerDocument;
  const { width, height } = page.getBoundingClientRect();
  const copy = page.cloneNode(true);
  copy.style.margin = '0'; copy.style.boxShadow = 'none';   // as it is printed
  await Promise.all([...copy.querySelectorAll('img')].map(async img => {   // a picture in a picture must carry its own data
    const src = img.getAttribute('src');
    if (src && !src.startsWith('data:')) img.setAttribute('src', await asDataUrl(src));
  }));
  const body = doc.defaultView.getComputedStyle(doc.body);
  const box = doc.createElement('div');   // in the place of the body
  box.style.width = `${width}px`; box.style.height = `${height}px`; box.style.fontFamily = body.fontFamily; box.style.color = body.color;
  const style = doc.createElement('style');
  style.textContent = [...doc.querySelectorAll('style')].map(s => s.textContent).join('\n');
  box.append(style, copy);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject x="0" y="0" width="100%" height="100%">${new XMLSerializer().serializeToString(box)}</foreignObject></svg>`;
  const picture = new Image();
  picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await picture.decode();
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * SCALE); canvas.height = Math.round(height * SCALE);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return { canvas, width: Math.round(width * MM * 100) / 100, height: Math.round(height * MM * 100) / 100 };   // in mm
}

// The pages of a letter: [{ canvas, width, height (mm) }]. open(win): writes the letter into the window it is given (the functions
// of lib/phdLetters.js); what it throws is thrown on
export async function phdLetterPages(open) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1000px;height:1400px;border:0;opacity:0;pointer-events:none';
  document.body.appendChild(frame);
  try {
    const win = frame.contentWindow;
    await open(win);
    const pages = [...win.document.querySelectorAll('.page')];
    if (!pages.length) throw new Error('The document could not be made. Try again.');
    await loaded(win);   // its pictures are there, and it is fitted on the page
    await win.document.fonts.ready;
    await Promise.all([...win.document.images].map(img => img.decode().catch(() => {})));
    await pause(60);
    const drawn = [];
    for (const page of pages) drawn.push(await draw(page));
    return drawn;
  } finally { frame.remove(); }
}

const fileName = name => `${String(name).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()}.pdf`;

// … and downloaded as one PDF file. name: of the file, without ".pdf"
export async function downloadPhdLetterPdf(name, open) {
  const [pages, { jsPDF }] = await Promise.all([phdLetterPages(open), import('jspdf')]);
  let pdf;
  for (const { canvas, width, height } of pages) {
    const orientation = width > height ? 'landscape' : 'portrait';
    if (pdf) pdf.addPage([width, height], orientation);
    else pdf = new jsPDF({ unit: 'mm', format: [width, height], orientation, compress: true });
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, width, height, undefined, 'FAST');
  }
  pdf.save(fileName(name));
}
