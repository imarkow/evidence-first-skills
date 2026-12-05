import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import test from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scripts = path.join(root, 'scripts');
function fixture(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'organizer-v2-')));
  t.after(() => fs.rmSync(base, {recursive: true, force: true}));
  const source = path.join(base, 'input'), target = path.join(base, 'output');
  fs.mkdirSync(source); fs.mkdirSync(target);
  const write = (name, text = 'fixture') => { const file = path.join(source, name); fs.mkdirSync(path.dirname(file), {recursive: true}); fs.writeFileSync(file, text); return file; };
  const run = (script, args, extra = {}) => {
    const result = spawnSync(process.execPath, [path.join(scripts, script), ...args], {encoding: 'utf8', timeout: 10000, ...extra});
    assert.equal(result.error, undefined); assert.equal(result.signal, null);
    return {...result, data: result.stdout.trim() ? JSON.parse(result.stdout) : null};
  };
  const fingerprint = file => ({bytes: fs.statSync(file).size, mtimeMs: fs.statSync(file).mtimeMs, sha256: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')});
  const plan = names => ({schemaVersion: 1, batchId: 'fixture-run', mode: 'organize', createdAt: '2026-10-21T20:00:00+08:00', timezone: 'Asia/Shanghai', sourceRoots: [source], targetRoot: target,
    units: [{unitId: 'bundle', kind: 'bundle', sourceRoot: source, targetRoot: path.join(target, 'bundle-20261021-report')}],
    files: names.map((name, i) => ({itemId: `file-${i}`, unitId: 'bundle', source: path.join(source, name), target: path.join(target, 'bundle-20261021-report', name), relativePath: name, expected: fingerprint(path.join(source, name))})), directories: [], excluded: []});
  const check = (value, phase = 'pre', args = []) => { const file = path.join(base, 'plan.json'); fs.writeFileSync(file, JSON.stringify(value)); return run('check-plan.mjs', ['--plan', file, '--phase', phase, ...args]); };
  return {base, source, target, write, run, plan, check};
}

test('preflight is read-only and postcheck refuses missing outputs', t => {
  const f = fixture(t); f.write('index.html'); const p = f.plan(['index.html']);
  const pre = f.check(p); assert.equal(pre.status, 0); assert.equal(pre.data.results[0].status, 'ready');
  assert.deepEqual(fs.readdirSync(f.target), []);
  const post = f.check(p, 'post'); assert.equal(post.status, 1); assert.equal(post.data.results[0].status, 'missing');
});
test('bundle paths and assets remain intact; interrupted copies can be rechecked', t => {
  const f = fixture(t); f.write('index.html', '<img src="assets/chart.svg">'); f.write('assets/chart.svg', '<svg/>');
  const p = f.plan(['index.html', 'assets/chart.svg']);
  fs.mkdirSync(path.dirname(p.files[0].target), {recursive: true}); fs.copyFileSync(p.files[0].source, p.files[0].target);
  const partial = f.check(p, 'post'); assert.equal(partial.status, 1); assert.deepEqual(partial.data.results.map(x => x.status), ['verified', 'missing']);
  const resume = f.check(p); assert.equal(resume.status, 0); assert.deepEqual(resume.data.results.map(x => x.status), ['skipped_identical', 'ready']);
  fs.mkdirSync(path.dirname(p.files[1].target)); fs.copyFileSync(p.files[1].source, p.files[1].target);
  assert.equal(f.check(p, 'post').data.status, 'copy_verified');
  assert.equal(f.check(p).data.results.filter(x => x.status === 'skipped_identical').length, 2);
  p.files[1].target = path.join(f.target, 'bundle-20261021-report/assets/chart__tag-report.svg');
  assert.equal(f.check(p).data.error, 'bundle_internal_path_changed');
});
test('source changes and target conflicts are preserved, never overwritten', t => {
  const f = fixture(t); f.write('report.txt', 'before'); const p = f.plan(['report.txt']);
  f.write('report.txt', 'after!'); assert.equal(f.check(p).data.results[0].status, 'source_changed');
  const next = f.plan(['report.txt']); fs.mkdirSync(path.dirname(next.files[0].target)); fs.writeFileSync(next.files[0].target, 'other');
  assert.equal(f.check(next).data.results[0].status, 'conflict'); assert.equal(fs.readFileSync(next.files[0].target, 'utf8'), 'other');
});
test('same-size replacement with restored mtime is detected by source hash', t => {
  const f = fixture(t); const file = f.write('a.txt', 'aaaa'); const p = f.plan(['a.txt']);
  fs.writeFileSync(file, 'bbbb'); fs.utimesSync(file, p.files[0].expected.mtimeMs / 1000, p.files[0].expected.mtimeMs / 1000);
  assert.equal(f.check(p).data.results[0].status, 'source_changed');
});
test('confirmed plan digest is stable but changes block execution', t => {
  const f = fixture(t); f.write('a.txt'); const p = f.plan(['a.txt']);
  const digest = f.check(p).data.planDigest;
  assert.equal(f.check(p, 'pre', ['--expect-digest', digest]).status, 0);
  p.batchId = 'different'; const altered = f.check(p, 'pre', ['--expect-digest', digest]);
  assert.equal(altered.status, 1); assert.deepEqual(altered.data.errors, ['plan_changed']);
});
test('unsafe target aliases, inside-source targets and sensitive entries are blocked', t => {
  const f = fixture(t); f.write('a.txt'); let p = f.plan(['a.txt']);
  fs.symlinkSync(f.source, path.join(f.target, 'alias'), 'dir');
  p.units[0].targetRoot = path.join(f.target, 'alias'); p.files[0].target = path.join(f.target, 'alias/a.txt');
  assert.equal(f.check(p).data.error, 'symbolic_link');
  p = f.plan(['a.txt']); p.targetRoot = f.source; p.units[0].targetRoot = path.join(f.source, 'copy'); p.files[0].target = path.join(f.source, 'copy/a.txt');
  assert.equal(f.check(p).data.error, 'target_inside_source');
  f.write('.env', 'SYNTHETIC'); p = f.plan(['.env']); assert.equal(f.check(p).data.error, 'excluded_path');
});
test('case and Unicode-equivalent targets collide before copy', t => {
  const f = fixture(t); f.write('a.txt'); f.write('b.txt'); const p = f.plan(['a.txt', 'b.txt']);
  p.units = p.files.map((item, i) => ({unitId: `u${i}`, kind: 'file', sourceRoot: item.source, targetRoot: path.join(f.target, i ? 'REPORT.txt' : 'report.txt')}));
  p.files.forEach((item, i) => {item.unitId = `u${i}`; item.target = p.units[i].targetRoot;});
  assert.equal(f.check(p).data.error, 'target_collision');
  p.units[0].targetRoot = p.files[0].target = path.join(f.target, 'caf\u00e9.txt');
  p.units[1].targetRoot = p.files[1].target = path.join(f.target, 'cafe\u0301.txt');
  assert.equal(f.check(p).data.error, 'target_collision');
});
test('excluded inputs and file-as-parent plans cannot pass', t => {
  const f = fixture(t); f.write('a.txt'); f.write('b.txt'); let p = f.plan(['a.txt']);
  p.excluded = [{path: p.files[0].source, reason: 'not approved', contentInspected: false}];
  assert.equal(f.check(p).data.error, 'excluded_source_in_plan');
  p = f.plan(['a.txt', 'b.txt']);
  p.units = p.files.map((item, i) => ({unitId: `u${i}`, kind: 'file', sourceRoot: item.source, targetRoot: path.join(f.target, i ? 'report/child' : 'report')}));
  p.files.forEach((item, i) => {item.unitId = `u${i}`; item.target = p.units[i].targetRoot;});
  assert.equal(f.check(p).data.error, 'file_target_is_parent');
});
test('empty directory verification and schema failures are explicit', t => {
  const f = fixture(t); f.write('a.txt'); const p = f.plan(['a.txt']); p.directories = [path.join(f.target, 'empty')];
  fs.mkdirSync(path.dirname(p.files[0].target)); fs.copyFileSync(p.files[0].source, p.files[0].target);
  assert.deepEqual(f.check(p, 'post').data.errors, ['missing_directory']); fs.mkdirSync(p.directories[0]); assert.equal(f.check(p, 'post').status, 0);
  p.files = []; assert.equal(f.check(p).status, 2);
});
test('daily filtering uses Shanghai day boundaries and does not inspect bodies', t => {
  const f = fixture(t);
  const times = {'prior.txt':'2026-10-20T15:59:59Z', 'start.txt':'2026-10-20T16:00:00Z', 'end.txt':'2026-10-21T15:59:59Z', 'next.txt':'2026-10-21T16:00:00Z'};
  for (const [name, iso] of Object.entries(times)) { const file = f.write(name); fs.utimesSync(file, new Date(iso), new Date(iso)); }
  const result = f.run('inventory-source.mjs', ['--source', f.source, '--date', '2026-10-21']);
  assert.equal(result.status, 0); assert.deepEqual(result.data.files.map(x => x.relativePath).sort(), ['end.txt','start.txt']);
  assert.equal(result.data.scanComplete, true); assert.equal(result.data.dateFilteredCount, 2);
  assert.ok(result.data.files.every(x => x.contentInspected === false && x.headerInspection === 'not_checked' && x.bodyReadability === 'not_checked'));
});
test('limits report incomplete scans and invalid options fail', t => {
  const f = fixture(t); f.write('a.txt'); f.write('b.txt'); f.write('deep/deeper/a.txt');
  const files = f.run('inventory-source.mjs', ['--source', f.source, '--max-files', '1']);
  assert.equal(files.data.scanComplete, false); assert.ok(files.data.limitReasons.includes('max_files'));
  const depth = f.run('inventory-source.mjs', ['--source', f.source, '--max-depth', '1']);
  assert.equal(depth.data.scanComplete, false); assert.ok(depth.data.limitReasons.includes('max_depth'));
  const entries = f.run('inventory-source.mjs', ['--source', f.source, '--max-entries', '1']); assert.equal(entries.data.scanComplete, false);
  for (const args of [['--max-files','0'],['--date','2026-02-30'],['--timezone','Nowhere/No'],['--typo','true']]) {
    assert.equal(f.run('inventory-source.mjs', ['--source', f.source, ...args]).status, 2);
  }
});
test('header read errors keep reasons and never claim complete inspection', t => {
  const f = fixture(t); f.write('a.txt');
  const hook = path.join(f.base, 'deny-open.cjs');
  fs.writeFileSync(hook, `const fs=require('node:fs'); const old=fs.openSync; fs.openSync=function(p,...rest){if(String(p).endsWith('/a.txt')){const e=new Error('synthetic');e.code='EACCES';throw e;}return old.call(this,p,...rest)};`);
  const result = spawnSync(process.execPath, ['--require',hook,path.join(scripts,'inventory-source.mjs'),'--source',f.source,'--metadata-only','false'], {encoding:'utf8',timeout:10000});
  assert.equal(result.status, 0); const data = JSON.parse(result.stdout);
  assert.equal(data.scanComplete, false); assert.equal(data.files[0].headerInspection, 'failed'); assert.equal(data.files[0].inspectionError,'EACCES'); assert.equal(data.files[0].contentInspected,false);
});
test('multiple workspaces are ambiguous even when one has a higher score', t => {
  const f = fixture(t); const one = path.join(f.base,'one/Dropbox/AI-Workspace'), two = path.join(f.base,'two/Dropbox/AI-Workspace');
  fs.mkdirSync(one,{recursive:true}); fs.mkdirSync(two,{recursive:true});
  const hook = path.join(f.base,'fake-home.cjs'); fs.writeFileSync(hook, `require('node:os').homedir=()=>${JSON.stringify(path.join(f.base,'fake-home'))};`);
  const result = spawnSync(process.execPath,['--require',hook,path.join(scripts,'resolve-workspace.mjs'),'--hint',one],{cwd:two,encoding:'utf8',timeout:10000,env:{PATH:process.env.PATH}});
  assert.equal(result.status,0); const data=JSON.parse(result.stdout); assert.equal(data.status,'ambiguous'); assert.equal(data.preferred,null); assert.equal(data.candidates.length,2);
  assert.ok(data.candidates[0].score > data.candidates[1].score);
});
test('both PowerShell entrypoints delegate to the same Node implementations', () => {
  const wrapper=fs.readFileSync(path.join(scripts,'resolve-workspace.ps1'),'utf8');
  assert.match(wrapper,/resolve-workspace\.mjs/); assert.match(wrapper,/exit \$LASTEXITCODE/); assert.doesNotMatch(wrapper,/Get-Content|Add-Candidate|ConvertFrom-Json/);
});

test('case-folded source descendants and parent collisions are rejected conservatively', t => {
  const f = fixture(t); f.write('a.txt'); let p = f.plan(['a.txt']);
  p.targetRoot = path.join(f.base, 'INPUT'); p.units[0].targetRoot = path.join(p.targetRoot, 'copy'); p.files[0].target = path.join(p.units[0].targetRoot, 'a.txt');
  assert.equal(f.check(p).data.error, 'target_inside_source');
  f.write('b.txt'); p = f.plan(['a.txt', 'b.txt']);
  p.units = p.files.map((item, i) => ({unitId: `u${i}`, kind: 'file', sourceRoot: item.source, targetRoot: path.join(f.target, i ? 'REPORT/child' : 'report')}));
  p.files.forEach((item, i) => {item.unitId = `u${i}`; item.target = p.units[i].targetRoot;});
  assert.equal(f.check(p).data.error, 'file_target_is_parent');
});
