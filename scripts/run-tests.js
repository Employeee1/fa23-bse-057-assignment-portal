// Runs the test suite, prints results, and writes reports/test-report.json and reports/junit.xml.
// Exits with code 1 when any test fails so the CI test stage fails.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync, execSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const reportsDir = path.join(root, 'reports');
const rawFile = path.join(reportsDir, 'raw-results.json');
const reportFile = path.join(reportsDir, 'test-report.json');
const junitFile = path.join(reportsDir, 'junit.xml');

const files = fs.readdirSync(path.join(root, 'test'))
  .filter((f) => f.endsWith('.test.js'))
  .map((f) => path.join('test', f));

fs.mkdirSync(reportsDir, { recursive: true });
fs.rmSync(rawFile, { force: true });

const result = spawnSync(process.execPath, [
  '--disable-warning=MaxListenersExceededWarning',
  '--test',
  '--test-reporter=spec', '--test-reporter-destination=stdout',
  '--test-reporter=./scripts/json-reporter.mjs', `--test-reporter-destination=${path.relative(root, rawFile)}`,
  '--test-reporter=junit', `--test-reporter-destination=${path.relative(root, junitFile)}`,
  ...files,
], { cwd: root, stdio: 'inherit' });

let tests = [];
try {
  tests = JSON.parse(fs.readFileSync(rawFile, 'utf8'));
} catch (e) {
  tests = [{ name: 'Test runner', file: null, result: 'failed', durationMs: 0, failureMessage: `Could not read test results: ${e.message}` }];
}
for (const t of tests) {
  if (t.file) t.file = path.relative(root, t.file).replace(/\\/g, '/');
}

const passed = tests.filter((t) => t.result === 'passed').length;
const failed = tests.filter((t) => t.result === 'failed').length;
const ok = result.status === 0 && failed === 0 && tests.length > 0;
const env = process.env;

const report = {
  repository: env.GITHUB_REPOSITORY || path.basename(root),
  branch: env.GITHUB_REF_NAME || git('rev-parse --abbrev-ref HEAD'),
  commitSha: env.GITHUB_SHA || git('rev-parse HEAD'),
  commitMessage: git('log -1 --pretty=%s'),
  pipelineRunId: env.GITHUB_RUN_ID || 'local',
  pipelineRunNumber: env.GITHUB_RUN_NUMBER || null,
  pipelineRunAttempt: env.GITHUB_RUN_ATTEMPT || null,
  pipelineRunUrl: env.GITHUB_RUN_ID
    ? `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`
    : null,
  triggeredBy: env.GITHUB_ACTOR || null,
  executedAt: new Date().toISOString(),
  nodeVersion: process.version,
  summary: {
    total: tests.length,
    passed,
    failed,
    skipped: tests.length - passed - failed,
    status: ok ? 'PASSED' : 'FAILED',
  },
  tests,
};

fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
fs.rmSync(rawFile, { force: true });
console.log(`\nReport written to reports/test-report.json: ${report.summary.status} (${passed}/${tests.length} passed)`);
process.exit(ok ? 0 : 1);

function git(args) {
  try {
    return execSync(`git ${args}`, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch (e) {
    return null;
  }
}
