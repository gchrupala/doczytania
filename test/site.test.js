import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { shelfHtml } from '../js/shelf-view.js';

const shelfFile = (n) => ({
  doczytaniaShelf: 1,
  name: 'Książki <i>',
  kind: 'book',
  status: 'read',
  changedAt: Date.UTC(2026, 11, 6, 12),
  items: Array.from({ length: n }, (_, k) => ({ title: `Tytuł ${k}`, url: `https://example.com/${k}`, kind: 'book', status: 'read', addedAt: 1, readAt: Date.UTC(2026, 10, 15, 12), author: 'A. Autor', rating: 4, note: 'Dobra.' })),
});

test('the shelf view: list, rating, note, escaping; search only where it can work', () => {
  const html = shelfHtml({ ...shelfFile(9), name: 'Książki <i>' });
  assert.ok(html.includes('Książki &lt;i&gt;'));
  assert.ok(html.includes('Tytuł 8') && html.includes('★★★★☆') && html.includes('Dobra.') && html.includes('przeczytano 15 lis 2026'));
  assert.ok(html.includes('id="q"'));
  assert.ok(!shelfHtml(shelfFile(9), { search: false }).includes('id="q"'));
  assert.ok(!shelfHtml(shelfFile(3)).includes('id="q"'));
});

test('static shelf pages: one per published shelf, readable without JavaScript', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'doczytania-site-'));
  const shelves = path.join(tmp, 'shelves');
  const site = path.join(tmp, 'site');
  fs.mkdirSync(path.join(shelves, 'ja'), { recursive: true });
  fs.mkdirSync(site);
  fs.copyFileSync(new URL('../polka.html', import.meta.url), path.join(site, 'polka.html'));
  fs.writeFileSync(path.join(shelves, 'README.md'), '#');
  fs.writeFileSync(path.join(shelves, 'ja', 'ksiazki.json'), JSON.stringify(shelfFile(2)));
  fs.writeFileSync(path.join(shelves, 'ja', 'zle.json'), '{"nie": 1}');
  fs.writeFileSync(path.join(shelves, 'ja', 'Złe.json'), JSON.stringify(shelfFile(1)));
  const out = execFileSync('node', [new URL('../tools/build-site.mjs', import.meta.url).pathname, shelves, site], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  assert.match(out, /1 shelf page/);
  const page = fs.readFileSync(path.join(site, 'polka', 'ja', 'ksiazki', 'index.html'), 'utf8');
  assert.ok(page.includes('<base href="../../../">'));
  assert.ok(page.includes('<title>Książki &lt;i&gt; — Doczytania</title>'));
  assert.ok(page.includes('data-shelf="ja/ksiazki"') && page.includes('Tytuł 1') && page.includes('★★★★☆'));
  assert.ok(!page.includes('<noscript>') && !page.includes('Wczytuję'));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(site, 'polka', 'ja', 'ksiazki', 'polka.json'), 'utf8')), shelfFile(2));
  assert.deepEqual(fs.readdirSync(path.join(site, 'polka', 'ja')), ['ksiazki']);
  fs.rmSync(tmp, { recursive: true });
});

test('the version shown in the settings is the version of the app files', () => {
  const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  const worker = /const VERSION = 'v(\d+)';/.exec(read('sw.js'))?.[1];
  const shown = /const VERSION = '(\d+)';/.exec(read('js/app.js'))?.[1];
  assert.ok(worker);
  assert.equal(shown, worker);
});
