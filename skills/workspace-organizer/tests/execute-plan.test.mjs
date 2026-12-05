import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {executePlan} from '../scripts/execute-plan.mjs';
import {fingerprint, planDigest} from '../scripts/check-plan.mjs';

const cli = fileURLToPath(new URL('../scripts/execute-plan.mjs', import.meta.url));
function fixture(t) {
  const workspace = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'organizer-preview-'));
  t.after(() => fs.rmSync(workspace, {recursive: true, force: true}));
  const sourceRoot = path.join(workspace, 'input'), targetRoot = path.join(workspace, 'output');
  fs.mkdirSync(sourceRoot);
  const source = path.join(sourceRoot, 'report.md'), target = path.join(targetRoot, 'topic', 'report.md');
  fs.writeFileSync(source, '# Local fixture\n'); fs.utimesSync(source, 1700000000, 1700000000);
  const plan = {schemaVersion: 1, operation: 'move', batchId: 'fixture', mode: 'organize', createdAt: '2026-10-31T20:00:00+08:00', timezone: 'Asia/Shanghai',
    sourceRoots: [sourceRoot], targetRoot, units: [{unitId: 'bundle', kind: 'bundle', sourceRoot, targetRoot: path.dirname(target)}],
    files: [{itemId: 'report', unitId: 'bundle', source, target, relativePath: 'report.md', expected: fingerprint(source)}], directories: [], excluded: []};
  const planPath = path.join(workspace, 'plan.json'); fs.writeFileSync(planPath, JSON.stringify(plan));
  const options = () => ({workspace, planPath, expectedDigest: planDigest(plan)});
  return {workspace, source, target, plan, planPath, options};
}
function snapshot(root) {
  const out = [];
  function walk(dir) {
    for (const name of fs.readdirSync(dir).sort()) {
      const file = path.join(dir, name), stat = fs.lstatSync(file);
      out.push({path: path.relative(root, file), inode: stat.ino, mode: stat.mode, mtimeMs: stat.mtimeMs,
        value: stat.isFile() ? fs.readFileSync(file).toString('base64') : stat.isSymbolicLink() ? fs.readlinkSync(file) : 'directory'});
      if (stat.isDirectory()) walk(file);
    }
  }
  walk(root); return out;
}
test('default preview leaves file contents, identities, mode, mtimes and directory tree unchanged', t => {
  const f = fixture(t), before = snapshot(f.workspace), result = executePlan(f.options());
  assert.equal(result.status, 'preview'); assert.equal(result.writes, 0); assert.equal(result.executionEnabled, false);
  assert.deepEqual(snapshot(f.workspace), before); assert.equal(fs.existsSync(f.target), false);
});
test('apply and rollback are disabled before plan access, with no changes', t => {
  const f = fixture(t), before = snapshot(f.workspace);
  for (const action of [{apply: true}, {rollback: true}, {apply: true, rollback: true}]) {
    assert.throws(() => executePlan({...f.options(), ...action}), /execution_disabled_pending_safety_review/);
    assert.throws(() => executePlan({...action, planPath: '/nonexistent', workspace: '/nonexistent'}), /execution_disabled_pending_safety_review/);
  }
  assert.deepEqual(snapshot(f.workspace), before);
});
test('CLI apply and rollback return explicit blocked JSON and leave files unchanged', t => {
  const f = fixture(t), before = snapshot(f.workspace);
  for (const flag of ['--apply', '--rollback']) {
    const result = spawnSync(process.execPath, [cli, '--plan', f.planPath, '--workspace', f.workspace, flag, 'true'], {encoding: 'utf8'});
    assert.equal(result.status, 1);
    assert.equal(JSON.parse(result.stdout).error, 'execution_disabled_pending_safety_review');
    assert.equal(JSON.parse(result.stdout).writes, 0);
  }
  assert.deepEqual(snapshot(f.workspace), before);
});
test('frozen digest mismatch blocks a changed plan', t => {
  const f = fixture(t), old = f.options(); fs.writeFileSync(f.planPath, JSON.stringify({...f.plan, batchId: 'changed'}));
  const before = snapshot(f.workspace);
  assert.throws(() => executePlan(old), /plan_changed/); assert.deepEqual(snapshot(f.workspace), before);
});
test('workspace containment rejects outside targets without writing', t => {
  const f = fixture(t); f.plan.files[0].target = path.join(path.dirname(f.workspace), 'outside.md');
  fs.writeFileSync(f.planPath, JSON.stringify(f.plan)); const before = snapshot(f.workspace);
  assert.throws(() => executePlan(f.options()), /outside_workspace/); assert.deepEqual(snapshot(f.workspace), before);
});
test('source and plan symlinks are rejected without following them', t => {
  const f = fixture(t), actual = f.source + '.actual'; fs.renameSync(f.source, actual); fs.symlinkSync(actual, f.source);
  assert.throws(() => executePlan(f.options()), /symbolic_link/);
  const link = path.join(f.workspace, 'plan-link.json'); fs.symlinkSync(f.planPath, link);
  assert.throws(() => executePlan({...f.options(), planPath: link}), /symbolic_link/);
  assert.equal(fs.readFileSync(actual, 'utf8'), '# Local fixture\n'); assert.equal(fs.existsSync(f.target), false);
});
test('cloud-placeholder names block before fingerprinting or downloading', t => {
  const f = fixture(t), cloud = f.source + '.icloud'; fs.renameSync(f.source, cloud);
  f.plan.files[0].source = cloud; f.plan.files[0].relativePath += '.icloud'; f.plan.files[0].target += '.icloud';
  fs.writeFileSync(f.planPath, JSON.stringify(f.plan)); const before = snapshot(f.workspace);
  const result = executePlan(f.options()); assert.equal(result.ok, false); assert.equal(result.status, 'blocked');
  assert.match(JSON.stringify(result), /cloud_placeholder/); assert.deepEqual(snapshot(f.workspace), before);
  const cloudPlan = f.planPath + '.icloud'; fs.renameSync(f.planPath, cloudPlan);
  assert.throws(() => executePlan({...f.options(), planPath: cloudPlan}), /cloud_placeholder/);
});
test('source changes are reported as a blocked preview without mutations', t => {
  const f = fixture(t); fs.writeFileSync(f.source, 'changed'); const before = snapshot(f.workspace);
  const result = executePlan(f.options()); assert.equal(result.ok, false); assert.equal(result.results[0].status, 'source_changed');
  assert.deepEqual(snapshot(f.workspace), before);
});
test('same-content target is a duplicate candidate and source remains', t => {
  const f = fixture(t); fs.mkdirSync(path.dirname(f.target), {recursive: true}); fs.copyFileSync(f.source, f.target);
  const before = snapshot(f.workspace), result = executePlan(f.options());
  assert.equal(result.results[0].status, 'duplicate_candidate'); assert.deepEqual(snapshot(f.workspace), before);
});
test('matching target and missing source do not claim verified execution history', t => {
  const f = fixture(t); fs.mkdirSync(path.dirname(f.target), {recursive: true}); fs.renameSync(f.source, f.target);
  const before = snapshot(f.workspace), result = executePlan(f.options());
  assert.equal(result.results[0].status, 'matching_target_source_absent_history_unverified');
  assert.equal(result.executionEnabled, false); assert.deepEqual(snapshot(f.workspace), before);
});
test('module import produces no output and does not execute the CLI', () => {
  assert.equal(execFileSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(new URL('../scripts/execute-plan.mjs', import.meta.url).href)})`], {encoding: 'utf8'}), '');
});
