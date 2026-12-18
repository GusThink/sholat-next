// Memastikan setiap impor relatif di extension.js benar-benar diekspor modul tujuan.
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const entryFiles = ['extension/extension.js', 'extension/prefs.js'];
let checked = 0;
const errors = [];

for (const entry of entryFiles) {
    const src = fs.readFileSync(path.join(root, entry), 'utf8');
    const re = /import\s*\{([^}]*)\}\s*from\s*['"](\.\/[^'"]+)['"];/g;
    let match;
    while ((match = re.exec(src))) {
        const names = match[1].split(',').map(name => name.trim()).filter(Boolean);
        const target = path.join(root, path.dirname(entry), match[2]);
        if (!fs.existsSync(target)) {
            errors.push(`${entry}: modul tidak ditemukan -> ${match[2]}`);
            continue;
        }
        const mod = fs.readFileSync(target, 'utf8');
        for (const name of names) {
            checked++;
            const exported = new RegExp(`export (?:const|function|class) ${name}\\b`).test(mod);
            if (!exported) {
                errors.push(`${entry}: "${name}" tidak diekspor oleh ${match[2]}`);
            }
        }
    }
}

for (const file of fs.readdirSync(path.join(root, 'extension/lib'))) {
    if (!file.endsWith('.js')) continue;
    const src = fs.readFileSync(path.join(root, 'extension/lib', file), 'utf8');
    if (/from\s*['"]gi:\/\//.test(src)) {
        errors.push(`extension/lib/${file}: modul murni tidak boleh mengimpor gi://`);
    }
}

if (errors.length > 0) {
    for (const error of errors) console.error(error);
    process.exit(1);
}
console.log(`OK: ${checked} simbol impor relatif valid.`);
