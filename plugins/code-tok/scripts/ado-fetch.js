#!/usr/bin/env node
// Fetch an Azure DevOps PR's changed files (base + head) through `az devops invoke` and build a unified diff.
// Usage: node scripts/ado-fetch.js <org> <project> <repo> <pr> <outdir>
// Writes <outdir>/base/<path>, <outdir>/head/<path>, <outdir>/pr.diff and <outdir>/meta.json.
// Needs: az (with the azure-devops extension, signed in) and git (only for `git diff --no-index`).
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const [org, project, repo, pr, outArg] = process.argv.slice(2);
if (!outArg) {
  console.error('usage: ado-fetch.js <org> <project> <repo> <pr> <outdir>');
  process.exit(2);
}
const out = path.resolve(outArg);
const isWin = process.platform === 'win32';
const env = { ...process.env, PATH: ['/opt/homebrew/bin', '/usr/local/bin', process.env.PATH].join(path.delimiter) };

function invoke(resource, route, query = []) {
  const args = ['devops', 'invoke', '--org', `https://dev.azure.com/${org}`, '--area', 'git', '--resource', resource,
    '--route-parameters', `project=${project}`, `repositoryId=${repo}`, ...route, '-o', 'json'];
  if (query.length) args.push('--query-parameters', ...query);
  const r = spawnSync('az', args, { env, encoding: 'utf8', shell: isWin, maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`az failed for ${resource}: ${(r.stderr || r.error?.message || '').trim().slice(0, 300)}`);
  const txt = r.stdout.replace(/^﻿/, '');
  return JSON.parse(txt.slice(txt.indexOf('{')));
}

function content(itemPath, commit) {
  try {
    const d = invoke('items', [], [`path=${itemPath}`, `versionDescriptor.version=${commit}`,
      'versionDescriptor.versionType=commit', 'includeContent=true']);
    return d.content || '';
  } catch {
    return '';
  }
}

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

const iterations = invoke('pullRequestIterations', [`pullRequestId=${pr}`]).value;
const last = iterations[iterations.length - 1];
const head = last.sourceRefCommit.commitId;
const base = last.commonRefCommit.commitId;
const changes = invoke('pullRequestIterationChanges', [`pullRequestId=${pr}`, `iterationId=${last.id}`], ['$compareTo=0']).changeEntries;

const files = [];
const diffs = [];
let additions = 0, deletions = 0;

for (const c of changes) {
  const item = c.item || {};
  const p = item.path;
  if (!p || item.isFolder || item.gitObjectType === 'tree') continue;
  const type = String(c.changeType || '');
  const rel = p.replace(/^\/+/, '');
  const oldText = type.includes('add') ? null : content(c.originalPath || p, base);
  const newText = type.includes('delete') ? null : content(p, head);
  if (oldText !== null) write(path.join(out, 'base', rel), oldText);
  if (newText !== null) write(path.join(out, 'head', rel), newText);
  files.push({ path: p, changeType: type });

  // git diff --no-index exits 1 when files differ; that's expected.
  const a = oldText === null ? '/dev/null' : `base/${rel}`;
  const b = newText === null ? '/dev/null' : `head/${rel}`;
  const r = spawnSync('git', ['diff', '--no-index', '--no-color', '--', a, b], { cwd: out, encoding: 'utf8', shell: false });
  if (r.status > 1 || r.error) throw new Error(`git diff failed for ${p}: ${(r.stderr || r.error?.message || '').trim()}`);
  const d = (r.stdout || '').split(`a/base/${rel}`).join(`a/${rel}`).split(`b/head/${rel}`).join(`b/${rel}`);
  for (const line of d.split('\n')) {
    if (line.startsWith('+') && !line.startsWith('+++')) additions++;
    else if (line.startsWith('-') && !line.startsWith('---')) deletions++;
  }
  diffs.push(d);
}

const meta = { head, base, iteration: last.id, files, stats: { files: files.length, additions, deletions } };
write(path.join(out, 'pr.diff'), diffs.join('\n'));
write(path.join(out, 'meta.json'), JSON.stringify(meta, null, 2));
console.log(JSON.stringify(meta, null, 2));
