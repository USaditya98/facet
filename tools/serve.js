// Local preview: node tools/serve.js, then open http://localhost:5173
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
http.createServer((q, r) => {
  let p = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (p.endsWith(path.sep)) p += 'index.html';
  if (!p.startsWith(root + path.sep)) return r.writeHead(403).end();
  fs.readFile(p, (e, d) => e ? r.writeHead(404).end() : r.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(d));
}).listen(5173, '127.0.0.1', () => console.log('http://localhost:5173'));
