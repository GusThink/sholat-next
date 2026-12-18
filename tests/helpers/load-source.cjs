// Memuat source ekstensi + modul lib sebagai satu skrip vm (import/export distrip).
const { readFileSync } = require('node:fs');
const path = require('node:path');

// Urutan penting: modul yang dipakai modul lain dimuat lebih dulu.
const LIB_ORDER = ['i18n.js', 'time.js', 'schedule.js', 'qibla.js', 'weather.js', 'hijri.js', 'keynav.js', 'accent.js', 'locations.js', 'net.js', 'ics.js'];

function stripModuleSyntax(src) {
    return src
        .replace(/^import\s*\{[\s\S]*?\}\s*from\s*['"][^'"]+['"];\s*$/gm, '')
        .replace(/^import .*;$/gm, '')
        .replace(/^export default class/m, 'class')
        .replace(/^export /gm, '');
}

function loadExtensionSource() {
    const root = path.resolve(__dirname, '../../extension');
    const parts = LIB_ORDER.map(file =>
        `// ---- lib/${file} ----\n${stripModuleSyntax(readFileSync(path.join(root, 'lib', file), 'utf8'))}`);
    parts.push(stripModuleSyntax(readFileSync(path.join(root, 'extension.js'), 'utf8')));
    return parts.join('\n');
}

function loadLibSource(file) {
    const root = path.resolve(__dirname, '../../extension/lib');
    return stripModuleSyntax(readFileSync(path.join(root, file), 'utf8'));
}

module.exports = { loadExtensionSource, loadLibSource, stripModuleSyntax, LIB_ORDER };
