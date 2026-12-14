// Run before publishing, so players see the Update button: node tools/release.js 1.4
const fs = require('fs'), path = require('path'), v = process.argv[2], at = f => path.join(__dirname, '..', f);
if (!/^[0-9.]+$/.test(v || '')) { console.error('Give a version, for example: node tools/release.js 1.4'); process.exit(1); }
const ui = fs.readFileSync(at('ui.js'), 'utf8'), next = ui.replace(/const VERSION = '[^']*'/, `const VERSION = '${v}'`);
if (!next.includes(`const VERSION = '${v}'`)) throw Error('VERSION not found in ui.js');
fs.writeFileSync(at('ui.js'), next);
fs.writeFileSync(at('version.json'), `{ "version": "${v}" }\n`);
console.log('Version', v);
