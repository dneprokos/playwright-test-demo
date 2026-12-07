#!/usr/bin/env node
/**
 * Scans the parent playwright-test-demo repository and produces
 * src/data/inventory.json — the "real" half of the world's hybrid data model.
 *
 * Collected:
 *  - every Playwright test (title, describe block, file, project, category)
 *  - historical results from all allure-results folders (status, duration, runs)
 *  - page-object inventory + which page objects are exercised by tests (coverage)
 *  - CI pipeline stages from .github/workflows/*.yml
 *  - browsers / Playwright config projects and external services the tests touch
 *
 * Never reads .env files.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const worldDir = path.resolve(here, '..');
const repoRoot = path.resolve(worldDir, '..');
const outFile = path.join(worldDir, 'src', 'data', 'inventory.json');

const IGNORE_DIRS = new Set(['node_modules', '.git', 'world', 'allure-report', 'playwright-report', 'dist']);

function walk(dir, filter, acc = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const e of entries) {
    if (IGNORE_DIRS.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, filter, acc);
    else if (filter(full)) acc.push(full);
  }
  return acc;
}

const rel = (p) => path.relative(repoRoot, p).split(path.sep).join('/');
const read = (p) => {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch {
    return '';
  }
};

// ---------------------------------------------------------------- projects
const projectDirs = fs
  .readdirSync(repoRoot, { withFileTypes: true })
  .filter((e) => e.isDirectory() && e.name.startsWith('_project-'))
  .map((e) => e.name);

const prettyProject = (dir) =>
  dir
    .replace(/^_project-/, '')
    .split('-')
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');

const projects = projectDirs.map((dir) => {
  const cfg = read(path.join(repoRoot, dir, 'playwright.config.ts'));
  const names = [...cfg.matchAll(/name:\s*['"`]([^'"`]+)['"`]/g)].map((m) => m[1]);
  const workers = cfg.match(/workers:\s*(?:process\.env\.CI\s*\?\s*\d+\s*:\s*)?(\d+)/);
  return {
    id: dir,
    name: prettyProject(dir),
    dir,
    configProjects: [...new Set(names)],
    workers: workers ? Number(workers[1]) : null,
  };
});

// ---------------------------------------------------------------- tests
const isTestFile = (f) => /\.(tests?|spec)\.ts$|[\\/]tests[\\/].*\.ts$/.test(f) && !/[\\/]pages[\\/]/.test(f);
const testFiles = projectDirs.flatMap((d) => walk(path.join(repoRoot, d), isTestFile));

const TEST_RE = /\btest(?:\.(only|skip|fixme|fail|slow))?\(\s*(['"`])((?:\\.|(?!\2)[\s\S])*?)\2/g;
const DESCRIBE_RE = /\btest\.describe(?:\.(?:parallel|serial|only|skip|configure))?\(\s*(['"`])((?:\\.|(?!\1)[\s\S])*?)\1/g;

function categorize(file, content) {
  const f = file.toLowerCase();
  if (/rest-api|api_examples|[\\/]api[\\/]|-api[.-]/.test(f)) return 'api';
  if (/intercept|sql|mock/.test(f)) return 'integration';
  if (/login|end-to-end|categories|multiple-windows|basic-auth|entry-add|e2e/.test(f)) return 'e2e';
  if (/\brequest\.(get|post|put|delete|patch)\(/.test(content) && !/\bpage\b/.test(content)) return 'api';
  return 'ui';
}

function tagsFor(file, title, mod) {
  const t = [];
  const s = (file + ' ' + title).toLowerCase();
  if (/screenshot|visual/.test(s)) t.push('visual');
  if (/intercept/.test(s)) t.push('network-mock');
  if (/faker/.test(s)) t.push('generated-data');
  if (/api/.test(s)) t.push('http');
  if (/iframe|frame|shadow/.test(s)) t.push('dom-advanced');
  if (mod) t.push(mod);
  return t;
}

const tests = [];
for (const file of testFiles) {
  const content = read(file);
  if (!content.trim()) continue;
  const project = projectDirs.find((d) => rel(file).startsWith(d + '/'));
  const describes = [...content.matchAll(DESCRIBE_RE)].map((m) => ({ idx: m.index, title: m[2] }));
  const category = categorize(rel(file), content);
  for (const m of content.matchAll(TEST_RE)) {
    const title = m[3].replace(/\s+/g, ' ').trim();
    const describe = describes.filter((d) => d.idx < m.index).pop()?.title ?? null;
    const relFile = rel(file);
    tests.push({
      id: `${relFile}::${describe ?? ''}::${title}`,
      title,
      describe,
      file: relFile,
      project,
      category,
      modifier: m[1] ?? null,
      tags: tagsFor(relFile, title, m[1]),
      line: content.slice(0, m.index).split('\n').length,
    });
  }
}

// ---------------------------------------------------------------- allure results
const allureDirs = [path.join(repoRoot, 'allure-results'), ...projectDirs.map((d) => path.join(repoRoot, d, 'allure-results'))].filter((d) =>
  fs.existsSync(d),
);

const resultsByKey = new Map(); // key: basename(file)::title
let totalResults = 0;
const statusTotals = { passed: 0, failed: 0, broken: 0, skipped: 0 };
const runDays = new Map();
for (const dir of allureDirs) {
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('-result.json')) continue;
    let r;
    try {
      r = JSON.parse(read(path.join(dir, f)));
    } catch {
      continue;
    }
    if (!r?.name || !r.fullName) continue;
    totalResults++;
    const status = r.status in statusTotals ? r.status : 'broken';
    statusTotals[status]++;
    const filePart = r.fullName.split('#')[0];
    const key = `${path.basename(filePart)}::${r.name.trim()}`;
    const agg = resultsByKey.get(key) ?? { runs: 0, passed: 0, failed: 0, skipped: 0, durations: [], last: null, lastStop: 0, history: [] };
    agg.runs++;
    if (status === 'passed') agg.passed++;
    else if (status === 'skipped') agg.skipped++;
    else agg.failed++;
    if (r.start && r.stop) agg.durations.push(r.stop - r.start);
    agg.history.push({ t: r.stop ?? 0, s: status });
    if ((r.stop ?? 0) >= agg.lastStop) {
      agg.lastStop = r.stop ?? 0;
      agg.last = status;
      agg.lastMessage = r.statusDetails?.message?.split('\n')[0]?.slice(0, 200) ?? null;
    }
    resultsByKey.set(key, agg);
    if (r.stop) {
      const day = new Date(r.stop).toISOString().slice(0, 10);
      const d = runDays.get(day) ?? { day, passed: 0, failed: 0, total: 0, durationMs: 0 };
      d.total++;
      d.durationMs += (r.stop ?? 0) - (r.start ?? r.stop ?? 0);
      if (status === 'passed') d.passed++;
      else if (status !== 'skipped') d.failed++;
      runDays.set(day, d);
    }
  }
}

let matched = 0;
for (const t of tests) {
  const agg = resultsByKey.get(`${path.basename(t.file)}::${t.title}`);
  if (agg) {
    matched++;
    const avg = agg.durations.length ? agg.durations.reduce((a, b) => a + b, 0) / agg.durations.length : null;
    const hist = agg.history.sort((a, b) => a.t - b.t).map((h) => h.s);
    // flakiness = how often the outcome flips between consecutive runs
    let flips = 0;
    for (let i = 1; i < hist.length; i++) if ((hist[i] === 'passed') !== (hist[i - 1] === 'passed')) flips++;
    t.results = {
      runs: agg.runs,
      passed: agg.passed,
      failed: agg.failed,
      skipped: agg.skipped,
      avgDurationMs: avg ? Math.round(avg) : null,
      lastStatus: agg.last,
      lastMessage: agg.lastMessage ?? null,
      flakiness: hist.length > 1 ? +(flips / (hist.length - 1)).toFixed(3) : 0,
      recent: hist.slice(-12),
    };
  } else {
    t.results = null;
  }
}

// ---------------------------------------------------------------- page-object coverage
const pageFiles = projectDirs.flatMap((d) =>
  walk(path.join(repoRoot, d, 'pages'), (f) => f.endsWith('.ts') && !/enum|constants|model/i.test(path.basename(f))),
);
const allTestContent = testFiles.map(read).join('\n');
const fixtureFiles = projectDirs.flatMap((d) => walk(path.join(repoRoot, d), (f) => /fixture-exten(t|s)ion\.ts$/.test(f)));
const fixtureMap = new Map(); // className -> fixtureName
for (const ff of fixtureFiles) {
  const c = read(ff);
  for (const m of c.matchAll(/(\w+)\s*:\s*async\s*\([^)]*\)\s*=>\s*\{?[\s\S]{0,240}?new\s+(\w+)\s*\(/g)) fixtureMap.set(m[2], m[1]);
}
const pageObjects = pageFiles.map((f) => {
  const c = read(f);
  const cls = c.match(/export\s+(?:default\s+)?class\s+(\w+)/)?.[1] ?? path.basename(f, '.ts');
  return { file: rel(f), className: cls, kind: /fragment/i.test(f) ? 'fragment' : 'page', content: c };
});
const directlyCovered = (po) => {
  const word = new RegExp(`\\b${po.className}\\b`);
  if (word.test(allTestContent)) return true;
  const fx = fixtureMap.get(po.className);
  return !!fx && new RegExp(`\\b${fx}\\b`).test(allTestContent);
};
const covered = new Set(pageObjects.filter(directlyCovered).map((p) => p.className));
// fragments/sub-pages reachable from a covered page are covered too
for (let pass = 0; pass < 3; pass++) {
  for (const po of pageObjects) {
    if (covered.has(po.className)) continue;
    if (pageObjects.some((o) => covered.has(o.className) && o.className !== po.className && new RegExp(`\\b${po.className}\\b`).test(o.content)))
      covered.add(po.className);
  }
}
const pageObjectsOut = pageObjects.map(({ content: _c, ...p }) => ({ ...p, covered: covered.has(p.className) }));

// ---------------------------------------------------------------- pipeline
const wfDir = path.join(repoRoot, '.github', 'workflows');
const workflows = fs.existsSync(wfDir)
  ? fs
      .readdirSync(wfDir)
      .filter((f) => /\.ya?ml$/.test(f))
      .map((f) => {
        const y = read(path.join(wfDir, f));
        const name = y.match(/^name:\s*(.+)$/m)?.[1]?.trim() ?? f;
        const steps = [];
        const stepRe = /^\s*-\s+(name|uses):\s*(.+)$/gm;
        let lastWasName = false;
        for (const m of y.matchAll(stepRe)) {
          if (m[1] === 'name') {
            steps.push(m[2].trim());
            lastWasName = true;
          } else {
            const v = m[2].trim();
            if (!lastWasName) steps.push(v.includes('checkout') ? 'Checkout' : v.split('@')[0]);
            lastWasName = false;
          }
        }
        const branches = y.match(/branches:\s*\[([^\]]+)\]/)?.[1]?.split(',').map((s) => s.trim()) ?? [];
        const triggers = [...y.matchAll(/^\s{2}(push|pull_request|schedule|workflow_dispatch):/gm)].map((m) => m[1]);
        const node = y.match(/node-version:\s*\[([^\]]+)\]/)?.[1]?.trim() ?? null;
        return { file: `.github/workflows/${f}`, name, steps, branches, triggers, node };
      })
  : [];

// ---------------------------------------------------------------- services & infra
const codeFiles = walk(repoRoot, (f) => f.endsWith('.ts') && !f.endsWith('.d.ts'));
const hostCounts = new Map();
for (const f of codeFiles) {
  for (const m of read(f).matchAll(/https?:\/\/([a-zA-Z0-9.-]+\.[a-z]{2,})/g)) {
    const host = m[1].replace(/^www\./, '');
    if (/example\.com|github\.com|frank|jdoe|jsmith|timconway/.test(host)) continue;
    hostCounts.set(host, (hostCounts.get(host) ?? 0) + 1);
  }
}
const services = [...hostCounts.entries()].sort((a, b) => b[1] - a[1]).map(([host, refs]) => ({ host, refs }));
const usesSql = fs.existsSync(path.join(repoRoot, 'services-sql'));
const usesDocker = fs.readdirSync(repoRoot).some((f) => /docker/i.test(f));
const apiFacades = walk(path.join(repoRoot, 'services-rest-api'), (f) => f.endsWith('.ts')).map(rel);
const frameworkFiles = walk(path.join(repoRoot, 'framework'), (f) => f.endsWith('.ts')).map(rel);

// ---------------------------------------------------------------- git
const git = (cmd) => {
  try {
    return execSync(`git ${cmd}`, { cwd: repoRoot, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return null;
  }
};
const commits = (git('log -n 15 --pretty=format:%h%x09%ad%x09%s --date=short') ?? '')
  .split('\n')
  .filter(Boolean)
  .map((l) => {
    const [hash, date, ...msg] = l.split('\t');
    return { hash, date, message: msg.join('\t') };
  });

const pkg = JSON.parse(read(path.join(repoRoot, 'package.json')) || '{}');
const out = {
  generatedAt: new Date().toISOString(),
  repo: {
    name: pkg.name ?? path.basename(repoRoot),
    branch: git('rev-parse --abbrev-ref HEAD'),
    commit: git('rev-parse --short HEAD'),
    playwrightVersion: pkg.devDependencies?.['@playwright/test'] ?? null,
    commits,
  },
  projects,
  tests,
  pageObjects: pageObjectsOut,
  workflows,
  services,
  infra: { sql: usesSql, docker: usesDocker, apiFacades, frameworkFiles },
  results: {
    sources: allureDirs.map(rel),
    totalResults,
    matchedTests: matched,
    statusTotals,
    byDay: [...runDays.values()].sort((a, b) => a.day.localeCompare(b.day)),
  },
};

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(out, null, 2));
const byCat = tests.reduce((a, t) => ((a[t.category] = (a[t.category] ?? 0) + 1), a), {});
console.log(
  `[scan] ${tests.length} tests (${Object.entries(byCat)
    .map(([k, v]) => `${k}:${v}`)
    .join(' ')}), ${totalResults} allure results, ${matched} tests with history, ` +
    `${covered.size}/${pageObjects.length} page objects covered, ${workflows.length} workflow(s) -> ${rel(outFile)}`,
);
