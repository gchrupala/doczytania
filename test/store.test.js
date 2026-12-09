import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/store.js';

const T0 = new Date(2026, 10, 2, 12, 0, 0).getTime();
const min = (n) => T0 + n * 60000;
let seq = 0;
const rnd = () => ((seq = (seq + 0.137) % 1), seq);

test('tracking parameters go, real ones stay', () => {
  assert.equal(
    S.cleanUrl('https://example.com/a?utm_source=x&id=5&fbclid=abc#:~:text=foo'),
    'https://example.com/a?id=5',
  );
  assert.equal(S.cleanUrl('https://youtu.be/abc?si=XYZ'), 'https://youtu.be/abc');
  assert.equal(S.cleanUrl('https://example.com/search?s=word'), 'https://example.com/search?s=word');
  assert.equal(S.cleanUrl('https://example.com/a?utm_medium=x'), 'https://example.com/a');
  assert.equal(S.cleanUrl('ftp://example.com/a'), null);
  assert.equal(S.cleanUrl('nie link'), null);
  assert.equal(S.cleanUrl('https://intranet/a'), null);
});

test('the same link under different spellings has one key', () => {
  const k = S.urlKey('https://www.example.com/post/?b=2&a=1#comments');
  assert.equal(k, 'example.com/post?a=1&b=2');
  assert.equal(S.urlKey('http://example.com/post?a=1&b=2&utm_source=t'), k);
  assert.equal(S.urlKey('https://m.example.com/post?a=1&b=2'), k);
  assert.notEqual(S.urlKey('https://example.com/post2'), k);
});

test('shared text from Android apps gives an address and a title', () => {
  assert.deepEqual(S.extractShared({ text: 'Ciekawy tekst https://example.com/a?utm_source=share' }), {
    url: 'https://example.com/a',
    title: 'Ciekawy tekst',
  });
  assert.deepEqual(S.extractShared({ title: 'Tytuł', text: 'https://example.com/b.' }), {
    url: 'https://example.com/b',
    title: 'Tytuł',
  });
  assert.deepEqual(S.extractShared({ url: 'https://example.com/c', text: 'https://example.com/c' }), {
    url: 'https://example.com/c',
    title: '',
  });
  assert.equal(S.extractShared({ text: 'sam tekst bez linku' }), null);
  assert.equal(S.extractShared({}), null);
});

test('kinds are guessed from the address', () => {
  assert.equal(S.guessKind('https://www.youtube.com/watch?v=1'), 'video');
  assert.equal(S.guessKind('https://arxiv.org/abs/2401.00001'), 'paper');
  assert.equal(S.guessKind('https://aclanthology.org/2024.acl-long.1.pdf'), 'paper');
  assert.equal(S.guessKind('https://example.org/files/report.pdf'), 'pdf');
  assert.equal(S.guessKind('https://someone.substack.com/p/x'), 'blog');
  assert.equal(S.guessKind('https://example.com/blog/hello'), 'blog');
  assert.equal(S.guessKind('https://open.spotify.com/episode/abc'), 'podcast');
  assert.equal(S.guessKind('https://bsky.app/profile/a/post/b'), 'thread');
  assert.equal(S.guessKind('https://www.theguardian.com/world/x'), 'article');
  assert.equal(S.guessKind('https://example.com/x', { kind: 'video' }), 'video');
  assert.equal(S.kindOf({ url: 'https://arxiv.org/abs/1', kind: 'blog' }), 'blog');
});

test('tags: commas or spaces, no hash, no duplicates, lower case', () => {
  assert.deepEqual(S.parseTags('Uczenie maszynowe, #NLP, nlp'), ['uczenie maszynowe', 'nlp']);
  assert.deepEqual(S.parseTags('#AI  mowa'), ['ai', 'mowa']);
  assert.deepEqual(S.parseTags(['A', ' a ', '']), ['a']);
  assert.deepEqual(S.parseTags(''), []);
});

test('adding a link twice keeps one and brings it back to unread', () => {
  const doc = S.emptyDoc();
  const first = S.addItem(doc, { url: 'https://example.com/a?utm_source=x', tags: 'nlp' }, min(0), rnd);
  assert.equal(first.existed, false);
  assert.equal(first.item.url, 'https://example.com/a');
  S.toggleRead(doc, first.item.id, min(1));
  assert.equal(doc.items[0].status, 'read');
  assert.equal(doc.items[0].readAt, min(1));
  const again = S.addItem(doc, { url: 'https://www.example.com/a/', title: 'A', tags: 'ai' }, min(2), rnd);
  assert.equal(again.existed, true);
  assert.equal(doc.items.length, 1);
  assert.equal(doc.items[0].status, 'unread');
  assert.equal(doc.items[0].readAt, null);
  assert.equal(doc.items[0].title, 'A');
  assert.deepEqual(doc.items[0].tags, ['nlp', 'ai']);
  assert.equal(S.addItem(doc, { url: 'nie link' }, min(3), rnd), null);
});

test('updates stamp updatedAt only when something changed', () => {
  const doc = S.emptyDoc();
  const { item } = S.addItem(doc, { url: 'https://example.com/a' }, min(0), rnd);
  S.updateItem(doc, item.id, { title: '' }, min(5));
  assert.equal(item.updatedAt, min(0));
  S.updateItem(doc, item.id, { title: 'Nowy', tags: 'x, y' }, min(5));
  assert.equal(item.updatedAt, min(5));
  assert.deepEqual(item.tags, ['x', 'y']);
  item.meta = { fetchedAt: min(6), title: 'Strona' };
  S.updateItem(doc, item.id, { url: 'https://example.com/b' }, min(7));
  assert.equal(item.meta, undefined);
});

test('search ignores case and Polish accents, and understands #tags', () => {
  const doc = S.emptyDoc();
  S.addItem(doc, { url: 'https://example.com/lodz', title: 'Spacer po Łodzi', tags: 'miasta' }, min(0), rnd);
  S.addItem(doc, { url: 'https://arxiv.org/abs/1', title: 'Attention is all you need', tags: 'nlp' }, min(1), rnd);
  const third = S.addItem(doc, { url: 'https://example.com/z' }, min(2), rnd).item;
  third.meta = { fetchedAt: min(3), title: 'Żółta łódź', description: 'O transformerach', excerpt: 'Długi tekst' };
  const titles = (opts) => S.filterItems(doc.items, opts).map(S.titleOf);
  assert.deepEqual(titles({ query: 'lodz' }), ['Żółta łódź', 'Spacer po Łodzi']);
  assert.deepEqual(titles({ query: 'ŁÓDŹ żółta' }), ['Żółta łódź']);
  assert.deepEqual(titles({ query: 'transformer' }), ['Żółta łódź']);
  assert.deepEqual(titles({ query: '#nlp' }), ['Attention is all you need']);
  assert.deepEqual(titles({ tag: 'miasta' }), ['Spacer po Łodzi']);
  assert.deepEqual(titles({ kind: 'paper' }), ['Attention is all you need']);
  S.toggleRead(doc, doc.items[0].id, min(10));
  assert.deepEqual(titles({ status: 'read' }), ['Spacer po Łodzi']);
  assert.equal(S.filterItems(doc.items, { status: 'unread' }).length, 2);
  assert.deepEqual(S.tagCounts(doc.items), [['miasta', 1], ['nlp', 1]]);
  assert.deepEqual(S.kindCounts(doc.items), [['article', 2], ['paper', 1]]);
});

test('parseDoc drops broken items and tombstoned ones', () => {
  const doc = S.parseDoc({
    items: [
      { id: 'a', url: 'https://example.com/a', status: 'read', readAt: 5, addedAt: 1, updatedAt: 5, tags: ['X'] },
      { id: 'b', url: 'javascript:alert(1)' },
      { id: 'c', url: 'https://example.com/c' },
      { id: 'a', url: 'https://example.com/dup' },
      { url: 'https://example.com/noid' },
    ],
    tombstones: { c: 10, bad: 'x' },
  });
  assert.deepEqual(
    doc.items.map((i) => [i.id, i.status, i.tags]),
    [['a', 'read', ['x']]],
  );
  assert.deepEqual(doc.tombstones, { c: 10 });
  assert.equal(S.parseDoc({ machines: [] }), null);
  assert.equal(S.parseDoc(null), null);
});

function twoDevices() {
  const phone = S.emptyDoc();
  S.addItem(phone, { url: 'https://example.com/a', tags: 'nlp' }, min(0), rnd);
  const laptop = S.mergeDocs(S.emptyDoc(), phone);
  return { phone, laptop };
}

test('merging keeps links from both devices and the newer edit', () => {
  const { phone, laptop } = twoDevices();
  const id = phone.items[0].id;
  S.updateItem(phone, id, { title: 'Z telefonu' }, min(5));
  S.updateItem(laptop, id, { title: 'Z laptopa' }, min(6));
  S.addItem(laptop, { url: 'https://example.com/b' }, min(7), rnd);
  const m1 = S.mergeDocs(phone, laptop);
  const m2 = S.mergeDocs(laptop, phone);
  assert.equal(S.stableJson(m1), S.stableJson(m2));
  assert.equal(m1.items.length, 2);
  assert.equal(m1.items.find((i) => i.id === id).title, 'Z laptopa');
});

test('deleted links stay deleted after merging', () => {
  const { phone, laptop } = twoDevices();
  const id = phone.items[0].id;
  S.deleteItem(phone, id, min(5));
  S.updateItem(laptop, id, { title: 'Edycja' }, min(6));
  const m = S.mergeDocs(laptop, phone);
  assert.equal(m.items.length, 0);
  assert.equal(m.tombstones[id], min(5));
});

test('page data from the Action survive a later edit on a device', () => {
  const { phone, laptop } = twoDevices();
  const id = phone.items[0].id;
  // The Action filled in the page data in the repository copy.
  const repo = structuredClone(phone);
  repo.items[0].meta = { fetchedAt: min(2), title: 'Strona', words: 1100 };
  // Meanwhile the laptop marked it read.
  S.toggleRead(laptop, id, min(3));
  const m = S.mergeDocs(laptop, repo);
  assert.equal(m.items[0].status, 'read');
  assert.equal(m.items[0].meta.title, 'Strona');
  assert.equal(S.readingMinutes(m.items[0]), 5);
});

test('the same address saved on two devices becomes one link', () => {
  const phone = S.emptyDoc();
  const laptop = S.emptyDoc();
  const a = S.addItem(phone, { url: 'https://example.com/x', tags: 'a', note: 'z telefonu' }, min(0), rnd).item;
  const b = S.addItem(laptop, { url: 'https://www.example.com/x/', tags: 'b' }, min(1), rnd).item;
  const m1 = S.mergeDocs(phone, laptop);
  const m2 = S.mergeDocs(laptop, phone);
  assert.equal(S.stableJson(m1), S.stableJson(m2));
  assert.equal(m1.items.length, 1);
  assert.equal(m1.items[0].id, a.id);
  assert.deepEqual(m1.items[0].tags, ['a', 'b']);
  assert.equal(m1.items[0].note, 'z telefonu');
  assert.ok(b.id in m1.tombstones);
  // Merging again changes nothing.
  assert.equal(S.stableJson(S.mergeDocs(m1, phone)), S.stableJson(m1));
});

test('renaming and removing tags', () => {
  const doc = S.emptyDoc();
  S.addItem(doc, { url: 'https://example.com/1', tags: 'ml, nlp' }, min(0), rnd);
  S.addItem(doc, { url: 'https://example.com/2', tags: 'ml' }, min(0), rnd);
  assert.equal(S.renameTag(doc, 'ml', 'Uczenie maszynowe', min(1)), 2);
  assert.deepEqual(doc.items.map((i) => i.tags), [['uczenie maszynowe', 'nlp'], ['uczenie maszynowe']]);
  S.renameTag(doc, 'nlp', '', min(2));
  assert.deepEqual(doc.items[0].tags, ['uczenie maszynowe']);
});

test('a file name as title gives way to the page title', () => {
  const item = { url: 'https://arxiv.org/pdf/2601.05705', title: '2601.05705.pdf', meta: { title: 'Logic-Parametric NLI' } };
  assert.equal(S.titleOf(item), 'Logic-Parametric NLI');
  assert.equal(S.titleOf({ ...item, meta: {} }), '2601.05705.pdf');
  assert.equal(S.titleOf({ ...item, title: 'Mój tytuł.pdf' }), 'Mój tytuł.pdf');
});

test('a PDF file is added once, keeps its address and shows its name until there is a title', () => {
  const doc = S.emptyDoc();
  const sha256 = 'a'.repeat(64);
  const fileUrl = (id) => `https://github.com/o/r/blob/main/ja/doczytania/${id}.pdf`;
  const { item, existed } = S.addFile(doc, { name: 'raport.pdf', size: 1234, sha256 }, fileUrl, T0, rnd);
  assert.equal(existed, false);
  assert.equal(item.url, fileUrl(item.id));
  assert.deepEqual(item.file, { name: 'raport.pdf', size: 1234, sha256 });
  assert.equal(S.titleOf(item), 'raport.pdf');
  assert.equal(S.kindOf(item), 'pdf');
  assert.ok(S.waitingForText(item));
  S.toggleRead(doc, item.id, min(1));
  const again = S.addFile(doc, { name: 'kopia.pdf', size: 1234, sha256 }, fileUrl, min(2), rnd);
  assert.equal(again.existed, true);
  assert.equal(doc.items.length, 1);
  assert.equal(doc.items[0].status, 'unread');
  S.updateItem(doc, item.id, { url: 'https://example.com/inny' }, min(3));
  assert.equal(doc.items[0].url, fileUrl(item.id));
  assert.equal(S.filterItems(doc.items, { query: 'raport' }).length, 1);
});

test('the text of a PDF from the Action is read, merged by fetchedAt and gives the reading time', () => {
  const base = { id: 'p1', url: 'https://arxiv.org/abs/2604.10333', title: '', status: 'unread', addedAt: T0, updatedAt: T0 };
  const withText = {
    ...base,
    meta: { fetchedAt: min(5), title: 'Artykuł', reflow: { path: 'ja/doczytania/p1.md', words: 22000, pages: 60, at: min(5) } },
  };
  const parsed = S.parseDoc({ items: [withText] }).items[0];
  assert.deepEqual(S.textOf(parsed), { path: 'ja/doczytania/p1.md', words: 22000, pages: 60, at: min(5) });
  assert.equal(S.readingMinutes(parsed), 100);
  assert.equal(S.waitingForText(parsed), false);
  // A device without the text yet, with a newer edit: the edit and the text both stay.
  const edited = { ...base, title: 'Mój tytuł', updatedAt: min(6), meta: { fetchedAt: min(1), title: 'Artykuł' } };
  const merged = S.mergeDocs({ items: [edited] }, { items: [withText] }).items[0];
  assert.equal(merged.title, 'Mój tytuł');
  assert.equal(S.textOf(merged).path, 'ja/doczytania/p1.md');
  // A failed attempt is kept, but there is no text; broken values are dropped.
  const failed = S.parseDoc({ items: [{ ...base, meta: { fetchedAt: min(5), reflow: { error: 'HTTPError: 403', attempts: 1, at: min(5) } } }] }).items[0];
  assert.equal(S.textOf(failed), null);
  assert.equal(failed.meta.reflow.error, 'HTTPError: 403');
  const broken = S.parseDoc({ items: [{ ...base, meta: { fetchedAt: min(5), reflow: { path: '../x', at: min(5) } }, file: { size: 3 } }] }).items[0];
  assert.equal(broken.meta.reflow, undefined);
  assert.equal(broken.file, undefined);
  assert.ok(S.waitingForText(broken));
  assert.equal(S.waitingForText({ ...base, url: 'https://example.com/post' }), false);
});

test('a page without a phone version waits for a text; one with a phone version does not', () => {
  const base = { id: 'w1', url: 'https://example.org/?p=1', title: '', status: 'unread', addedAt: T0, updatedAt: T0 };
  const desktop = S.parseDoc({ items: [{ ...base, meta: { fetchedAt: min(1), title: 'Wywiad', mobile: false } }] }).items[0];
  assert.equal(desktop.meta.mobile, false);
  assert.equal(S.textSource(desktop), 'page');
  assert.ok(S.waitingForText(desktop));
  const phone = S.parseDoc({ items: [{ ...base, meta: { fetchedAt: min(1), mobile: true } }] }).items[0];
  assert.equal(phone.meta.mobile, true);
  assert.equal(S.textSource(phone), null);
  assert.equal(S.waitingForText(phone), false);
  assert.equal(S.waitingForText({ ...base }), false); // not fetched yet: not known
  assert.equal(S.parseDoc({ items: [{ ...base, meta: { fetchedAt: min(1), mobile: 'no' } }] }).items[0].meta.mobile, undefined);
  const done = { ...desktop, meta: { ...desktop.meta, reflow: { path: 'ja/doczytania/w1.md', words: 2254, at: min(2) } } };
  assert.equal(S.waitingForText(done), false);
  assert.equal(S.readingMinutes(done), 10);
  // A copy from an older app without meta.mobile, as new as the full one:
  // the full one wins on either side.
  const old = { ...done, meta: { ...done.meta } };
  delete old.meta.mobile;
  assert.equal(S.mergeDocs({ items: [old] }, { items: [done] }).items[0].meta.mobile, false);
  assert.equal(S.mergeDocs({ items: [done] }, { items: [old] }).items[0].meta.mobile, false);
  // A PDF behind a redirect stays a PDF, whatever the page says.
  assert.equal(S.textSource({ ...base, meta: { fetchedAt: min(1), mobile: false, finalUrl: 'https://example.org/a.pdf' } }), 'pdf');
});

// ---------- shelves ----------

function library() {
  const doc = S.emptyDoc();
  const add = (url, fields, status, at) => {
    const { item } = S.addItem(doc, { url, ...fields }, min(at), rnd);
    if (status === 'read') S.updateItem(doc, item.id, { status: 'read' }, min(at + 1));
    return item;
  };
  add('https://www.goodreads.com/book/show/1', { title: 'Middlemarch', note: '★★★★★', tags: ['klasyka'] }, 'read', 1);
  add('https://www.goodreads.com/book/show/2', { title: 'Patria' }, 'read', 3);
  add('https://www.goodreads.com/book/show/3', { title: 'Artemis', tags: ['klasyka'] }, 'unread', 5);
  add('https://example.com/blog/post', { title: 'Wpis' }, 'read', 7);
  return doc;
}

test('slugs: ASCII from Polish names, unique among shelves', () => {
  assert.equal(S.slugify(' Przeczytane książki — 2026! '), 'przeczytane-ksiazki-2026');
  assert.equal(S.slugify('Łódź'), 'lodz');
  const doc = S.emptyDoc();
  const a = S.addShelf(doc, {}, min(0), rnd);
  const b = S.addShelf(doc, {}, min(1), rnd);
  assert.deepEqual([a.name, a.slug, a.kind, a.status, a.public], ['Przeczytane książki', 'przeczytane-ksiazki', 'book', 'read', false]);
  assert.equal(b.slug, 'przeczytane-ksiazki-2');
  S.updateShelf(doc, b.id, { slug: 'Do przeczytania' }, min(2));
  assert.equal(b.slug, 'do-przeczytania');
  S.updateShelf(doc, b.id, { slug: '', name: 'Ulubione' }, min(3));
  assert.equal(b.slug, 'ulubione');
  assert.equal(S.updateShelf(doc, b.id, { name: 'Ulubione' }, min(9)).updatedAt, min(3));
});

test('a shelf holds the links of its kind, status and tags, newest first; sent files stay out', () => {
  const doc = library();
  const titles = (fields) => S.shelfItems(doc.items, S.addShelf(doc, fields, min(10), rnd)).map((i) => i.title);
  assert.deepEqual(titles({}), ['Patria', 'Middlemarch']);
  assert.deepEqual(titles({ status: 'all', tags: 'klasyka' }), ['Artemis', 'Middlemarch']);
  assert.deepEqual(titles({ kind: '', status: 'read' }), ['Wpis', 'Patria', 'Middlemarch']);
  S.addFile(doc, { name: 'a.pdf', size: 1, sha256: 'ab' }, (id) => `https://github.com/o/r/blob/HEAD/${id}.pdf`, min(11), rnd);
  assert.deepEqual(titles({ kind: '', status: 'unread' }), ['Artemis']);
});

test('ratings: their own field, read from a Goodreads note, moved out of it when set', () => {
  const doc = S.emptyDoc();
  const { item } = S.addItem(doc, { url: 'https://example.com/b', note: '★★★★☆ (4/5)\n\nVery good.', kind: 'book' }, 1, rnd);
  assert.equal(S.ratingOf(item), 4);
  assert.equal(S.noteOf(item), 'Very good.');
  S.updateItem(doc, item.id, { rating: '5' }, 2);
  assert.equal(item.rating, 5);
  assert.equal(item.note, 'Very good.');
  assert.equal(S.ratingOf(item), 5);
  S.updateItem(doc, item.id, { rating: 0 }, 3);
  assert.equal(S.ratingOf(item), 0);
  assert.ok(!('rating' in item));
  const { item: only } = S.addItem(doc, { url: 'https://example.com/c', note: '★★☆☆☆ (2/5)' }, 4, rnd);
  assert.equal(S.noteOf(only), '');
  assert.equal(S.ratingOf({ note: 'I give it ★★★ (3/5)' }), 0);
  const back = S.parseDoc(JSON.parse(JSON.stringify({ ...doc, items: [...doc.items, { ...item, id: 'x', url: 'https://example.com/d', rating: 7 }] })));
  assert.deepEqual(back.items.map((i) => i.rating ?? 0), [0, 0, 0]);
  S.updateItem(back, back.items[0].id, { rating: 3 }, 5);
  assert.equal(S.parseDoc(JSON.parse(JSON.stringify(back))).items[0].rating, 3);
});

test('a read date set by hand: kept for read links, ignored for unread ones, null for none', () => {
  const doc = S.emptyDoc();
  const { item } = S.addItem(doc, { url: 'https://example.com/r' }, 1, rnd);
  S.updateItem(doc, item.id, { readAt: 500 }, 2);
  assert.equal(item.readAt, null);
  S.updateItem(doc, item.id, { status: 'read', readAt: 50 }, 3);
  assert.equal(item.readAt, 50);
  S.updateItem(doc, item.id, { status: 'read' }, 4);
  assert.equal(item.readAt, 50);
  S.updateItem(doc, item.id, { status: 'read', readAt: null }, 5);
  assert.equal(item.readAt, null);
  S.updateItem(doc, item.id, { status: 'unread' }, 6);
  S.updateItem(doc, item.id, { status: 'read' }, 7);
  assert.equal(item.readAt, 7);
});

test('the public shelf shows ratings apart from notes, both only with notes on', () => {
  const doc = S.emptyDoc();
  const a = S.addItem(doc, { url: 'https://example.com/a', title: 'A', note: '★★★☆☆ (3/5)\n\nMeh.', kind: 'book' }, 1, rnd).item;
  const b = S.addItem(doc, { url: 'https://example.com/b', title: 'B', kind: 'book' }, 2, rnd).item;
  S.updateItem(doc, a.id, { status: 'read' }, 3);
  S.updateItem(doc, b.id, { status: 'read', rating: 5 }, 4);
  const shelf = S.addShelf(doc, { notes: true }, 5, rnd);
  assert.deepEqual(S.publicShelf(doc.items, shelf).items.map((i) => [i.title, i.rating, i.note]), [['B', 5, undefined], ['A', 3, 'Meh.']]);
  S.updateShelf(doc, shelf.id, { notes: false }, 6);
  assert.deepEqual(S.publicShelf(doc.items, shelf).items.map((i) => [i.rating, i.note]), [[undefined, undefined], [undefined, undefined]]);
});

test('links tagged prywatne stay off every shelf and its public file', () => {
  const doc = library();
  const shelf = S.addShelf(doc, { status: 'all', public: true }, min(10), rnd);
  const patria = doc.items.find((i) => i.title === 'Patria');
  S.updateItem(doc, patria.id, { tags: [...patria.tags, '#Prywatne'] }, min(11));
  assert.deepEqual(S.shelfItems(doc.items, shelf).map((i) => i.title), ['Artemis', 'Middlemarch']);
  assert.ok(!Object.values(S.shelfFiles(doc)).join('').includes('Patria'));
  assert.deepEqual(S.shelfItems(doc.items, S.addShelf(doc, { status: 'all', tags: 'prywatne' }, min(12), rnd)), []);
});

test('the public shelf shows no tags or ids, notes only when asked, and is the same on every device', () => {
  const doc = library();
  const shelf = S.addShelf(doc, { name: 'Książki', description: 'Co czytam' }, min(10), rnd);
  const pub = S.publicShelf(doc.items, shelf);
  assert.equal(pub.doczytaniaShelf, 1);
  assert.deepEqual([pub.name, pub.description, pub.kind, pub.status], ['Książki', 'Co czytam', 'book', 'read']);
  assert.deepEqual(Object.keys(pub.items[1]).sort(), ['addedAt', 'kind', 'readAt', 'status', 'title', 'url']);
  S.updateShelf(doc, shelf.id, { notes: true }, min(11));
  assert.equal(S.publicShelf(doc.items, shelf).items[1].note, '★★★★★');
  // Copies of the document give the same files; only public shelves are files.
  S.updateShelf(doc, shelf.id, { public: true }, min(12));
  S.addShelf(doc, { name: 'Prywatna' }, min(13), rnd);
  const files = S.shelfFiles(doc);
  assert.deepEqual(Object.keys(files), ['ksiazki.json']);
  assert.deepEqual(S.shelfFiles(S.parseDoc(JSON.parse(JSON.stringify(doc)))), files);
});

test('shelves merge by id, the newer edit wins, deleted ones stay deleted, old data without shelves load', () => {
  const phone = library();
  const shelf = S.addShelf(phone, { name: 'Książki' }, min(10), rnd);
  const laptop = S.mergeDocs(S.emptyDoc(), phone);
  S.updateShelf(laptop, shelf.id, { public: true }, min(12));
  S.updateShelf(phone, shelf.id, { name: 'Moje książki' }, min(11));
  let merged = S.mergeDocs(phone, laptop);
  assert.deepEqual([merged.shelves.length, merged.shelves[0].name, merged.shelves[0].public], [1, 'Książki', true]);
  S.deleteShelf(phone, shelf.id, min(13));
  merged = S.mergeDocs(laptop, phone);
  assert.equal(merged.shelves.length, 0);
  assert.deepEqual(S.parseDoc({ items: [] }).shelves, []);
  const parsed = S.parseDoc({ items: [], shelves: [{ id: 'x', name: '  ', slug: 'Zła Nazwa', kind: 'zzz', status: '?', updatedAt: 5 }] }).shelves[0];
  assert.deepEqual([parsed.name, parsed.slug, parsed.kind, parsed.status, parsed.public], ['Półka', 'zla-nazwa', '', 'all', false]);
});

test('book covers: kept from the page data (https only) and shown on the public shelf', () => {
  const doc = S.parseDoc({
    items: [
      { id: 'a', url: 'https://www.goodreads.com/book/show/1', title: 'A', status: 'read', addedAt: 1, updatedAt: 1, readAt: 2,
        meta: { fetchedAt: 5, kind: 'book', isbn: '9780262034333', cover: 'https://covers.openlibrary.org/b/id/13118432-M.jpg' } },
      { id: 'b', url: 'https://www.goodreads.com/book/show/2', title: 'B', status: 'read', addedAt: 1, updatedAt: 1, readAt: 3,
        meta: { fetchedAt: 5, cover: 'javascript:alert(1)' } },
    ],
  });
  assert.equal(doc.items[0].meta.isbn, '9780262034333');
  assert.equal(doc.items[1].meta.cover, undefined);
  const shelf = S.addShelf(doc, {}, 10, rnd);
  const [b, a] = S.publicShelf(doc.items, shelf).items;
  assert.equal(a.cover, 'https://covers.openlibrary.org/b/id/13118432-M.jpg');
  assert.equal(b.cover, undefined);
});

test('authors for display: no page labels, long lists cut', () => {
  const a = (author) => S.authorOf({ meta: { author } });
  assert.equal(a('George Eliot'), 'George Eliot');
  assert.equal(a('Author'), '');
  assert.equal(a('About the author'), '');
  assert.equal(a(undefined), '');
  assert.equal(
    a('Aw; Khai Loong; Kotar; Klemen; Lee; Wanhee; Kim; Seungwoo; Jedoui; Khaled; Venkatesh; Rahul'),
    'Aw, Khai Loong, Kotar, Klemen, Lee, Wanhee, Kim, Seungwoo i in.',
  );
  assert.equal(
    a('Guadalupe Rodríguez Ferrante, Leandro P. Casiraghi, Ignacio Spiousas i in.'),
    'Guadalupe Rodríguez Ferrante, Leandro P. Casiraghi i in.',
  );
  assert.equal(a('Zezi Zeng Yuke Zhao Muzhao Tian Yifan Yang Qi Dai Bei Liu Kai Qiu Bohan'), 'Zezi Zeng Yuke Zhao Muzhao Tian Yifan Yang Qi Dai Bei Liu i in.');
});

test('several kinds can be chosen at once', () => {
  const doc = S.emptyDoc();
  for (const url of ['https://arxiv.org/abs/1', 'https://x.substack.com/p/a', 'https://example.com/news', 'https://www.goodreads.com/book/show/1']) {
    S.addItem(doc, { url }, min(1), rnd);
  }
  const kinds = (k) => S.filterItems(doc.items, { kinds: k }).map(S.kindOf).sort();
  assert.deepEqual(kinds(['paper', 'blog']), ['blog', 'paper']);
  assert.deepEqual(kinds([]).length, 4);
  assert.deepEqual(S.filterItems(doc.items, { kind: 'book' }).map(S.kindOf), ['book']);
});

// ---------- books from Open Library ----------

const OL_ANSWER = {
  numFound: 4,
  docs: [
    {
      key: '/works/OL676009W',
      title: 'Мастер и Маргарита',
      author_name: ['Михаил Булгаков'],
      first_publish_year: 1966,
      cover_i: 12947486,
      editions: { docs: [{ key: '/books/OL39222496M', title: 'Mistrz i  Małgorzata', cover_i: 12857086, isbn: ['8375108553', '9788375108552'] }] },
    },
    { key: '/works/OL109524W', title: 'Solaris', author_name: ['Stanisław Lem'], first_publish_year: 1961, cover_i: 12313764 },
    { key: '/works/OL109524W', title: 'Solaris again' },
    { key: '/books/OL1M', title: 'An edition, not a work' },
    { key: '/works/OL2W', title: 42 },
    { key: '/works/OL3W', title: '<b>Bez okładki</b>', cover_i: '7', first_publish_year: -5, editions: { docs: [{ isbn: ['bad', '030640615X'] }] } },
    null,
  ],
};

test('a search for a book needs two letters and is not a tag filter', () => {
  assert.equal(S.bookSearchUrl('a'), null);
  assert.equal(S.bookSearchUrl('  '), null);
  assert.equal(S.bookSearchUrl('#książki'), null);
  assert.equal(S.bookSearchUrl('lem #sf'), null);
  const u = new URL(S.bookSearchUrl('  Mistrz   i Małgorzata '));
  assert.equal(u.origin + u.pathname, 'https://openlibrary.org/search.json');
  assert.equal(u.searchParams.get('q'), 'Mistrz i Małgorzata');
  assert.equal(u.searchParams.get('limit'), String(S.BOOK_RESULTS));
  assert.match(u.searchParams.get('fields'), /editions\.isbn/);
  assert.equal(u.searchParams.has('lang'), false);
  assert.equal(new URL(S.bookSearchUrl('solaris', { lang: 'nl' })).searchParams.get('lang'), 'nl');
  assert.equal(new URL(S.bookSearchUrl('solaris', { lang: 'xx&q=1' })).searchParams.has('lang'), false);
  assert.equal(new URL(S.bookSearchUrl('solaris', { limit: 3 })).searchParams.get('limit'), '3');
});

test('the languages one reads: known codes, each once', () => {
  assert.deepEqual(S.parseLanguages(['pl', 'en-GB', 'EN', 'nl_NL', 'xx', 7, null, 'nb', 'nn-NO']), ['pl', 'en', 'nl', 'no']);
  assert.deepEqual(S.parseLanguages('pl'), []);
  assert.deepEqual(S.parseLanguages(S.BOOK_LANGUAGES).length, 20);
  assert.deepEqual(S.defaultLanguages(['nl-NL', 'en-US', 'pl']), ['pl', 'nl', 'en']);
  assert.deepEqual(S.defaultLanguages(undefined), ['pl']);
});

test('books from an Open Library answer: the matching edition, each work once, junk dropped', () => {
  const books = S.parseBooks(OL_ANSWER);
  assert.deepEqual(books, [
    {
      url: 'https://openlibrary.org/works/OL676009W',
      title: 'Mistrz i Małgorzata',
      workTitle: 'Мастер и Маргарита',
      author: 'Михаил Булгаков',
      year: 1966,
      cover: 'https://covers.openlibrary.org/b/id/12857086-M.jpg',
      isbn: '9788375108552',
    },
    {
      url: 'https://openlibrary.org/works/OL109524W',
      title: 'Solaris',
      author: 'Stanisław Lem',
      year: 1961,
      cover: 'https://covers.openlibrary.org/b/id/12313764-M.jpg',
    },
    { url: 'https://openlibrary.org/works/OL3W', title: '<b>Bez okładki</b>', author: '', isbn: '030640615X' },
  ]);
  assert.deepEqual(S.parseBooks(null), []);
  assert.deepEqual(S.parseBooks({ docs: 'nope' }), []);
});

test('books in a language: a work without an edition in it keeps the edition matching the words', () => {
  const work = (n, edition) => ({ key: `/works/OL${n}W`, title: `Work ${n}`, editions: { docs: [edition] } });
  const inDutch = S.parseBooks(
    {
      docs: [
        work(1, { title: 'De onoverwinnelijke', language: ['dut'] }),
        work(2, { title: 'Der Unbesiegbare', language: ['ger'] }),
        work(3, { title: 'Bez języka' }),
        work(4, { title: 'Alleen hier', language: ['ger'] }),
      ],
    },
    'nl',
  );
  assert.deepEqual(inDutch.map((b) => [b.title, !!b.otherLanguage]), [
    ['De onoverwinnelijke', false],
    ['Der Unbesiegbare', true],
    ['Bez języka', true],
    ['Alleen hier', true],
  ]);
  const typed = S.parseBooks({
    docs: [work(1, { title: 'The Invincible', language: ['eng'] }), work(2, { title: 'Niezwyciężony', language: ['pol'] }), work(3, { title: 'Typed' })],
  });
  assert.equal(typed.some((b) => 'otherLanguage' in b), false);
  const books = S.booksInLanguage(inDutch, typed);
  assert.deepEqual(books.map((b) => b.title), ['De onoverwinnelijke', 'Niezwyciężony', 'Typed', 'Alleen hier']);
  assert.equal(books.some((b) => 'otherLanguage' in b), false);
});

test('a found book is added with its page data, once', () => {
  const doc = S.emptyDoc();
  const [master] = S.parseBooks(OL_ANSWER);
  const res = S.addBook(doc, master, T0, rnd);
  assert.equal(res.existed, false);
  const item = res.item;
  assert.equal(item.url, 'https://openlibrary.org/works/OL676009W');
  assert.equal(item.title, 'Mistrz i Małgorzata');
  assert.equal(S.kindOf(item), 'book');
  assert.equal(S.authorOf(item), 'Михаил Булгаков');
  assert.deepEqual(item.meta, {
    fetchedAt: T0,
    title: 'Mistrz i Małgorzata',
    site: 'Open Library',
    kind: 'book',
    author: 'Михаил Булгаков',
    date: '1966',
    cover: 'https://covers.openlibrary.org/b/id/12857086-M.jpg',
    isbn: '9788375108552',
    mobile: true,
  });
  // Nothing left for the Action to fetch.
  assert.equal(S.waitingForMeta(doc), false);
  // The page data survive saving and a sync with a copy without them.
  const copy = S.parseDoc(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(copy.items[0].meta, item.meta);
  const merged = S.mergeDocs(doc, { ...copy, items: [{ ...copy.items[0], meta: undefined }] });
  assert.deepEqual(merged.items[0].meta, item.meta);

  S.toggleRead(doc, item.id, min(1));
  const again = S.addBook(doc, master, min(2), rnd);
  assert.equal(again.existed, true);
  assert.equal(doc.items.length, 1);
  assert.equal(doc.items[0].status, 'unread');
  assert.equal(S.addBook(doc, { title: 'Bez adresu' }, min(3), rnd), null);
});

test('a found book already on the list: by its page, or by title and author', () => {
  const doc = S.emptyDoc();
  const [master, solaris] = S.parseBooks(OL_ANSWER);
  assert.equal(S.bookOnList(doc.items, solaris), null);
  const fromGoodreads = S.addItem(doc, { url: 'https://www.goodreads.com/book/show/95558.Solaris', title: 'Solaris: (Polish edition)' }, T0, rnd).item;
  fromGoodreads.meta = { fetchedAt: T0, author: 'Stanislaw Lem' };
  assert.equal(S.bookOnList(doc.items, solaris), fromGoodreads);
  // The same title by another author is another book.
  assert.equal(S.bookOnList(doc.items, { ...solaris, author: 'Andrzej Sapkowski' }), null);
  // Only books count.
  S.addItem(doc, { url: 'https://example.com/mistrz', title: 'Mistrz i Małgorzata' }, T0, rnd);
  assert.equal(S.bookOnList(doc.items, master), null);
  // The work title counts as well.
  const russian = S.addItem(doc, { url: 'https://lubimyczytac.pl/ksiazka/1/mm', title: 'Мастер и Маргарита' }, T0, rnd).item;
  assert.equal(S.bookOnList(doc.items, master), russian);
  const added = S.addBook(doc, master, min(1), rnd).item;
  assert.equal(S.bookOnList(doc.items, master), added);
});
