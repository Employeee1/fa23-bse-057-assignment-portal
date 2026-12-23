// Opens a Cloudflare quick tunnel to Jenkins and points the repository's push webhook at
// <tunnel>/github-webhook/, so every push reaches the local Jenkins server.
const { spawn, execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const JENKINS_PORT = Number(process.env.JENKINS_PORT || 8080);
const root = path.join(__dirname, '..');

function findCloudflared() {
  const candidates = [
    process.env.CLOUDFLARED_PATH,
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'cloudflared', 'cloudflared.exe'),
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || 'cloudflared';
}

function repoSlug() {
  if (process.env.GITHUB_REPO) return process.env.GITHUB_REPO;
  const url = execSync('git remote get-url origin', { cwd: root }).toString().trim();
  const m = url.match(/github\.com[:/](.+?)(\.git)?$/);
  if (!m) throw new Error(`Cannot read GitHub repository from origin: ${url}`);
  return m[1];
}

function githubToken() {
  if (process.env.GH_TOKEN || process.env.GITHUB_TOKEN) return process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  try {
    const out = execSync('git credential fill', {
      cwd: root,
      input: 'protocol=https\nhost=github.com\n\n',
      stdio: ['pipe', 'pipe', 'ignore'],
    }).toString();
    return (out.match(/^password=(.*)$/m) || [])[1];
  } catch (e) {
    return undefined;
  }
}

async function pointWebhookAt(hookUrl) {
  const repo = repoSlug();
  const token = githubToken();
  if (!token) {
    console.log(`No GitHub token found. Add a push webhook to ${hookUrl} in ${repo} manually.`);
    return;
  }
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const base = `https://api.github.com/repos/${repo}/hooks`;
  const hooks = await (await fetch(base, { headers })).json();
  const existing = Array.isArray(hooks) && hooks.find((h) => h.config && /\/github-webhook\/$/.test(h.config.url || ''));
  const body = JSON.stringify({
    active: true,
    events: ['push'],
    config: { url: hookUrl, content_type: 'json', insecure_ssl: '0' },
  });
  const res = existing
    ? await fetch(`${base}/${existing.id}`, { method: 'PATCH', headers, body })
    : await fetch(base, { method: 'POST', headers, body: JSON.stringify({ name: 'web', ...JSON.parse(body) }) });
  if (!res.ok) throw new Error(`GitHub API answered ${res.status}: ${await res.text()}`);
  const hook = await res.json();
  console.log(`${existing ? 'Updated' : 'Created'} webhook ${hook.id} in ${repo} -> ${hookUrl}`);
}

let child;
let attempts = 0;

function startTunnel() {
  attempts++;
  console.log(`Starting Cloudflare quick tunnel to Jenkins (attempt ${attempts})...`);
  let published = false;
  child = spawn(findCloudflared(), ['tunnel', '--no-autoupdate', '--url', `http://localhost:${JENKINS_PORT}`], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  // cloudflared can hang while requesting a quick tunnel; restart it if no URL arrives in time.
  const current = child;
  const watchdog = setTimeout(() => {
    if (!published) {
      console.log('No tunnel URL after 45s, restarting cloudflared...');
      current.kill();
    }
  }, 45000);

  function onOutput(chunk) {
    const text = chunk.toString();
    const match = text.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/);
    if (match && !published) {
      published = true;
      clearTimeout(watchdog);
      console.log(`Tunnel open: ${match[0]} -> http://localhost:${JENKINS_PORT}`);
      pointWebhookAt(`${match[0]}/github-webhook/`).catch((e) => console.error(`Could not set webhook: ${e.message}`));
    }
    if (/ ERR |failed/i.test(text)) process.stderr.write(text);
  }
  child.stdout.on('data', onOutput);
  child.stderr.on('data', onOutput);
  child.on('error', (e) => {
    console.error(`Could not start cloudflared (${e.message}). Install it or set CLOUDFLARED_PATH.`);
    process.exit(1);
  });
  child.on('exit', (code) => {
    clearTimeout(watchdog);
    console.log(`cloudflared exited with code ${code}`);
    if (attempts < 30) setTimeout(startTunnel, 5000);
    else process.exit(code || 1);
  });
}

process.on('SIGINT', () => {
  attempts = Infinity;
  if (child) child.kill();
  process.exit(0);
});
startTunnel();
