import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

const skippedDirectories = new Set([
  '.git', 'node_modules', '.next', 'dist', 'build', 'coverage', '__pycache__',
  '.cache', 'cache', 'caches', 'crashpad', '.codex-tmp', '.codex-work', 'vendor',
  '.venv', 'venv', '.virtualenv', '.tox', '.nox', '.pytest_cache', '.mypy_cache',
  '.ruff_cache', '.pnpm-store', '.yarn', '.sessions', '.storages', '.worktrees',
]);
export const temporaryDirectories = new Set(['tmp', 'temp', '.tmp', '.temp']);
const sensitiveDirectories = new Set([
  '.ssh', '.aws', '.azure', '.kube', '.gnupg', '.gpg', '.docker', '.config',
  '.notes-cli', '.openclaw', '.codex',
  '.password-store', '.credentials', 'keychains', 'keychain',
]);
const browserDirectories = new Set([
  'chrome', 'chromium', 'google-chrome', 'microsoft-edge', 'edge',
  'firefox', '.mozilla', 'safari', 'com.apple.safari', 'com.apple.safari.safarisandboxbroker',
  'brave-browser', 'brave', 'vivaldi', 'opera', 'opera software',
]);
const sensitivePatterns = [
  /^\.env($|\.)/i,
  /\.(key|pem|pfx|p12|keychain|keychain-db)$/i,
  /token|secret|password|credential/i,
  /^id_(rsa|dsa|ecdsa|ed25519)(\.|$)/i,
  /^(authorized_keys|known_hosts|\.netrc|\.npmrc|\.pypirc|\.git-credentials|\.boto|\.s3cfg)$/i,
  /^(cookies(?:-journal)?|login data(?:-journal)?|web data(?:-journal)?|local state|logins\.json|key[34]\.db|cert9\.db|sessionstore.*)$/i,
];

function segments(file) {
  const absolute = path.resolve(file);
  return absolute.slice(path.parse(absolute).root.length).split(path.sep).filter(Boolean);
}

export function directoryBlockReason(directory) {
  // Ancestors above --source count too: narrowing to a file in .aws must not
  // bypass the directory policy. System temporary ancestors remain usable.
  for (const segment of segments(directory)) {
    const name = segment.toLowerCase();
    if (sensitiveDirectories.has(name) || sensitivePatterns.some((pattern) => pattern.test(segment))) {
      return 'sensitive_directory';
    }
    if (browserDirectories.has(name)) return 'browser_profile';
    if (/恢复暂存/.test(segment)) return 'recovery_staging';
    if (/^(?:99-archive.*|99-归档.*|.*归档库|archive|archives|archived|backup|backups|历史归档|旧项目快照)$/i.test(segment)) {
      return 'history_archive';
    }
    if (skippedDirectories.has(name)) return 'excluded_directory';
  }
  return null;
}

export function fileBlockReason(file) {
  return directoryBlockReason(path.dirname(file))
    || (sensitivePatterns.some((pattern) => pattern.test(path.basename(file))) ? 'sensitive_file' : null);
}

// Metadata only: hashing an online-only file can otherwise trigger a download.
// Zero allocated blocks is conservative: a sparse file also needs explicit review.
export function cloudPlaceholderReason(file, metadata = fs.lstatSync(file)) {
  if (/\.icloud$/i.test(path.basename(file))) return 'cloud_placeholder';
  let flags = metadata.st_flags;
  if (flags === undefined && process.platform === 'darwin') {
    try {
      const output = execFileSync('/usr/bin/stat', ['-f', '%f', path.resolve(file)], {
        encoding: 'utf8', timeout: 2000, maxBuffer: 1024, stdio: ['ignore', 'pipe', 'pipe'],
      }).trim();
      if (!/^\d+$/.test(output)) return 'placeholder_metadata_unavailable';
      flags = Number(output);
    } catch { return 'placeholder_metadata_unavailable'; }
  }
  if (flags !== undefined && (Number(flags) & 0x40000000)) return 'cloud_placeholder';
  if (metadata.isFile() && metadata.size > 0 && metadata.blocks === 0) return 'cloud_placeholder_or_sparse';
  const cloudPath = segments(file).some(segment => /^(dropbox|cloudstorage)$/i.test(segment));
  if (cloudPath && metadata.isFile() && Number.isFinite(metadata.blocks) && metadata.blocks * 512 < metadata.size) return 'cloud_placeholder_or_sparse';
  return null;
}

export function symbolicLinkInPath(file) {
  let cursor = path.parse(path.resolve(file)).root;
  for (const segment of segments(file)) {
    cursor = path.join(cursor, segment);
    if (fs.lstatSync(cursor).isSymbolicLink()) return cursor;
  }
  return null;
}

