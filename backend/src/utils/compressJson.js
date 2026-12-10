const zlib = require('zlib');

// Sends JSON answers gzip-compressed (a list of students is mostly repeated field names: it shrinks 10–20 times),
// when the browser says it accepts gzip and the answer is big enough to be worth it. Built on Node's own zlib.
const MIN_BYTES = 1024;

module.exports = function compressJson(req, res, next) {
  if (!/\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) return next();
  const plain = res.json.bind(res);
  res.json = function json(body) {
    let text;
    try { text = JSON.stringify(body, req.app.get('json replacer'), req.app.get('json spaces')); } catch { return plain(body); }
    if (typeof text !== 'string' || text.length < MIN_BYTES || res.headersSent || res.getHeader('Content-Encoding')) return plain(body);
    zlib.gzip(text, { level: 5 }, (err, zipped) => {
      if (err || res.headersSent) { if (!res.headersSent) plain(body); return; }
      res.set('Content-Type', 'application/json; charset=utf-8');
      res.set('Content-Encoding', 'gzip');
      res.vary('Accept-Encoding');
      res.send(zipped);
    });
    return res;
  };
  next();
};
