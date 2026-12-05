#!/usr/bin/env node

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cloudPlaceholderReason, directoryBlockReason, fileBlockReason, symbolicLinkInPath, temporaryDirectories } from './path-policy.mjs';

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
    if (!['--source', '--metadata-only', '--date', '--timezone', '--max-files', '--max-entries', '--max-depth', '--timeout-ms'].includes(key) || values.has(key)) fail(`Unknown or repeated argument: ${key}`, 2);
    values.set(key, value);
    index += 1;
  }
  return values;
}

function samePath(left, right) {
  const a = path.resolve(left);
  const b = path.resolve(right);
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

function toPortableRelative(root, file) {
  return path.relative(root, file).split(path.sep).join('/');
}

function hasProtectedWrapperHeader(file) {
  // O_NOFOLLOW also rejects a leaf replaced by a symlink after the metadata check.
  const descriptor = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    if (!fs.fstatSync(descriptor).isFile()) throw new Error('Source is no longer a regular file.');
    const buffer = Buffer.alloc(512);
    const bytesRead = fs.readSync(descriptor, buffer, 0, buffer.length, 0);
    return buffer.subarray(0, bytesRead).toString('ascii').includes('ProtectedDLP');
  } finally {
    fs.closeSync(descriptor);
  }
}

const args = parseArgs(process.argv.slice(2));
const sourceArg = args.get('--source');
if (!sourceArg) fail('Usage: node inventory-source.mjs --source <file-or-directory>', 2);

function integerOption(name, fallback, minimum = 1) {
  const value = Number(args.get(name) ?? fallback);
  if (!Number.isSafeInteger(value) || value < minimum) fail(`Invalid ${name}`, 2);
  return value;
}
const limits = {
  maxFiles: integerOption('--max-files', 5000),
  maxEntries: integerOption('--max-entries', 20000),
  maxDepth: integerOption('--max-depth', 20, 0),
  timeoutMs: integerOption('--timeout-ms', 30000),
};
const metadataOnlyArg = args.get('--metadata-only') ?? 'true';
if (!['true', 'false'].includes(metadataOnlyArg)) fail('Invalid --metadata-only; use true or false', 2);
const metadataOnly = metadataOnlyArg === 'true';
const selectedDate = args.get('--date') || null;
if (selectedDate && (!/^\d{4}-\d{2}-\d{2}$/.test(selectedDate) || !Number.isFinite(Date.parse(selectedDate)) || new Date(selectedDate).toISOString().slice(0, 10) !== selectedDate)) fail('Invalid --date; use YYYY-MM-DD', 2);
const timezone = args.get('--timezone') || 'Asia/Shanghai';
let dateFormatter;
try { dateFormatter = new Intl.DateTimeFormat('en-US', {timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit'}); }
catch { fail('Invalid --timezone', 2); }
function dateAt(value) {
  const parts = Object.fromEntries(dateFormatter.formatToParts(value).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
const startedAt = Date.now();
const source = path.resolve(sourceArg);
const sourceParentReason = directoryBlockReason(path.dirname(source));
if (sourceParentReason) fail(`Refusing excluded source (${sourceParentReason}); no file contents were inspected.`);
if (!fs.existsSync(source)) fail(`Source not found: ${source}`);
const sourceStat = fs.lstatSync(source);
if (symbolicLinkInPath(source)) fail('Refusing a source with a symbolic link in its path. Provide its resolved target explicitly.');
const sourceReason = sourceStat.isDirectory() ? directoryBlockReason(source) : fileBlockReason(source);
if (sourceReason || (sourceStat.isDirectory() && temporaryDirectories.has(path.basename(source).toLowerCase()))) {
  fail(`Refusing excluded source (${sourceReason || 'temporary_directory'}); no file contents were inspected.`);
}

const filesystemRoot = path.parse(source).root;
if (samePath(source, filesystemRoot) || samePath(source, os.homedir())) {
  fail('Refusing to scan a drive root or user profile. Provide a narrower source path.');
}
if (path.basename(source).toLowerCase() === 'dropbox' && sourceStat.isDirectory()) {
  fail('Refusing to scan an entire Dropbox root. Provide a narrower source path.');
}
const files = [];
const scanWarnings = [];
const skippedPaths = [];
const limitReasons = new Set();
const directories = [];
let visitedEntries = 0;
let dateFilteredCount = 0;
function timedOut() {
  if (Date.now() - startedAt >= limits.timeoutMs) { limitReasons.add('timeout'); return true; }
  return false;
}

function recordSkip(file, reason) {
  skippedPaths.push({ path: toPortableRelative(source, file) || '.', reason, contentInspected: false });
}

function walk(directory, depth = 0) {
  if (timedOut()) return;
  if (depth > limits.maxDepth) { limitReasons.add('max_depth'); recordSkip(directory, 'max_depth'); return; }
  let handle;
  try {
    const blocked = directoryBlockReason(directory);
    if (blocked) { recordSkip(directory, blocked); return; }
    if (symbolicLinkInPath(directory)) { recordSkip(directory, 'symbolic_link'); return; }
    handle = fs.opendirSync(directory);
    directories.push(toPortableRelative(source, directory) || '.');
    let entry;
    while ((entry = handle.readSync()) !== null) {
      if (timedOut()) return;
      if (visitedEntries >= limits.maxEntries) { limitReasons.add('max_entries'); return; }
      visitedEntries += 1;
      const fullPath = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) { recordSkip(fullPath, 'symbolic_link'); continue; }
      if (entry.isDirectory()) {
        const reason = directoryBlockReason(fullPath)
          || (temporaryDirectories.has(entry.name.toLowerCase()) ? 'temporary_directory' : null);
        if (reason) recordSkip(fullPath, reason);
        else walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        if (files.length >= limits.maxFiles) { limitReasons.add('max_files'); return; }
        files.push(fullPath);
      } else recordSkip(fullPath, 'not_regular_file');
      if (limitReasons.has('timeout') || limitReasons.has('max_files') || limitReasons.has('max_entries')) return;
    }
  } catch (error) {
    scanWarnings.push({ path: toPortableRelative(source, directory) || '.', error: error.code || 'scan_error' });
  } finally { if (handle) handle.closeSync(); }
}

if (sourceStat.isFile()) files.push(source);
else if (sourceStat.isDirectory()) walk(source);
else fail('Source must be a regular file or directory.');

files.sort((a, b) => a.localeCompare(b));
let protectedWrapperCount = 0;
let sensitiveNameCount = 0;
const entries = files.flatMap((file) => {
  if (timedOut()) return [];
  let stat;
  try {
    if (symbolicLinkInPath(file)) { recordSkip(file, 'symbolic_link'); return []; }
    stat = fs.lstatSync(file);
    if (!stat.isFile()) { recordSkip(file, 'not_regular_file'); return []; }
  } catch (error) {
    scanWarnings.push({ path: toPortableRelative(source, file), error: error.code || error.message });
    return [];
  }
  if (selectedDate && dateAt(stat.mtime) !== selectedDate) { dateFilteredCount += 1; return []; }
  const relativePath = sourceStat.isFile() ? path.basename(file) : toPortableRelative(source, file);
  const blocked = fileBlockReason(file);
  const sensitiveName = blocked !== null;
  let protectedWrapper = null;
  let inspectionError = null;
  let placeholderReason = null;
  if (!sensitiveName && !metadataOnly) {
    try {
      // Metadata can conservatively identify an online-only file or a sparse
      // file. Do not open either merely to inspect a header: an open/read may
      // hydrate a cloud placeholder. A skipped header is never a readability
      // or confirmed-cloud-state verdict.
      placeholderReason = cloudPlaceholderReason(file, stat);
      if (!placeholderReason) protectedWrapper = hasProtectedWrapperHeader(file);
    } catch (error) {
      protectedWrapper = null;
      inspectionError = error.code || 'header_read_failed';
      scanWarnings.push({path: relativePath, error: inspectionError});
    }
  }
  if (protectedWrapper === true) protectedWrapperCount += 1;
  if (sensitiveName) sensitiveNameCount += 1;
  return {
    relativePath,
    extension: path.extname(file).toLowerCase(),
    bytes: stat.size,
    modified: stat.mtime.toISOString(),
    mtimeMs: stat.mtimeMs,
    protectedWrapper,
    sensitiveName,
    inspectionSkippedReason: blocked || (metadataOnly ? 'metadata_only' : placeholderReason ? 'possible_cloud_placeholder' : inspectionError ? 'header_read_failed' : null),
    headerInspection: sensitiveName || metadataOnly || placeholderReason ? 'not_checked' : inspectionError ? 'failed' : 'checked',
    cloudPlaceholderReason: placeholderReason,
    inspectionError,
    bodyReadability: 'not_checked',
    contentInspected: false,
  };
});

const extensionGroups = new Map();
for (const entry of entries) {
  const current = extensionGroups.get(entry.extension) || { extension: entry.extension, count: 0, bytes: 0 };
  current.count += 1;
  current.bytes += entry.bytes;
  extensionGroups.set(entry.extension, current);
}
const extensions = [...extensionGroups.values()].sort((a, b) => b.count - a.count || a.extension.localeCompare(b.extension));

const duplicateGroups = new Map();
for (const entry of entries) {
  const key = `${entry.bytes}|${path.basename(entry.relativePath).toLowerCase()}`;
  const group = duplicateGroups.get(key) || [];
  group.push(entry);
  duplicateGroups.set(key, group);
}
const possibleDuplicates = [...duplicateGroups.values()]
  .filter((group) => group.length > 1)
  .map((group) => ({
    count: group.length,
    bytesEach: group[0].bytes,
    relativePaths: group.map((entry) => entry.relativePath),
  }));

console.log(JSON.stringify({
  schemaVersion: 2,
  source,
  filters: { date: selectedDate, timezone, metadataOnly },
  limits,
  scanComplete: limitReasons.size === 0 && scanWarnings.length === 0,
  completenessScope: 'eligible paths within declared source; policy exclusions and date filtering are reported separately',
  limitReasons: [...limitReasons],
  visitedEntries,
  discoveredFiles: files.length,
  dateFilteredCount,
  directories,
  scannedAt: new Date().toISOString(),
  totalFiles: entries.length,
  totalBytes: entries.reduce((sum, entry) => sum + entry.bytes, 0),
  protectedWrapperCount,
  sensitiveNameCount,
  extensions,
  possibleDuplicates,
  scanWarnings,
  skippedPaths,
  files: entries,
}, null, 2));
