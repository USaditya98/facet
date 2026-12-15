// Builds the CrazyGames version into dist/crazygames and dist/facet-crazygames.zip: node tools/build-crazygames.js
// Same game code; index.html turns on their SDK and the portal switch (see portal.js). No service worker, app manifest or icons.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..'), out = path.join(root, 'dist', 'crazygames'), zip = path.join(root, 'dist', 'facet-crazygames.zip');
const FILES = ['style.css', 'portal.js', 'audio.js', 'core.js', 'myth.js', 'ui.js', 'tactics.js', 'tactics-ui.js', 'fonts/manrope.woff2', 'fonts/OFL.txt'];
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
for (const f of FILES) fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }), fs.copyFileSync(path.join(root, f), path.join(out, f));
let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
html = html.replace(/\s*<meta (property|name)="(og|twitter):[^>]*>/g, '').replace(/\s*<link rel="(manifest|icon|apple-touch-icon)"[^>]*>/g, '').replace(/\s*<meta name="(apple-mobile-web-app-[a-z-]+|mobile-web-app-capable)"[^>]*>/g, '');
const head = '<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>\n<script>window.PORTAL = \'crazygames\';</script>\n';
if (!html.includes('<link rel="stylesheet" href="style.css">')) throw Error('index.html changed: stylesheet link not found');
html = html.replace('<link rel="stylesheet" href="style.css">', head + '<link rel="stylesheet" href="style.css">');
for (const bad of ['manifest', 'sw.js', 'og:', 'apple-touch-icon']) if (html.includes(bad)) throw Error('left in index.html: ' + bad);
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.rmSync(zip, { force: true });
// Windows' own tar writes zips (-a picks the format from the name); GNU tar from Git Bash cannot, so prefer the Windows one.
const tar = process.platform === 'win32' && fs.existsSync('C:/Windows/System32/tar.exe') ? 'C:/Windows/System32/tar.exe' : 'tar';
execFileSync(tar, ['-a', '-c', '-f', '../facet-crazygames.zip', 'index.html', ...FILES], { cwd: out });
const size = fs.statSync(zip).size;
console.log(`Built ${path.relative(root, zip)}: ${FILES.length + 1} files, ${(size / 1024).toFixed(0)} KB`);
