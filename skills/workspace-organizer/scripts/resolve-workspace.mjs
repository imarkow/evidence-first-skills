#!/usr/bin/env node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

function parseArgs(argv) {
  const values = new Map();
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!key.startsWith('--')) fail(`Unexpected argument: ${key}`, 2);
    const value = argv[index + 1];
    if (value === undefined || value.startsWith('--')) fail(`Missing value for ${key}`, 2);
    if (!['--hint', '--name'].includes(key) || values.has(key)) fail(`Unknown or repeated argument: ${key}`, 2);
    values.set(key, value);
    index += 1;
  }
  return values;
}

const args = parseArgs(process.argv.slice(2));
const hintPath = args.get('--hint') || process.cwd();
const targetName = args.get('--name') || process.env.WORKSPACE_NAME || 'AI-Workspace';
if (!targetName || targetName.includes('/') || targetName.includes('\\')) fail('Invalid --name', 2);
const candidates = new Map();

function candidateKey(value) {
  const resolved = path.resolve(value);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function addCandidate(value, source, score) {
  if (!value) return;
  const fullPath = path.resolve(value);
  if (fullPath === path.parse(fullPath).root) return;
  try {
    if (!fs.statSync(fullPath).isDirectory()) return;
  } catch {
    return;
  }
  if (path.basename(fullPath).toLowerCase() !== targetName.toLowerCase()) return;
  if (path.basename(path.dirname(fullPath)).toLowerCase() !== 'dropbox') return;
  const key = candidateKey(fullPath);
  const existing = candidates.get(key);
  if (!existing || score > existing.score) candidates.set(key, { path: fullPath, source, score });
}

function addAncestors(value, source, score) {
  if (!value) return;
  let cursor = path.resolve(value);
  try {
    if (fs.statSync(cursor).isFile()) cursor = path.dirname(cursor);
  } catch {
    return;
  }
  while (true) {
    addCandidate(cursor, source, score);
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
}

function readDropboxInfo(infoPath, sourcePrefix) {
  try {
    const info = JSON.parse(fs.readFileSync(infoPath, 'utf8'));
    for (const [account, config] of Object.entries(info)) {
      if (config && typeof config.path === 'string') {
        addCandidate(path.join(config.path, targetName), `${sourcePrefix}:${account}`, 80);
      }
    }
  } catch {
    // Missing or unreadable Dropbox metadata is a normal condition.
  }
}

addAncestors(hintPath, 'hint-or-source-ancestor', 100);
addAncestors(process.cwd(), 'current-directory-ancestor', 95);

for (const name of ['DROPBOX_HOME', 'DROPBOX_PATH']) {
  if (process.env[name]) addCandidate(path.join(process.env[name], targetName), `environment:${name}`, 70);
}

const home = os.homedir();
addCandidate(path.join(home, 'Library', 'CloudStorage', 'Dropbox', targetName), 'macos-file-provider', 85);
addCandidate(path.join(home, 'Dropbox', targetName), 'home-dropbox', 60);

const infoFiles = new Map();
if (process.env.APPDATA) infoFiles.set(path.join(process.env.APPDATA, 'Dropbox', 'info.json'), 'dropbox-info');
if (process.env.LOCALAPPDATA) infoFiles.set(path.join(process.env.LOCALAPPDATA, 'Dropbox', 'info.json'), 'dropbox-info');
infoFiles.set(path.join(home, '.dropbox', 'info.json'), 'dropbox-info');
infoFiles.set(path.join(home, 'Library', 'Application Support', 'Dropbox', 'info.json'), 'dropbox-info');
for (const [infoPath, source] of infoFiles) readDropboxInfo(infoPath, source);

const ordered = [...candidates.values()].sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
let status = 'not_found';
if (ordered.length === 1) status = 'found';
else if (ordered.length > 1) status = 'ambiguous';

console.log(JSON.stringify({
  status,
  workspaceName: targetName,
  preferred: status === 'found' ? ordered[0].path : null,
  candidates: ordered,
}, null, 2));
