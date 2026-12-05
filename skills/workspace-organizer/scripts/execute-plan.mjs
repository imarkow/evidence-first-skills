#!/usr/bin/env node
// Read-only preview compatibility entry. Execution is intentionally unavailable.
// No movement, rollback, lock, receipt, directory or file mutation is implemented.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {checkPlan, safePath, exists, planDigest} from './check-plan.mjs';
import {cloudPlaceholderReason} from './path-policy.mjs';

const fail = message => { throw new Error(message); };
const inside = (root, value) => {
  const relative = path.relative(root, value);
  return !!relative && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
};
function checkInside(workspace, value, directory = false) {
  if (typeof value !== 'string' || !path.isAbsolute(value)) fail('absolute_path_required');
  if (path.resolve(value) !== workspace && !inside(workspace, path.resolve(value))) fail('outside_workspace');
  safePath(value, directory);
}
function readJson(file) {
  safePath(file);
  const stat = exists(file);
  if (!stat?.isFile()) fail('not_regular_file');
  if (cloudPlaceholderReason(file, stat)) fail('cloud_placeholder');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const before = fs.fstatSync(fd);
    if (before.dev !== stat.dev || before.ino !== stat.ino) fail('plan_changed_during_read');
    const text = fs.readFileSync(fd, 'utf8'), after = fs.fstatSync(fd);
    safePath(file);
    const current = fs.lstatSync(file);
    if (before.size !== after.size || before.mtimeMs !== after.mtimeMs || before.ctimeMs !== after.ctimeMs
        || current.dev !== after.dev || current.ino !== after.ino || current.size !== after.size
        || current.mtimeMs !== after.mtimeMs || current.ctimeMs !== after.ctimeMs) fail('plan_changed_during_read');
    return JSON.parse(text);
  } finally { fs.closeSync(fd); }
}

export function executePlan(options = {}) {
  const {apply = false, rollback = false, expectedDigest} = options;
  if (typeof apply !== 'boolean' || typeof rollback !== 'boolean') fail('invalid_boolean');
  // Reject before opening any plan or inspecting business files.
  if (apply || rollback) fail('execution_disabled_pending_safety_review');
  if (!options.workspace || !options.planPath) fail('workspace_and_plan_required');
  if (!path.isAbsolute(options.workspace) || !path.isAbsolute(options.planPath)) fail('absolute_path_required');
  const workspace = path.resolve(options.workspace), planPath = path.resolve(options.planPath);
  safePath(workspace, true);
  if (!exists(workspace)?.isDirectory() || workspace === path.parse(workspace).root
      || workspace === os.homedir() || workspace === fs.realpathSync(os.tmpdir())
      || path.basename(workspace).toLowerCase() === 'dropbox') fail('unbounded_workspace');
  checkInside(workspace, planPath);
  if (!inside(workspace, planPath)) fail('plan_outside_workspace');
  const plan = readJson(planPath), digest = planDigest(plan);
  if (plan.operation !== 'move') fail('only_move_preview_supported');
  if (expectedDigest && expectedDigest !== digest) fail('plan_changed');
  for (const p of [...(plan.sourceRoots || []), plan.targetRoot, ...(plan.directories || [])]) checkInside(workspace, p, true);
  for (const item of plan.files || []) { checkInside(workspace, item.source); checkInside(workspace, item.target); }
  for (const unit of plan.units || []) {
    checkInside(workspace, unit.sourceRoot, unit.kind === 'bundle');
    checkInside(workspace, unit.targetRoot, unit.kind === 'bundle');
  }
  const inspection = checkPlan(plan, {phase: 'pre', expectedDigest: digest});
  const results = inspection.results.map(result => ({...result,
    status: result.status === 'already_moved' ? 'matching_target_source_absent_history_unverified'
      : result.status === 'skipped_identical' ? 'duplicate_candidate' : result.status}));
  return {...inspection, results, workspace, planPath, action: 'preview', executionEnabled: false,
    status: inspection.ok ? 'preview' : 'blocked', writes: 0,
    limitation: 'Read-only structural/content preflight; not an executable plan or proof of prior movement. Metadata preservation and execution safety remain unverified.'};
}

function main() {
  const args = new Map();
  for (let i = 2; i < process.argv.length; i += 2) {
    const key = process.argv[i], value = process.argv[i + 1];
    if (!['--plan', '--workspace', '--apply', '--expect-digest', '--rollback'].includes(key)
        || !value || value.startsWith('--') || args.has(key)) fail('invalid_arguments');
    args.set(key, value);
  }
  for (const key of ['--apply', '--rollback']) if (args.has(key) && !['true', 'false'].includes(args.get(key))) fail('invalid_boolean');
  return executePlan({planPath: args.get('--plan'), workspace: args.get('--workspace'),
    apply: args.get('--apply') === 'true', rollback: args.get('--rollback') === 'true', expectedDigest: args.get('--expect-digest')});
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { const result = main(); console.log(JSON.stringify(result, null, 2)); if (!result.ok) process.exitCode = 1; }
  catch (error) {
    console.log(JSON.stringify({schemaVersion: 1, ok: false, status: 'blocked', writes: 0, executionEnabled: false, error: error.code || error.message}));
    process.exitCode = 1;
  }
}
