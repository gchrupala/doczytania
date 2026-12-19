// Sync with a JSON file in a private GitHub repository, through the GitHub
// REST API and a fine-grained personal access token. Each push is a commit,
// so the repository keeps the history of the data.
//
// One repository can hold the data of several people and apps: each person
// has a folder, and each app a file in it, such as grzegorz/doczytania.json and
// zosia/maxapki.json (MaxApki, https://github.com/gchrupala/Anki).
// parsePerson turns a name into the name of the folder, the same way in all
// the apps.

import { mergeDocs, parseDoc, slugify, stableJson } from './store.js';

const API = 'https://api.github.com';
export const SYNC_FILE = 'doczytania.json';

// kind: 'auth' (bad or expired token), 'forbidden' (no write access),
// 'notFound' (no such repository or no access to it), 'public' (the
// repository is public), 'conflict' (the file changed meanwhile),
// 'network' (offline or unreachable), 'bad' (anything else).
export class SyncError extends Error {
  constructor(kind, status = 0) {
    super(kind);
    this.kind = kind;
    this.status = status;
  }
}

const KIND_BY_STATUS = { 401: 'auth', 403: 'forbidden', 404: 'notFound', 409: 'conflict', 422: 'conflict' };

// "https://github.com/owner/name(.git)" or "owner/name" -> "owner/name", or
// null when it is neither.
export function parseRepo(input) {
  const s = String(input ?? '')
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\/+$/, '')
    .replace(/\.git$/i, '');
  return /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(s) ? s : null;
}

// A person's name -> the name of their folder: lower case, letters and
// digits of any script, anything else as a single hyphen; null when nothing
// is left. The same in every app that shares the repository.
export function parsePerson(input) {
  const s = String(input ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+/, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return s || null;
}

// The data file of a person (a name from parsePerson).
export const syncPath = (person) => `${person}/${SYNC_FILE}`;

// A PDF sent from the app (ext 'pdf') or its text from the Action ('md').
export const filePath = (person, id, ext) => `${person}/doczytania/${id}.${ext}`;

// The record of one request to a language model (S.llmLogEntry), named by
// the time it was made; outside doczytania/, which the Action reads.
export const llmLogPath = (person, at) => `${person}/doczytania-llm/${new Date(at).toISOString().replace(/[:.]/g, '-')}.json`;

// A path in the repository, for an address: each part encoded.
const encodePath = (path) => path.split('/').map(encodeURIComponent).join('/');

// Where a file in the repository can be opened on github.com.
export const fileWebUrl = (repo, path) => `https://github.com/${repo}/blob/HEAD/${encodePath(path)}`;

// UTF-8 text <-> base64, which the contents API uses.
export function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function bytesToBase64(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < view.length; i += 0x8000) binary += String.fromCharCode(...view.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function fromBase64(b64) {
  const binary = atob(String(b64).replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

export function gitHubRemote({ repo, token, path, fetch: fetchFn = (...a) => globalThis.fetch(...a) }) {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const contentsUrl = (p) => `${API}/repos/${repo}/contents/${encodePath(p)}`;
  const fileUrl = contentsUrl(path);

  // no-store: a cached GET would return an old sha right after a push.
  async function call(url, options = {}) {
    try {
      return await fetchFn(url, { cache: 'no-store', ...options, headers: { ...headers, ...options.headers } });
    } catch {
      throw new SyncError('network');
    }
  }
  const fail = (res) => {
    throw new SyncError(KIND_BY_STATUS[res.status] ?? 'bad', res.status);
  };

  return {
    // The repository must exist, be reachable with the token and be private.
    async checkRepo() {
      const res = await call(`${API}/repos/${repo}`);
      if (!res.ok) fail(res);
      const info = await res.json();
      if (!info.private) throw new SyncError('public');
    },

    // { doc, sha } of the data file, or null when there is none yet.
    async pull() {
      const res = await call(fileUrl);
      if (res.status === 404) return null;
      if (!res.ok) fail(res);
      const meta = await res.json();
      let text = meta.content ? fromBase64(meta.content) : null;
      if (text === null) {
        // Files over 1 MB come without content; fetch them raw.
        const raw = await call(fileUrl, { headers: { Accept: 'application/vnd.github.raw+json' } });
        if (!raw.ok) fail(raw);
        text = await raw.text();
      }
      let doc;
      try {
        doc = JSON.parse(text);
      } catch {
        throw new SyncError('bad');
      }
      return { doc, sha: meta.sha };
    },

    // Writes the file; sha is the version it replaces (none for a new file).
    async push(doc, sha, message) {
      const body = { message, content: toBase64(`${JSON.stringify(doc, null, 1)}\n`) };
      if (sha) body.sha = sha;
      const res = await call(fileUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) fail(res);
      return (await res.json()).content?.sha ?? null;
    },

    // Another file of the repository as text (the text of a PDF).
    async readText(p) {
      const res = await call(contentsUrl(p), { headers: { Accept: 'application/vnd.github.raw+json' } });
      if (!res.ok) fail(res);
      return res.text();
    },

    // Another file of the repository as bytes (an image of a text).
    async readBytes(p) {
      const res = await call(contentsUrl(p), { headers: { Accept: 'application/vnd.github.raw+json' } });
      if (!res.ok) fail(res);
      return res.arrayBuffer();
    },

    // Sends a new file (a PDF). A file that is already there counts as sent:
    // an earlier attempt may have got through without an answer.
    async putFile(p, bytes, message) {
      const res = await call(contentsUrl(p), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, content: bytesToBase64(bytes) }),
      });
      if (res.ok) return;
      if (res.status === 422 && (await call(contentsUrl(p))).ok) return;
      fail(res);
    },
  };
}

// One sync: pull the file, merge it with the local data, apply the result
// locally and push it when the file differs. If the file changed between
// pull and push, start again (up to three times).
export async function syncOnce({ remote, getLocal, apply, now = Date.now() }) {
  for (let attempt = 1; ; attempt++) {
    const pulled = await remote.pull();
    const remoteDoc = pulled ? parseDoc(pulled.doc) : null;
    if (pulled && !remoteDoc) throw new SyncError('bad');
    const merged = mergeDocs(getLocal(), remoteDoc);
    apply(merged);
    if (remoteDoc && stableJson(merged) === stableJson(remoteDoc)) return { pushed: false };
    try {
      await remote.push(merged, pulled?.sha, `Doczytania: ${new Date(now).toISOString()}`);
      return { pushed: true };
    } catch (e) {
      if (e.kind !== 'conflict' || attempt >= 3) throw e;
    }
  }
}

// ---------- public shelves ----------
//
// Public shelves are JSON files in a public repository, on a branch of their
// own (by default the "shelves" branch of the app's repository), so they
// neither touch the code nor wait for GitHub Pages:
//   <folder>/<slug>.json, where folder is the person's name in ASCII.
// polka.html reads them from raw.githubusercontent.com, which anyone can
// read without signing in (GitHub keeps them up to 5 minutes in its cache).
// Each device publishes after a sync; the files depend only on the synced
// document, so devices write the same files and skip unchanged ones.

export const SHELF_BRANCH = 'shelves';
export const DEFAULT_SHELF_REPO = 'gchrupala/doczytania';

export const shelfFolder = (person) => slugify(person) || 'ja';

// The repository of a GitHub Pages site: https://owner.github.io/name/… ->
// "owner/name"; null elsewhere.
export function pagesRepo(href) {
  try {
    const u = new URL(href);
    const owner = /^([a-z0-9-]+)\.github\.io$/i.exec(u.hostname)?.[1];
    const name = u.pathname.split('/')[1];
    return owner && name && !name.includes('.') ? `${owner}/${name}` : null;
  } catch {
    return null;
  }
}

// "folder/slug" as in the address of a shelf page, or null.
export const parseShelfPath = (input) => (/^[a-z0-9-]+\/[a-z0-9-]+$/.test(String(input ?? '')) ? String(input) : null);

export const shelfRawUrl = (repo, path, branch = SHELF_BRANCH) =>
  `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(branch)}/${encodePath(path)}.json`;

// The repository a shelf page reads from when its address names none: the
// one of the GitHub Pages site, else (a custom domain) the default.
export const pageShelfRepo = (href) => pagesRepo(href) ?? DEFAULT_SHELF_REPO;

// The public page of a shelf, next to the app (appBase ends with '/'): the
// static page the site builds for the shelves of its own repository
// (tools/build-site.mjs), else polka.html with the repository in the address.
export function shelfPageUrl(appBase, repo, folder, slug) {
  if (repo === pageShelfRepo(appBase)) return `${appBase}polka/${folder}/${slug}/`;
  const params = new URLSearchParams({ p: `${folder}/${slug}`, r: repo });
  return `${appBase}polka.html?${params.toString().replace(/%2F/g, '/')}`;
}

// The id git gives a file with this text: GitHub lists files with it, so an
// unchanged file is known without downloading it.
export async function gitBlobSha(text) {
  const body = new TextEncoder().encode(text);
  const head = new TextEncoder().encode(`blob ${body.length}\0`);
  const all = new Uint8Array(head.length + body.length);
  all.set(head);
  all.set(body, head.length);
  const subtle = globalThis.crypto?.subtle ?? (await import('node:crypto')).webcrypto.subtle;
  const hash = new Uint8Array(await subtle.digest('SHA-1', all));
  return [...hash].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const SHELVES_EVENT = 'doczytania-shelves';

const SHELF_README = `# Doczytania: publiczne półki

Pliki półek opublikowanych w Doczytaniach (folder osoby, plik półki). Aplikacja zapisuje je sama
po synchronizacji; strona półki to polka.html w aplikacji.
`;

// Makes the files in folder exactly `files` ({ name: text }): writes new and
// changed ones, deletes other .json files. The branch is replaced by a single
// new commit each time, so it keeps no history: a link taken off a shelf is
// gone from the repository too (GitHub can still serve an old commit by its
// id until it cleans up). Everything else on the branch, such as other
// people's folders, stays as it is, and other branches are not touched.
// Creates the branch when it is missing, and asks the repository to build
// its site again (static shelf pages). Two people publishing to one
// repository at the same moment can undo each other's change until their
// shelf changes again. Returns { written, deleted }; throws SyncError.
export async function publishShelves({ repo, token, folder, files, branch = SHELF_BRANCH, fetch: fetchFn = (...a) => globalThis.fetch(...a) }) {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const url = (p) => `${API}/repos/${repo}/${p}`;
  async function call(p, method = 'GET', body) {
    let res;
    try {
      res = await fetchFn(url(p), {
        method,
        cache: 'no-store',
        headers: body ? { ...headers, 'Content-Type': 'application/json' } : headers,
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new SyncError('network');
    }
    if (!res.ok && !(method === 'GET' && res.status === 404)) throw new SyncError(KIND_BY_STATUS[res.status] ?? 'bad', res.status);
    return res;
  }
  const data = async (res) => {
    try {
      return await res.json();
    } catch {
      throw new SyncError('bad', res.status);
    }
  };
  const ref = `heads/${encodeURIComponent(branch)}`;
  const head = await call(`git/ref/${ref}`);
  let base = null;
  const existing = new Map();
  if (head.ok) {
    const sha = (await data(head))?.object?.sha;
    const commit = sha ? await call(`git/commits/${sha}`) : null;
    const info = commit?.ok ? await data(commit) : null;
    if (!info?.tree?.sha) throw new SyncError('bad', commit?.status);
    base = { tree: info.tree.sha, alone: !info.parents?.length };
    const listing = await call(`contents/${encodePath(folder)}?ref=${sha}`);
    if (listing.ok) {
      const entries = await data(listing);
      for (const f of Array.isArray(entries) ? entries : []) if (f.type === 'file') existing.set(f.name, f.sha);
    }
  } else if (!Object.keys(files).length) {
    return { written: 0, deleted: 0 };
  }
  const tree = [];
  let written = 0;
  let deleted = 0;
  for (const [name, text] of Object.entries(files)) {
    if (existing.get(name) === (await gitBlobSha(text))) continue;
    tree.push({ path: `${folder}/${name}`, mode: '100644', type: 'blob', content: text });
    written += 1;
  }
  for (const name of existing.keys()) {
    if (!name.endsWith('.json') || name in files) continue;
    tree.push({ path: `${folder}/${name}`, mode: '100644', type: 'blob', sha: null });
    deleted += 1;
  }
  // Nothing changed and no history to drop.
  if (base?.alone && !tree.length) return { written, deleted };
  if (!base) tree.push({ path: 'README.md', mode: '100644', type: 'blob', content: SHELF_README });
  const treeSha = tree.length ? (await data(await call('git/trees', 'POST', base ? { base_tree: base.tree, tree } : { tree }))).sha : base.tree;
  const commit = await data(await call('git/commits', 'POST', { message: 'Doczytania: publiczne półki', tree: treeSha, parents: [] }));
  if (base) await call(`git/refs/${ref}`, 'PATCH', { sha: commit.sha, force: true });
  else await call('git/refs', 'POST', { ref: `refs/heads/${branch}`, sha: commit.sha });
  // Tells the repository's site to build its static shelf pages again
  // (.github/workflows/pages.yml); a repository without one ignores it.
  try {
    await call('dispatches', 'POST', { event_type: SHELVES_EVENT });
  } catch {
    // The shelves are published; the static pages catch up with the next one.
  }
  return { written, deleted };
}
