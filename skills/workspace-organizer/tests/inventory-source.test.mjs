import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const skillRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const inventory = path.join(skillRoot, 'scripts', 'inventory-source.mjs');

function fixture(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'organizer-organize-')));
  const root = path.join(base, 'input');
  fs.mkdirSync(root);
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const hook = path.join(base, 'audit-fs.cjs');
  fs.writeFileSync(hook, `
const fs = require('node:fs');
if (process.env.ORGANIZER_TEST_HOME) require('node:os').homedir = () => process.env.ORGANIZER_TEST_HOME;
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const events = [];
let recording = true;
function record(operation, value) {
  if (!recording || typeof value === 'number') return;
  const filename = value instanceof URL ? fileURLToPath(value) : String(value);
  const absolute = path.resolve(filename);
  if (absolute === process.env.WATCH_ROOT || absolute.startsWith(process.env.WATCH_ROOT + path.sep)) {
    events.push({ operation, path: absolute });
  }
}
for (const operation of ['openSync', 'readFileSync', 'readdirSync', 'opendirSync',
  'writeFileSync', 'appendFileSync', 'mkdirSync', 'rmdirSync', 'renameSync', 'unlinkSync', 'truncateSync']) {
  const original = fs[operation];
  fs[operation] = function(value, ...args) {
    record(operation, value);
    return original.call(this, value, ...args);
  };
}
for (const operation of ['open', 'readFile', 'readdir', 'opendir',
  'writeFile', 'appendFile', 'mkdir', 'rmdir', 'rename', 'unlink', 'truncate']) {
  const original = fs.promises[operation];
  fs.promises[operation] = function(value, ...args) {
    record('promises.' + operation, value);
    return original.call(this, value, ...args);
  };
}
process.on('exit', () => {
  recording = false;
  fs.writeFileSync(process.env.AUDIT_PATH, JSON.stringify(events));
});
`);
  function write(relative, contents = 'SYNTHETIC_DO_NOT_READ') {
    const filename = path.join(root, relative);
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    fs.writeFileSync(filename, contents);
    return filename;
  }
  let sequence = 0;
  function run(source = root, extraEnv = {}, cliArgs = ['--metadata-only', 'false']) {
    const audit = path.join(base, `fs-events-${sequence++}.json`);
    const result = spawnSync(process.execPath, ['--require', hook, inventory, '--source', source, ...cliArgs], {
      encoding: 'utf8',
      timeout: 10000,
      env: { ...process.env, WATCH_ROOT: root, AUDIT_PATH: audit, ...extraEnv },
    });
    assert.equal(result.error, undefined);
    assert.equal(result.signal, null);
    const events = JSON.parse(fs.readFileSync(audit, 'utf8'));
    return { ...result, events, data: result.stdout.trim() ? JSON.parse(result.stdout) : null };
  }
  return { base, root, write, run };
}

function assertNeverRead(events, forbidden) {
  for (const entry of events) {
    assert.ok(!forbidden.some((blocked) => entry.path === blocked || entry.path.startsWith(blocked + path.sep)),
      `Unexpected ${entry.operation}: ${entry.path}`);
  }
}

test('sensitive ancestors are pruned before directory listing or file open', (t) => {
  const f = fixture(t);
  const directories = ['.ssh', '.aws', 'upper/.SSH', '.azure', '.kube', '.gnupg', '.config',
    '.notes-cli', '.openclaw', '.codex', 'nested/api-secret-store'];
  const blocked = directories.map((directory) => {
    const filename = { '.notes-cli': 'config.json', '.openclaw': 'openclaw.json', '.codex': 'auth.json' }[directory]
      || (directory.toLowerCase().includes('ssh') ? 'id_rsa' : 'config');
    f.write(path.join(directory, filename));
    return path.join(f.root, directory);
  });
  const ordinary = f.write('normal/report.md', 'ordinary synthetic document');
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  assertNeverRead(result.events, blocked);
  assert.ok(result.events.some((event) => event.operation === 'openSync' && event.path === ordinary));
  assert.deepEqual(result.data.files.map((entry) => entry.relativePath), ['normal/report.md']);
  assert.equal(result.data.skippedPaths.length, directories.length);
  assert.ok(result.data.skippedPaths.every((entry) => entry.contentInspected === false));
});

test('sensitive basenames retain metadata but are never opened', (t) => {
  const f = fixture(t);
  const names = ['.env', '.env.local', 'id_ed25519', 'id_rsa', '.netrc', '.npmrc', 'config.pem', 'access-token.json', 'Cookies', 'Login Data'];
  const blocked = names.map((name) => f.write(name));
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  assertNeverRead(result.events, blocked);
  assert.equal(result.data.files.length, names.length);
  assert.equal(result.data.sensitiveNameCount, names.length);
  assert.ok(result.data.files.every((entry) => entry.contentInspected === false
    && entry.protectedWrapper === null && entry.inspectionSkippedReason === 'sensitive_file'));
});

test('browser profiles and historical directories are pruned on either platform layout', (t) => {
  const f = fixture(t);
  const directories = [
    'Library/Application Support/Google/Chrome/Default',
    'Library/Safari', 'Library/Keychains',
    'AppData/Local/Microsoft/Edge/User Data/Default',
    'AppData/Roaming/Mozilla/Firefox/Profiles/abc',
    '.mozilla/firefox/abc', 'BraveSoftware/Brave-Browser/User Data',
    '99-archive', '99-归档', 'archive', 'backups',
    '.cache', 'node_modules', 'dist', 'tmp',
  ];
  const blocked = directories.map((directory) => {
    f.write(path.join(directory, 'config'));
    return path.join(f.root, directory);
  });
  const ordinary = f.write('archive-plan.md', 'ordinary archive planning document');
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  assertNeverRead(result.events, blocked);
  assert.deepEqual(result.data.files.map((entry) => entry.relativePath), ['archive-plan.md']);
  assert.ok(result.events.some((event) => event.operation === 'openSync' && event.path === ordinary));
  assert.ok(result.data.skippedPaths.some((entry) => entry.reason === 'browser_profile'));
  assert.ok(result.data.skippedPaths.some((entry) => entry.reason === 'history_archive'));
});

test('direct sensitive directory, nested root, and individual file cannot bypass policy', (t) => {
  const f = fixture(t);
  const sources = [
    f.write('.ssh/id_rsa'), f.write('.aws/nested/config'),
    f.write('.notes-cli/config.json'), f.write('.openclaw/openclaw.json'), f.write('.codex/auth.json'),
    f.write('Library/Application Support/Google/Chrome/Default/config'),
    f.write('99-archive/old/config'), f.write('credentials.json'),
  ];
  sources.push(path.join(f.root, '.ssh'), path.join(f.root, '.aws/nested'));
  for (const source of sources) {
    const result = f.run(source);
    assert.equal(result.status, 1, source);
    assert.match(result.stderr, /Refusing excluded source/);
    assert.deepEqual(result.events, [], source);
    assert.equal(result.data, null);
  }
});

test('normal files and protected wrapper header detection still run with audited opens', (t) => {
  const f = fixture(t);
  const plain = f.write('docs/plain.txt', 'plain synthetic document');
  const wrapped = f.write('docs/wrapped.bin', Buffer.from('\0\0ProtectedDLP\0SYNTHETIC_WRAPPER'));
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.data.totalFiles, 2);
  assert.equal(result.data.protectedWrapperCount, 1);
  assert.equal(result.data.files.find((entry) => entry.relativePath === 'docs/plain.txt').protectedWrapper, false);
  assert.equal(result.data.files.find((entry) => entry.relativePath === 'docs/wrapped.bin').protectedWrapper, true);
  assert.ok(result.data.files.every((entry) => entry.contentInspected === false && entry.headerInspection === 'checked' && entry.bodyReadability === 'not_checked'));
  assert.deepEqual(result.events.filter((entry) => entry.operation === 'openSync').map((entry) => entry.path).sort(), [plain, wrapped].sort());
  const single = f.run(plain);
  assert.equal(single.status, 0);
  assert.equal(single.data.totalFiles, 1);
});

test('metadata-only preview opens no candidate files and writes nothing in the source', (t) => {
  const f = fixture(t);
  f.write('plain.md', 'ordinary synthetic document');
  f.write('nested/wrapped.bin', Buffer.from('\0\0ProtectedDLP\0SYNTHETIC_WRAPPER'));
  f.write('access-token.json');
  const result = f.run(f.root, {}, ['--metadata-only', 'true']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.data.totalFiles, 3);
  assert.ok(result.data.files.every((entry) => entry.contentInspected === false
    && entry.headerInspection === 'not_checked' && entry.protectedWrapper === null));
  assert.ok(result.data.files.filter((entry) => !entry.sensitiveName)
    .every((entry) => entry.inspectionSkippedReason === 'metadata_only'));
  assert.ok(result.events.every((event) => event.operation === 'opendirSync'), JSON.stringify(result.events));
});

test('max-depth zero inventories only root files without opening child directories', (t) => {
  const f = fixture(t);
  f.write('root.md', 'root fixture');
  const nested = f.write('child/nested.md', 'nested fixture');
  const result = f.run(f.root, {}, ['--metadata-only', 'true', '--max-depth', '0']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.data.limits.maxDepth, 0);
  assert.deepEqual(result.data.files.map((entry) => entry.relativePath), ['root.md']);
  assert.deepEqual(result.data.directories, ['.']);
  assert.equal(result.data.scanComplete, false);
  assert.deepEqual(result.data.limitReasons, ['max_depth']);
  assert.ok(result.data.skippedPaths.some((entry) => entry.path === 'child' && entry.reason === 'max_depth'));
  assertNeverRead(result.events, [path.dirname(nested)]);
});

test('negative max-depth is rejected before source access', (t) => {
  const f = fixture(t);
  const result = f.run(f.root, {}, ['--max-depth', '-1']);
  assert.equal(result.status, 2);
  assert.match(result.stderr, /Invalid --max-depth/);
  assert.deepEqual(result.events, []);
});

test('nonempty zero-block files skip header reads even when inspection is requested', (t) => {
  const f = fixture(t);
  const sparse = f.write('sparse.bin', '');
  fs.truncateSync(sparse, 1024 * 1024);
  if (fs.statSync(sparse).blocks !== 0) {
    t.skip('The fixture filesystem does not expose a zero-block sparse file.');
    return;
  }
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  assertNeverRead(result.events, [sparse]);
  const entry = result.data.files[0];
  assert.equal(entry.bytes, 1024 * 1024);
  assert.equal(entry.headerInspection, 'not_checked');
  assert.equal(entry.protectedWrapper, null);
  assert.equal(entry.inspectionSkippedReason, 'possible_cloud_placeholder');
  assert.equal(entry.cloudPlaceholderReason, 'cloud_placeholder_or_sparse');
  assert.equal(entry.contentInspected, false);
  const metadata = f.run(f.root, {}, ['--metadata-only', 'true']);
  assert.equal(metadata.status, 0, metadata.stderr);
  assertNeverRead(metadata.events, [sparse]);
  assert.equal(metadata.data.files[0].inspectionSkippedReason, 'metadata_only');
});

test('partly allocated files in CloudStorage or Dropbox skip header reads', (t) => {
  const f = fixture(t);
  const candidates = ['CloudStorage/partial.bin', 'Dropbox/partial.bin'].map((relative) => {
    const file = f.write(relative, 'ProtectedDLP synthetic first block');
    fs.truncateSync(file, 1024 * 1024);
    return file;
  });
  if (candidates.some((file) => {
    const stat = fs.statSync(file);
    return !Number.isFinite(stat.blocks) || stat.blocks <= 0 || stat.blocks * 512 >= stat.size;
  })) {
    t.skip('The fixture filesystem does not expose a partly allocated sparse file.');
    return;
  }
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  assertNeverRead(result.events, candidates);
  assert.equal(result.data.totalFiles, 2);
  assert.ok(result.data.files.every((entry) => entry.headerInspection === 'not_checked'
    && entry.protectedWrapper === null && entry.inspectionSkippedReason === 'possible_cloud_placeholder'
    && entry.cloudPlaceholderReason === 'cloud_placeholder_or_sparse'));
});

test('symlink files, directories, and ancestor paths are never followed', (t) => {
  const f = fixture(t);
  const target = f.write('.ssh/id_rsa');
  fs.symlinkSync(target, path.join(f.root, 'linked-file'));
  fs.symlinkSync(path.dirname(target), path.join(f.root, 'linked-directory'), 'dir');
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  assertNeverRead(result.events, [path.dirname(target), path.join(f.root, 'linked-file'), path.join(f.root, 'linked-directory')]);
  assert.equal(result.data.totalFiles, 0);
  assert.equal(result.data.skippedPaths.filter((entry) => entry.reason === 'symbolic_link').length, 2);
  for (const source of [path.join(f.root, 'linked-file'), path.join(f.root, 'linked-directory'), path.join(f.root, 'linked-directory/id_rsa')]) {
    const direct = f.run(source);
    assert.equal(direct.status, 1);
    assert.match(direct.stderr, /symbolic link/);
    assert.deepEqual(direct.events, []);
  }
});

test('whole synthetic home and Dropbox roots are refused without listing', (t) => {
  const f = fixture(t);
  f.write('Dropbox/normal.md', 'ordinary');
  const home = f.run(f.root, { ORGANIZER_TEST_HOME: f.root });
  assert.equal(home.status, 1);
  assert.deepEqual(home.events, []);
  const dropbox = f.run(path.join(f.root, 'Dropbox'));
  assert.equal(dropbox.status, 1);
  assert.match(dropbox.stderr, /entire Dropbox root/);
  assert.deepEqual(dropbox.events, []);
});

test('PowerShell compatibility entry delegates without its own source reads', () => {
  const wrapper = fs.readFileSync(path.join(skillRoot, 'scripts', 'inventory-source.ps1'), 'utf8');
  assert.match(wrapper, /inventory-source\.mjs/);
  assert.match(wrapper, /--source \$Source/);
  assert.match(wrapper, /exit \$LASTEXITCODE/);
  assert.doesNotMatch(wrapper, /Get-ChildItem|Get-Content|System\.IO\.File|ReadAll|\.Open\(/i);
});
