import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {checkPlan, fingerprint, planDigest, safePath} from '../scripts/check-plan.mjs';
import {cloudPlaceholderReason} from '../scripts/path-policy.mjs';

const checker = fileURLToPath(new URL('../scripts/check-plan.mjs', import.meta.url));
function fixture(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'organizer-move-')));
  t.after(() => fs.rmSync(base, {recursive: true, force: true}));
  const source = path.join(base, 'draft.txt'), output = path.join(base, 'output');
  fs.writeFileSync(source, 'version one'); fs.mkdirSync(output);
  const target = path.join(output, 'draft.txt');
  const plan = {schemaVersion: 1, batchId: 'fixture', mode: 'daily', operation: 'move',
    createdAt: '2026-10-31T23:00:00+08:00', timezone: 'Asia/Shanghai', sourceRoots: [source], targetRoot: output,
    units: [{unitId: 'doc', kind: 'file', sourceRoot: source, targetRoot: target}],
    files: [{itemId: 'draft', unitId: 'doc', source, target, relativePath: 'draft.txt', expected: fingerprint(source)}],
    directories: [], excluded: []};
  return {base, source, target, output, plan};
}

test('move precheck is read-only; completed move is resumable and has its own postcheck', t => {
  const f = fixture(t), digest = planDigest(f.plan);
  assert.equal(checkPlan(f.plan).results[0].status, 'ready');
  assert.ok(fs.existsSync(f.source)); assert.equal(fs.existsSync(f.target), false);
  fs.renameSync(f.source, f.target); // Synthetic fixture only.
  assert.equal(checkPlan(f.plan, {expectedDigest: digest}).results[0].status, 'already_moved');
  const post = checkPlan(f.plan, {phase: 'post-move', expectedDigest: digest});
  assert.equal(post.ok, true); assert.equal(post.status, 'move_verified');
  assert.equal(checkPlan(f.plan, {phase: 'post'}).ok, false);
  fs.writeFileSync(f.target, 'version two');
  assert.equal(checkPlan(f.plan).results[0].status, 'conflict');
  assert.equal(checkPlan(f.plan, {phase: 'post-move'}).ok, false);
});

test('missing source and target is never already_moved; retained source blocks move completion', t => {
  const f = fixture(t);
  fs.copyFileSync(f.source, f.target);
  assert.equal(checkPlan(f.plan).results[0].status, 'skipped_identical');
  assert.equal(checkPlan(f.plan, {phase: 'post-move'}).results[0].status, 'source_present');
  fs.unlinkSync(f.source); fs.unlinkSync(f.target);
  assert.equal(checkPlan(f.plan).results[0].status, 'missing');
});

test('a moved bundle can be checked after its original root has disappeared', t => {
  const f = fixture(t), bundle = path.join(f.base, 'bundle'), moved = path.join(f.output, 'bundle');
  fs.mkdirSync(bundle); fs.renameSync(f.source, path.join(bundle, 'draft.txt'));
  f.plan.sourceRoots = [bundle];
  f.plan.units[0] = {unitId: 'doc', kind: 'bundle', sourceRoot: bundle, targetRoot: moved};
  f.plan.files[0].source = path.join(bundle, 'draft.txt');
  f.plan.files[0].target = path.join(moved, 'draft.txt');
  fs.renameSync(bundle, moved);
  assert.equal(checkPlan(f.plan).results[0].status, 'already_moved');
  assert.equal(checkPlan(f.plan, {phase: 'post-move'}).ok, true);
});

test('sub-microsecond mtime representation noise is tolerated only with matching bytes and hash', t => {
  const f = fixture(t);
  f.plan.files[0].expected.mtimeMs += 0.0005;
  assert.equal(checkPlan(f.plan).ok, true);
  f.plan.files[0].expected.sha256 = '0'.repeat(64);
  assert.equal(checkPlan(f.plan).results[0].status, 'source_changed');
  f.plan.files[0].expected = fingerprint(f.source);
  f.plan.files[0].expected.mtimeMs += 0.01;
  assert.equal(checkPlan(f.plan).results[0].status, 'source_changed');
});

test('legacy plans remain copy operations and unresolved classifications block checks', t => {
  const f = fixture(t); delete f.plan.operation;
  assert.equal(checkPlan(f.plan).operation, 'copy');
  assert.throws(() => checkPlan(f.plan, {phase: 'post-move'}), /post_move_requires_move/);
  f.plan.files[0].classification = {status: 'unclassified'};
  assert.throws(() => checkPlan(f.plan), /unclassified_manifest/);
  delete f.plan.files[0].classification;
  f.plan.unclassified = [{path: f.source}];
  assert.throws(() => checkPlan(f.plan), /unclassified_manifest/);
  delete f.plan.unclassified;
  f.plan.manifest = [{documentFamilyId: 'unclassified'}];
  assert.throws(() => checkPlan(f.plan), /unclassified_manifest/);
});

test('archive is unsupported and excluded destinations cannot be opened by choosing move', t => {
  const f = fixture(t); f.plan.operation = 'archive';
  assert.throws(() => checkPlan(f.plan), /unsupported_operation/);
  f.plan.operation = 'move';
  for (const directory of ['99-归档', '99-archive', '恢复暂存', '.venv', '.sessions']) {
    f.plan.targetRoot = path.join(f.base, directory);
    assert.throws(() => checkPlan(f.plan), /excluded_path/);
  }
});

test('placeholder and sparse metadata is rejected before opening file contents', t => {
  const f = fixture(t), placeholder = path.join(f.base, 'remote.icloud');
  fs.writeFileSync(placeholder, 'synthetic local contents');
  const originalOpen = fs.openSync;
  let contentOpened = false;
  fs.openSync = function (value, ...args) {
    if (value === placeholder) contentOpened = true;
    return originalOpen.call(this, value, ...args);
  };
  try { assert.throws(() => fingerprint(placeholder), /cloud_placeholder/); }
  finally { fs.openSync = originalOpen; }
  assert.equal(contentOpened, false);
  const metadata = {st_flags: 0, isFile: () => true, size: 8192, blocks: 1};
  assert.equal(cloudPlaceholderReason(path.join(f.base, 'Dropbox/file.dat'), metadata), 'cloud_placeholder_or_sparse');
  assert.equal(cloudPlaceholderReason(f.source, {...metadata, st_flags: 0x40000000}), 'cloud_placeholder');
  assert.throws(() => safePath(path.join(f.base, '.worktrees/source.md')), /excluded_path/);
});

test('CLI post-move and helper imports have no implicit execution', t => {
  const f = fixture(t), planFile = path.join(f.base, 'plan.json');
  fs.writeFileSync(planFile, JSON.stringify(f.plan)); fs.renameSync(f.source, f.target);
  const checked = spawnSync(process.execPath, [checker, '--plan', planFile, '--phase', 'post-move'], {encoding: 'utf8', timeout: 10000});
  assert.equal(checked.status, 0, checked.stderr); assert.equal(JSON.parse(checked.stdout).status, 'move_verified');
  const imported = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(new URL('../scripts/check-plan.mjs', import.meta.url).href)})`], {encoding: 'utf8', timeout: 10000});
  assert.equal(imported.status, 0, imported.stderr); assert.equal(imported.stdout, '');
});
