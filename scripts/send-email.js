// Emails the test report. Configuration comes from environment variables (CI secrets/variables).
const fs = require('node:fs');
const path = require('node:path');
const nodemailer = require('nodemailer');

const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_TO, MAIL_FROM } = process.env;
const reportFile = path.join(__dirname, '..', 'reports', 'test-report.json');

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

async function main() {
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !MAIL_TO) {
    console.log('::notice::Email report skipped: set SMTP_HOST, SMTP_USER, SMTP_PASS secrets and REPORT_EMAIL_TO variable to enable it.');
    return;
  }
  const report = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
  const s = report.summary;
  const sha = String(report.commitSha).slice(0, 7);
  const subject = `[${s.status}] ${report.repository}@${report.branch} ${sha}: ${s.passed}/${s.total} tests passed`;

  const rows = report.tests.map((t) => `
      <tr>
        <td>${escapeHtml(t.name)}</td>
        <td style="color:${t.result === 'passed' ? '#146c2e' : '#b42318'};font-weight:bold">${escapeHtml(t.result.toUpperCase())}</td>
        <td><pre style="margin:0;white-space:pre-wrap">${escapeHtml(t.failureMessage || '')}</pre></td>
      </tr>`).join('');

  const html = `
    <h2>Test report: ${escapeHtml(s.status)}</h2>
    <p>
      <b>Repository:</b> ${escapeHtml(report.repository)}<br>
      <b>Branch:</b> ${escapeHtml(report.branch)}<br>
      <b>Commit:</b> ${escapeHtml(report.commitSha)}<br>
      <b>Pipeline run:</b> ${report.pipelineRunUrl ? `<a href="${escapeHtml(report.pipelineRunUrl)}">${escapeHtml(report.pipelineRunId)}</a>` : escapeHtml(report.pipelineRunId)}<br>
      <b>Executed at:</b> ${escapeHtml(report.executedAt)}
    </p>
    <p><b>Total:</b> ${s.total} &nbsp; <b>Passed:</b> ${s.passed} &nbsp; <b>Failed:</b> ${s.failed}</p>
    <table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse">
      <tr><th>Test</th><th>Result</th><th>Failure message</th></tr>${rows}
    </table>`;

  const text = [
    `Overall result: ${s.status}`,
    `Repository: ${report.repository}  Branch: ${report.branch}`,
    `Commit: ${report.commitSha}`,
    `Pipeline run: ${report.pipelineRunId} ${report.pipelineRunUrl || ''}`,
    `Total: ${s.total}  Passed: ${s.passed}  Failed: ${s.failed}`,
    '',
    ...report.tests.map((t) => `${t.result.toUpperCase()}  ${t.name}${t.failureMessage ? ` - ${t.failureMessage.trim()}` : ''}`),
  ].join('\n');

  const port = Number(SMTP_PORT || 465);
  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });

  const info = await transporter.sendMail({
    from: MAIL_FROM || SMTP_USER,
    to: MAIL_TO,
    subject,
    text,
    html,
    attachments: [{ filename: 'test-report.json', path: reportFile }],
  });
  console.log(`Email report sent to ${MAIL_TO}: ${info.messageId}`);
}

main().catch((e) => {
  console.error(`::error::Failed to send email report: ${e.message}`);
  process.exit(1);
});
