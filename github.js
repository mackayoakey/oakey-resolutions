// github.js: reads and writes the one data file in the private data repository.

const API = 'https://api.github.com';

export class GitHubError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const url = (cfg) => `${API}/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`;
const fileUrl = (cfg) => `${url(cfg)}/contents/data/resolutions.json`;
const headers = (cfg) => ({
  Authorization: `Bearer ${cfg.token}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
});

function fail(res) {
  const text = {
    401: 'GitHub did not accept the token. It may have expired.',
    403: 'GitHub refused. Check that the token has Contents: Read and write.',
    404: 'GitHub could not find the data repository. Check its name, and that the token includes it.',
  };
  throw new GitHubError(res.status, text[res.status] ?? `GitHub returned error ${res.status}.`);
}

// Throws unless the token can see the repository, and the repository is private.
export async function checkRepo(cfg) {
  const res = await fetch(url(cfg), { headers: headers(cfg), cache: 'no-store' });
  if (!res.ok) fail(res);
  const repo = await res.json();
  if (!repo.private) throw new GitHubError(0, 'That repository is public. Your goals should go in a private one.');
}

export async function readData(cfg) {
  const res = await fetch(fileUrl(cfg), { headers: headers(cfg), cache: 'no-store' });
  if (res.status === 404) return { sha: null, data: null };
  if (!res.ok) fail(res);
  const file = await res.json();
  // Files over 1 MB come without content, so ask for the raw text.
  if (file.encoding !== 'base64') {
    const raw = await fetch(fileUrl(cfg), { headers: { ...headers(cfg), Accept: 'application/vnd.github.raw+json' }, cache: 'no-store' });
    if (!raw.ok) fail(raw);
    return { sha: file.sha, data: JSON.parse(await raw.text()) };
  }
  const bytes = Uint8Array.from(atob(file.content.replace(/\s/g, '')), (c) => c.charCodeAt(0));
  const text = new TextDecoder().decode(bytes);
  return { sha: file.sha, data: text.trim() ? JSON.parse(text) : null };
}

// Whether the token may see one of the other apps' repositories.
export const canRead = async (cfg, repo) => (await fetch(`${API}/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(repo)}`, { headers: headers(cfg), cache: 'no-store' })).ok;

// Reads a JSON file from one of the other apps' private repositories. Resolutions never writes to them.
export async function readOther(cfg, repo, path) {
  const res = await fetch(`${API}/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(repo)}/contents/${path}`, {
    headers: { ...headers(cfg), Accept: 'application/vnd.github.raw+json' }, cache: 'no-store',
  });
  if (!res.ok) fail(res);
  return JSON.parse(await res.text());
}

export async function writeData(cfg, sha, data) {
  let bin = '';
  for (const byte of new TextEncoder().encode(JSON.stringify(data, null, 1))) bin += String.fromCharCode(byte);
  const res = await fetch(fileUrl(cfg), {
    method: 'PUT',
    headers: { ...headers(cfg), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Update goals', content: btoa(bin), ...(sha ? { sha } : {}) }),
  });
  if (!res.ok) fail(res);
}
