const express = require('express');
const cors    = require('cors');
const helmet  = require('helmet');
const morgan  = require('morgan');
const path    = require('path');

const errorHandler = require('./middleware/error');
const routes       = require('./routes/index');
const { announceChanges } = require('./utils/realtime');
const compressJson = require('./utils/compressJson');

const app = express();

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: process.env.CLIENT_ORIGIN?.split(',') || '*', credentials: true }));
app.use(express.json({ limit: '5mb' }));
app.use(morgan('dev'));

// Static uploads
// chat files: a gzipped one (e.g. a PDF stored as .pdf.gz) is sent with Content-Encoding: gzip and its own type, so
// the browser opens the normal file; no byte ranges for these (they would be ranges of the gzipped bytes)
app.use('/uploads/chat', express.static(path.join(__dirname, '../uploads/chat'), {
  acceptRanges: false,
  setHeaders: (res, filePath) => {
    if (!filePath.endsWith('.gz')) return;
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Content-Type', express.static.mime.lookup(filePath.slice(0, -3)) || 'application/octet-stream');
    res.setHeader('Vary', 'Accept-Encoding');
  },
}));
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Health check
// lagMs: how late the server's own clock tick ran in the last minute (the worst one). Node does one thing at a time:
// a big number means a heavy request held everything else up for that long.
let worstLag = 0, lagWindow = [];
{
  let last = Date.now();
  setInterval(() => {
    const now = Date.now();
    const lag = Math.max(0, now - last - 500);
    last = now;
    lagWindow.push(lag); if (lagWindow.length > 120) lagWindow.shift();
    worstLag = Math.max(...lagWindow);
  }, 500).unref();
}
app.get('/api/health', (_req, res) => res.json({ ok: true, ts: Date.now(), lagMs: worstLag, upMin: Math.round(process.uptime() / 60), memMb: Math.round(process.memoryUsage().rss / 1048576) }));

// requests that took long are written to the server log: which page, how long, how big
app.use('/api', (req, res, next) => {
  const started = Date.now();
  res.on('finish', () => {
    const took = Date.now() - started;
    if (took >= 1500) console.warn(`[slow] ${took} ms ${req.method} ${req.originalUrl.split('?')[0]} ${res.statusCode} ${res.getHeader('content-length') || '?'} bytes ${req.user?.role || ''}`);
  });
  next();
});

// All API routes (a successful change is announced live to the pages that show it)
app.use('/api', compressJson, announceChanges, routes);

// 404
app.use((req, res) => res.status(404).json({ error: 'Not found' }));

// Error handler
app.use(errorHandler);

module.exports = app;
