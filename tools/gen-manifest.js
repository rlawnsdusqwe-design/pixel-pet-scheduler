// v5/manifest.json → v5/manifest.js (바탕화면·패널 창에서 바로 읽도록)
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'v5');
const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
fs.writeFileSync(path.join(dir, 'manifest.js'), 'window.V5_MANIFEST = ' + JSON.stringify(m) + ';\n');
console.log('v5/manifest.js', m.version);
