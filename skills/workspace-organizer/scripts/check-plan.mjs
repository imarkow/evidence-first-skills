#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import { fileBlockReason, directoryBlockReason, cloudPlaceholderReason } from './path-policy.mjs';

// Read-only guard. No copy, deletion, or authorization is performed here.
const emit = (value, code) => { console.log(JSON.stringify(value, null, 2)); process.exitCode = code; };
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
export const planDigest = plan => crypto.createHash('sha256').update(JSON.stringify(canonical(plan))).digest('hex');
const fold = value => path.resolve(value).normalize('NFC').toLowerCase();
const within = (root, file) => { const relative = path.relative(root, file); return !relative || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative)); };
// Conservative overlap rejection also covers common case-insensitive/NFD filesystems.
// Authorization containment remains exact to avoid admitting a different case-sensitive tree.
const overlaps = (root, file) => within(fold(root), fold(file));
export function safePath(value, directory = false) {
  if (typeof value !== 'string' || !path.isAbsolute(value)) throw new Error('absolute_path_required');
  if ((directory ? directoryBlockReason(value) : fileBlockReason(value))) throw new Error('excluded_path');
  let cursor = path.parse(value).root;
  const parts = path.resolve(value).slice(cursor.length).split(path.sep).filter(Boolean);
  for (let index = 0; index < parts.length; index++) {
    cursor = path.join(cursor, parts[index]);
    try {
      const stat = fs.lstatSync(cursor);
      if (stat.isSymbolicLink()) throw new Error('symbolic_link');
      if (index < parts.length - 1 && !stat.isDirectory()) throw new Error('parent_not_directory');
    } catch (error) { if (error.code === 'ENOENT') return; throw error; }
  }
}
export function fingerprint(value) {
  safePath(value);
  const metadata = fs.lstatSync(value);
  const placeholder = cloudPlaceholderReason(value, metadata);
  if (placeholder) throw new Error(placeholder);
  const fd = fs.openSync(value, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const before = fs.fstatSync(fd);
    if (!before.isFile()) throw new Error('not_regular_file');
    if (before.ino !== metadata.ino || before.dev !== metadata.dev) throw new Error('changed_before_read');
    const beforeReadPlaceholder = cloudPlaceholderReason(value, before);
    if (beforeReadPlaceholder) throw new Error(beforeReadPlaceholder);
    const hash = crypto.createHash('sha256');
    const buffer = Buffer.alloc(1024 * 1024);
    let n;
    while ((n = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) hash.update(buffer.subarray(0, n));
    const after = fs.fstatSync(fd);
    safePath(value);
    const current = fs.lstatSync(value);
    if (before.size !== after.size || before.mtimeMs !== after.mtimeMs || before.ctimeMs !== after.ctimeMs || current.ino !== after.ino || current.dev !== after.dev || current.size !== after.size || current.mtimeMs !== after.mtimeMs) throw new Error('changed_during_read');
    return {bytes: after.size, mtimeMs: after.mtimeMs, sha256: hash.digest('hex')};
  } finally { fs.closeSync(fd); }
}
export function exists(value) { try { return fs.lstatSync(value); } catch (error) { if (error.code === 'ENOENT') return null; throw error; } }
// Allow at most one microsecond of cross-runtime floating-point representation
// noise. Content identity and the stricter during-read guards remain mandatory.
export function fingerprintsMatch(actual, expected) {
  return actual.bytes === expected.bytes && actual.sha256 === expected.sha256
    && Number.isFinite(actual.mtimeMs) && Number.isFinite(expected.mtimeMs)
    && Math.abs(actual.mtimeMs - expected.mtimeMs) <= 0.001;
}
function hasUnclassified(value) {
  if (value === 'unclassified') return true;
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some(hasUnclassified);
  return Object.entries(value).some(([key, entry]) =>
    (key === 'unclassified' && (entry === true || (Array.isArray(entry) && entry.length > 0)))
    || (['classification', 'classificationStatus', 'status'].includes(key) && entry === 'unclassified')
    || hasUnclassified(entry));
}
function main() {
  const args = new Map();
  for (let i = 2; i < process.argv.length; i += 2) {
    const key = process.argv[i], value = process.argv[i + 1];
    if (!['--plan', '--phase', '--expect-digest'].includes(key) || !value || value.startsWith('--') || args.has(key)) throw new Error('invalid_arguments');
    args.set(key, value);
  }
  const phase = args.get('--phase') || 'pre';
  if (!['pre', 'post', 'post-move'].includes(phase) || !args.has('--plan')) throw new Error('invalid_arguments');
  const planPath = path.resolve(args.get('--plan'));
  safePath(planPath);
  const placeholder = cloudPlaceholderReason(planPath, fs.lstatSync(planPath));
  if (placeholder) throw new Error(placeholder);
  const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));
  const result = checkPlan(plan, {phase, expectedDigest: args.get('--expect-digest')});
  emit(result, result.ok ? 0 : 1);
}
export function checkPlan(plan, {phase = 'pre', expectedDigest} = {}) {
  if (!['pre', 'post', 'post-move'].includes(phase)) throw new Error('invalid_phase');
  if (!plan || plan.schemaVersion !== 1 || !['organize', 'daily'].includes(plan.mode) || typeof plan.batchId !== 'string' || !plan.batchId.trim()
    || typeof plan.createdAt !== 'string' || !Number.isFinite(Date.parse(plan.createdAt)) || !/(Z|[+-]\d\d:\d\d)$/.test(plan.createdAt)
    || typeof plan.timezone !== 'string' || !Array.isArray(plan.sourceRoots) || !plan.sourceRoots.length
    || !Array.isArray(plan.units) || !plan.units.length || !Array.isArray(plan.files) || !plan.files.length || !Array.isArray(plan.directories) || !Array.isArray(plan.excluded)) throw new Error('invalid_plan_schema');
  const operation = plan.operation === undefined ? 'copy' : plan.operation;
  if (!['copy', 'move'].includes(operation)) throw new Error('unsupported_operation');
  if (phase === 'post-move' && operation !== 'move') throw new Error('post_move_requires_move');
  if (hasUnclassified(plan)) throw new Error('unclassified_manifest');
  try { new Intl.DateTimeFormat('en', {timeZone: plan.timezone}); } catch { throw new Error('invalid_timezone'); }
  for (const excluded of plan.excluded) if (!excluded || typeof excluded.path !== 'string' || !path.isAbsolute(excluded.path) || typeof excluded.reason !== 'string' || !excluded.reason || excluded.contentInspected !== false) throw new Error('invalid_exclusion');
  safePath(plan.targetRoot, true);
  if (fold(plan.targetRoot) === fold(path.parse(plan.targetRoot).root) || fold(plan.targetRoot) === fold(os.homedir()) || path.basename(plan.targetRoot).toLowerCase() === 'dropbox') throw new Error('broad_target_root');
  const rootStat = exists(plan.targetRoot);
  if (rootStat && !rootStat.isDirectory()) throw new Error('target_root_not_directory');
  const roots = plan.sourceRoots.map(root => {
    safePath(root, true);
    if (fold(root) === fold(path.parse(root).root) || fold(root) === fold(os.homedir()) || path.basename(root).toLowerCase() === 'dropbox') throw new Error('broad_source_root');
    const stat = exists(root);
    if (!stat && operation === 'move') {
      const exactFile = plan.units.some(unit => unit?.kind === 'file' && unit.sourceRoot === root);
      const exactBundle = plan.units.some(unit => unit?.kind === 'bundle' && unit.sourceRoot === root);
      return {path: root, directory: exactBundle || !exactFile};
    }
    if (!stat) throw new Error('source_root_missing');
    if (!stat.isDirectory() && !stat.isFile()) throw new Error('invalid_source_root');
    if (stat.isFile()) safePath(root);
    return {path: root, directory: stat.isDirectory()};
  });
  const units = new Map();
  for (const unit of plan.units) {
    if (!unit || typeof unit.unitId !== 'string' || !unit.unitId || units.has(unit.unitId) || !['bundle', 'file'].includes(unit.kind)) throw new Error('invalid_unit');
    safePath(unit.sourceRoot, unit.kind === 'bundle');
    safePath(unit.targetRoot, unit.kind === 'bundle');
    const unitSourceStat = exists(unit.sourceRoot);
    if (unit.kind === 'bundle' && ((!unitSourceStat && operation !== 'move') || (unitSourceStat && !unitSourceStat.isDirectory()))) throw new Error('bundle_source_not_directory');
    units.set(unit.unitId, unit);
  }
  const ids = new Set(), targets = new Set(), sources = new Set();
  for (const item of plan.files) {
    if (!item || typeof item.itemId !== 'string' || !item.itemId || ids.has(item.itemId) || typeof item.unitId !== 'string' || !item.unitId
      || typeof item.relativePath !== 'string' || !item.relativePath || path.isAbsolute(item.relativePath) || item.relativePath.split(/[\\/]/).some(p => p === '..' || !p)
      || !item.expected || !Number.isSafeInteger(item.expected.bytes) || item.expected.bytes < 0 || !Number.isFinite(item.expected.mtimeMs) || !/^[a-f0-9]{64}$/.test(item.expected.sha256)) throw new Error('invalid_file_entry');
    const unit = units.get(item.unitId);
    if (!unit) throw new Error('unknown_unit');
    if (unit.kind === 'bundle') {
      if (path.resolve(unit.sourceRoot, item.relativePath) !== path.resolve(item.source) || path.resolve(unit.targetRoot, item.relativePath) !== path.resolve(item.target)) throw new Error('bundle_internal_path_changed');
    } else if (path.resolve(unit.sourceRoot) !== path.resolve(item.source) || path.resolve(unit.targetRoot) !== path.resolve(item.target)) throw new Error('file_unit_path_mismatch');
    safePath(item.source);
    safePath(item.target);
    if (!roots.some(root => root.directory ? within(root.path, item.source) : path.resolve(root.path) === path.resolve(item.source))) throw new Error('source_outside_roots');
    if (!within(plan.targetRoot, item.target) || fold(plan.targetRoot) === fold(item.target)) throw new Error('target_outside_root');
    if (roots.some(root => root.directory && overlaps(root.path, item.target))) throw new Error('target_inside_source');
    if (targets.has(fold(item.target))) throw new Error('target_collision');
    if (sources.has(fold(item.source))) throw new Error('duplicate_source');
    if (plan.excluded.some(entry => overlaps(entry.path, item.source))) throw new Error('excluded_source_in_plan');
    ids.add(item.itemId); targets.add(fold(item.target)); sources.add(fold(item.source));
  }
  for (const unit of units.values()) {
    const members = plan.files.filter(item => item.unitId === unit.unitId);
    if (!members.length || (unit.kind === 'file' && members.length !== 1)) throw new Error('invalid_unit_members');
  }
  for (const item of plan.files) {
    if (plan.files.some(other => other !== item && overlaps(item.target, other.target)) || plan.directories.some(dir => overlaps(item.target, dir))) throw new Error('file_target_is_parent');
  }
  if ([...targets].some(target => sources.has(target))) throw new Error('target_is_source');
  for (const directory of plan.directories) {
    safePath(directory, true);
    if (!within(plan.targetRoot, directory) || targets.has(fold(directory))) throw new Error('directory_outside_root_or_file_collision');
    if (roots.some(root => root.directory ? overlaps(root.path, directory) : fold(root.path) === fold(directory))) throw new Error('directory_inside_source');
    const stat = exists(directory);
    if (stat && !stat.isDirectory()) throw new Error('directory_conflict');
    targets.add(fold(directory));
  }
  const digest = planDigest(plan);
  if (expectedDigest !== undefined && expectedDigest !== digest) {
    return {schemaVersion: 1, phase, operation, planDigest: digest, ok: false, status: 'blocked', errors: ['plan_changed']};
  }
  const results = plan.files.map(item => {
    try {
      const sourceStat = exists(item.source);
      const targetStat = exists(item.target);
      if (operation === 'move' && !sourceStat) {
        if (!targetStat) return {itemId: item.itemId, unitId: item.unitId, status: 'missing'};
        if (!targetStat.isFile()) return {itemId: item.itemId, unitId: item.unitId, status: 'conflict'};
        const target = fingerprint(item.target);
        const matches = target.bytes === item.expected.bytes && target.sha256 === item.expected.sha256;
        return {itemId: item.itemId, unitId: item.unitId, status: matches ? (phase === 'pre' ? 'already_moved' : phase === 'post-move' ? 'verified_moved' : 'source_missing') : 'conflict'};
      }
      if (phase === 'post-move') return {itemId: item.itemId, unitId: item.unitId, status: 'source_present'};
      const source = fingerprint(item.source);
      if (!fingerprintsMatch(source, item.expected)) return {itemId: item.itemId, unitId: item.unitId, status: 'source_changed'};
      if (!targetStat) return {itemId: item.itemId, unitId: item.unitId, status: phase === 'pre' ? 'ready' : 'missing'};
      if (!targetStat.isFile()) return {itemId: item.itemId, unitId: item.unitId, status: 'conflict'};
      const target = fingerprint(item.target);
      return {itemId: item.itemId, unitId: item.unitId, status: target.bytes === source.bytes && target.sha256 === source.sha256 ? (phase === 'pre' ? 'skipped_identical' : 'verified') : 'conflict'};
    } catch (error) { return {itemId: item.itemId, unitId: item.unitId, status: 'blocked', error: error.code || error.message}; }
  });
  const errors = [];
  if (phase !== 'pre') for (const directory of plan.directories) if (!exists(directory)) errors.push('missing_directory');
  const accepted = phase === 'pre' ? ['ready', 'skipped_identical', 'already_moved'] : phase === 'post-move' ? ['verified_moved'] : ['verified'];
  const ok = !errors.length && results.every(result => accepted.includes(result.status));
  return {schemaVersion: 1, phase, operation, planDigest: digest, batchId: plan.batchId, ok, status: ok ? (phase === 'pre' ? 'preflight_passed' : phase === 'post-move' ? 'move_verified' : 'copy_verified') : 'blocked', results, errors};
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (error) { emit({schemaVersion: 1, ok: false, status: 'invalid_plan', error: error instanceof SyntaxError ? 'invalid_json' : error.code || error.message}, 2); }
}
