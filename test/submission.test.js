const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');

// Every test gets its own temporary data directory, never the portal's real DATA_DIR.
let server;
let baseUrl;
let dataDir;

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'portal-test-'));
  server = createApp({ dataDir }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterEach(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const validSubmission = {
  name: 'Ali Khan',
  regNo: 'FA23-BSE-057',
  title: 'Lab Midterm',
  url: 'https://github.com/ali/assignment',
};

function submit(body) {
  return fetch(`${baseUrl}/api/submissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function listSubmissions() {
  const res = await fetch(`${baseUrl}/api/submissions`);
  assert.equal(res.status, 200);
  return res.json();
}

test('Complete details and a valid submission URL are saved and listed', async () => {
  const res = await submit(validSubmission);
  assert.equal(res.status, 201);

  const list = await listSubmissions();
  assert.equal(list.length, 1);
  assert.equal(list[0].name, validSubmission.name);
  assert.equal(list[0].regNo, validSubmission.regNo);
  assert.equal(list[0].title, validSubmission.title);
  assert.equal(list[0].url, validSubmission.url);
});

test('Missing registration number is rejected with a validation message', async () => {
  const res = await submit({ ...validSubmission, regNo: '' });
  assert.equal(res.status, 400);

  const body = await res.json();
  assert.ok(body.errors.includes('Registration number is required.'), `unexpected errors: ${JSON.stringify(body.errors)}`);
  assert.equal((await listSubmissions()).length, 0);
});

test('Invalid submission URL is rejected and not saved', async () => {
  const res = await submit({ ...validSubmission, url: 'not-a-valid-url' });
  assert.equal(res.status, 400);

  const body = await res.json();
  assert.ok(body.errors.includes('Submission URL must be a valid http(s) URL.'), `unexpected errors: ${JSON.stringify(body.errors)}`);
  assert.equal((await listSubmissions()).length, 0);
});

test('Missing fields are all reported', async () => {
  const res = await submit({});
  assert.equal(res.status, 400);

  const body = await res.json();
  assert.equal(body.errors.length, 4);
});

test('Non-http URL scheme is rejected', async () => {
  const res = await submit({ ...validSubmission, url: 'ftp://example.com/file.zip' });
  assert.equal(res.status, 400);
  assert.equal((await listSubmissions()).length, 0);
});
