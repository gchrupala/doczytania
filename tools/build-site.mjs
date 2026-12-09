// Writes a static page for every published shelf, so a shelf can be read
// without JavaScript (search engines, link previews, AI assistants):
//   node tools/build-site.mjs <shelves> <site>
// <shelves> holds the files of the shelves branch (<folder>/<slug>.json);
// <site> is a copy of the app. Each shelf gets <site>/polka/<folder>/<slug>/
// with index.html (polka.html with the list in it) and polka.json (the file
// it was built from). Run by .github/workflows/pages.yml.

import fs from 'node:fs';
import path from 'node:path';
import { esc, countText, parseShelf, shelfHtml } from '../js/shelf-view.js';
import { parseShelfPath } from '../js/sync.js';

const [shelvesDir, siteDir] = process.argv.slice(2);
if (!shelvesDir || !siteDir) {
  console.error('node tools/build-site.mjs <shelves> <site>');
  process.exit(2);
}

const template = fs.readFileSync(path.join(siteDir, 'polka.html'), 'utf8');

// polka.html, at polka/<folder>/<slug>/, with this shelf in it.
function staticPage(shelf, shelfPath) {
  const swap = (html, re, text) => {
    if (!re.test(html)) throw new Error(`polka.html: no ${re}`);
    return html.replace(re, () => text);
  };
  let html = template;
  html = swap(html, /<meta charset="utf-8">/, '<meta charset="utf-8">\n  <base href="../../../">');
  html = swap(html, /<title>[^<]*<\/title>/, `<title>${esc(shelf.name)} — Doczytania</title>`);
  const about = shelf.description || `${shelf.name}: ${countText(shelf.items.length, shelf.kind)}.`;
  html = swap(html, /<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(about)}">`);
  html = swap(html, /<main id="app" class="shelf-page">[\s\S]*?<\/main>/, `<main id="app" class="shelf-page" data-shelf="${esc(shelfPath)}">${shelfHtml(shelf, { search: false })}</main>`);
  return html.replace(/\s*<noscript>[\s\S]*?<\/noscript>/, '');
}

let n = 0;
for (const folder of fs.existsSync(shelvesDir) ? fs.readdirSync(shelvesDir) : []) {
  const dir = path.join(shelvesDir, folder);
  if (folder.startsWith('.') || !fs.statSync(dir).isDirectory()) continue;
  for (const file of fs.readdirSync(dir)) {
    const shelfPath = parseShelfPath(`${folder}/${file.replace(/\.json$/, '')}`);
    if (!file.endsWith('.json') || !shelfPath) continue;
    const text = fs.readFileSync(path.join(dir, file), 'utf8');
    let shelf;
    try {
      shelf = parseShelf(JSON.parse(text));
    } catch {
      shelf = null;
    }
    if (!shelf) {
      console.warn(`skipped ${folder}/${file}: not a shelf file`);
      continue;
    }
    const out = path.join(siteDir, 'polka', shelfPath);
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'index.html'), staticPage(shelf, shelfPath));
    fs.writeFileSync(path.join(out, 'polka.json'), text);
    console.log(`polka/${shelfPath}/ (${shelf.items.length})`);
    n += 1;
  }
}
console.log(`${n} shelf page(s)`);
