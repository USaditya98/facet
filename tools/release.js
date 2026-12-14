// Run before publishing, so players see the Update button: node tools/release.js 1.4
const fs = require('fs'), path = require('path'), v = process.argv[2], at = f => path.join(__dirname, '..', f);
if (!/^[0-9.]+$/.test(v || '')) { console.error('Give a version, for example: node tools/release.js 1.4'); process.exit(1); }
for (const f of ['core.js', 'ui.js']) {
  const next = fs.readFileSync(at(f), 'utf8').replace(/const VERSION = '[^']*'/, `const VERSION = '${v}'`);
  if (!next.includes(`const VERSION = '${v}'`)) throw Error('VERSION not found in ' + f);
  fs.writeFileSync(at(f), next);
}
fs.writeFileSync(at('version.json'), `{ "version": "${v}" }\n`);
console.log('Version', v);
