// Local HTTP receiver: accepts test reports from the CI pipeline and saves them as test-report.json.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.env.RECEIVER_PORT || 5050);
const TOKEN = process.env.RECEIVER_TOKEN || '';
const OUT_DIR = path.resolve(process.env.REPORT_DIR || path.join(__dirname, '..', 'received-reports'));
const REPORT_FILE = path.join(OUT_DIR, 'test-report.json');
const HISTORY_DIR = path.join(OUT_DIR, 'history');
const MAX_BYTES = 1024 * 1024;

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function isValidReport(r) {
  return r && typeof r === 'object'
    && typeof r.repository === 'string'
    && typeof r.commitSha === 'string'
    && r.summary && typeof r.summary.total === 'number'
    && Array.isArray(r.tests);
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    return send(res, 200, { status: 'ok' });
  }
  if (req.method === 'GET' && req.url === '/report') {
    if (!fs.existsSync(REPORT_FILE)) return send(res, 404, { error: 'No report received yet' });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return fs.createReadStream(REPORT_FILE).pipe(res);
  }
  if (req.method !== 'POST' || req.url !== '/report') {
    return send(res, 404, { error: 'Not found' });
  }
  if (TOKEN && req.headers['x-report-token'] !== TOKEN) {
    return send(res, 401, { error: 'Invalid or missing X-Report-Token' });
  }

  let size = 0;
  const chunks = [];
  req.on('data', (chunk) => {
    size += chunk.length;
    if (size > MAX_BYTES) {
      send(res, 413, { error: 'Report too large' });
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', () => {
    if (res.writableEnded) return;
    let report;
    try {
      report = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch (e) {
      return send(res, 400, { error: 'Body is not valid JSON' });
    }
    if (!isValidReport(report)) {
      return send(res, 400, { error: 'Body is not a test report' });
    }

    report.receivedAt = new Date().toISOString();
    const json = JSON.stringify(report, null, 2);
    fs.mkdirSync(HISTORY_DIR, { recursive: true });
    fs.writeFileSync(REPORT_FILE, json);
    const stamp = report.receivedAt.replace(/[:.]/g, '-');
    const historyName = `${stamp}_run-${report.pipelineRunId}_${String(report.commitSha).slice(0, 7)}_${report.summary.status}.json`;
    fs.writeFileSync(path.join(HISTORY_DIR, historyName), json);

    const s = report.summary;
    console.log(`[${report.receivedAt}] ${report.repository}@${report.branch} ${String(report.commitSha).slice(0, 7)} run ${report.pipelineRunId}: ${s.status} (${s.passed}/${s.total} passed, ${s.failed} failed)`);
    for (const t of report.tests) {
      console.log(`   ${t.result === 'passed' ? 'PASS' : t.result === 'failed' ? 'FAIL' : 'SKIP'}  ${t.name}${t.failureMessage ? ` -> ${t.failureMessage.split('\n').filter(Boolean).join(' ')}` : ''}`);
    }
    console.log(`   saved to ${REPORT_FILE}`);
    send(res, 200, { message: 'Report saved', file: 'test-report.json', status: s.status });
  });
});

server.listen(PORT, () => {
  console.log(`Report receiver listening on http://localhost:${PORT}  (POST /report)`);
  console.log(`Reports are saved to ${REPORT_FILE}`);
  if (!TOKEN) console.log('Warning: RECEIVER_TOKEN is not set, so any client can post reports.');
});
