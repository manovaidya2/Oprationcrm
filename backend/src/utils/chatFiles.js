// Team chat attachments: photos, audio and PDFs. Photos come already shrunk by the browser (resized, WebP / JPEG);
// a voice note is recorded small (Opus). Here the file is stored under uploads/chat with a random name. A PDF (or a
// WAV recording) is also gzipped when that makes it smaller — the server sends it back with Content-Encoding: gzip,
// so the browser opens it as the normal file (see app.js). Images and compressed audio are kept as they came.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const multer = require('multer');

const CHAT_DIR = path.join(__dirname, '../../uploads/chat');
if (!fs.existsSync(CHAT_DIR)) fs.mkdirSync(CHAT_DIR, { recursive: true });

const KINDS = {
  image: ['.jpg', '.jpeg', '.png', '.webp', '.gif'],
  audio: ['.mp3', '.m4a', '.aac', '.ogg', '.oga', '.opus', '.webm', '.weba', '.wav', '.mp4'],
  pdf:   ['.pdf'],
};
const GZIP_EXT = ['.pdf', '.wav'];   // worth gzipping (the others are compressed already)
const MAX_BYTES = 25 * 1024 * 1024;
const MAX_FILES = 5;

const extOf = name => path.extname(String(name || '')).toLowerCase();
const kindOf = (name, mime = '') => {
  const ext = extOf(name);
  if (KINDS.image.includes(ext) && /^image\//.test(mime || 'image/')) return 'image';
  if (KINDS.pdf.includes(ext)) return 'pdf';
  if (KINDS.audio.includes(ext)) return 'audio';
  return null;
};

// multer: kept in memory (so a PDF can be gzipped before it is written)
const chatUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: MAX_FILES },
  fileFilter: (_req, file, cb) => (kindOf(file.originalname, file.mimetype)
    ? cb(null, true)
    : cb(Object.assign(new Error(`${file.originalname}: only photos, audio and PDF files can be sent`), { status: 400 }))),
});

const cleanName = name => String(name || 'file').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').slice(0, 120);

// write one uploaded file; returns what the message keeps
function saveChatFile(file, meta = {}) {
  const kind = kindOf(file.originalname, file.mimetype);
  const ext = extOf(file.originalname) || (kind === 'pdf' ? '.pdf' : '');
  const id = crypto.randomBytes(16).toString('hex');
  let data = file.buffer;
  let gzip = false;
  if (GZIP_EXT.includes(ext)) {
    const zipped = zlib.gzipSync(file.buffer, { level: 9 });
    if (zipped.length < file.buffer.length * 0.95) { data = zipped; gzip = true; }   // only when it is worth it
  }
  const stored = `${id}${ext}${gzip ? '.gz' : ''}`;
  fs.writeFileSync(path.join(CHAT_DIR, stored), data);
  const originalSize = Number(meta.originalSize) > file.size ? Number(meta.originalSize) : file.size;   // before the browser shrank it
  return {
    url: `/uploads/chat/${stored}`,
    name: cleanName(file.originalname),
    mime: file.mimetype || '',
    kind,
    size: data.length,
    originalSize,
    gzip,
    ...(Number(meta.width) > 0 ? { width: Math.round(meta.width), height: Math.round(meta.height) } : {}),
    ...(Number(meta.duration) > 0 ? { duration: Math.round(Number(meta.duration)) } : {}),
  };
}

module.exports = { chatUpload, saveChatFile, CHAT_DIR, MAX_FILES, MAX_BYTES };
