// Sends reports/test-report.json to the local receiver (through the tunnel URL in RECEIVER_URL).
const fs = require('node:fs');
const path = require('node:path');

const reportFile = path.join(__dirname, '..', 'reports', 'test-report.json');
const baseUrl = (process.env.RECEIVER_URL || '').replace(/\/+$/, '');
const token = process.env.RECEIVER_TOKEN || '';

async function main() {
  if (!baseUrl) {
    console.error('::error::RECEIVER_URL is not set; cannot deliver the report.');
    process.exit(1);
  }
  if (!fs.existsSync(reportFile)) {
    console.error('::error::reports/test-report.json was not produced by the test stage.');
    process.exit(1);
  }
  const body = fs.readFileSync(reportFile, 'utf8');
  const url = `${baseUrl}/report`;

  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Report-Token': token },
        body,
        signal: AbortSignal.timeout(15000),
      });
      const text = await res.text();
      if (res.ok) {
        console.log(`Report delivered to receiver (HTTP ${res.status}): ${text}`);
        return;
      }
      console.warn(`Attempt ${attempt}: receiver answered HTTP ${res.status}: ${text}`);
      if (res.status === 401 || res.status === 400) break;
    } catch (e) {
      console.warn(`Attempt ${attempt}: ${e.message}`);
    }
    await new Promise((r) => setTimeout(r, attempt * 3000));
  }
  console.error('::error::Could not deliver the test report to the local receiver.');
  process.exit(1);
}

main();
