// Opens a Cloudflare quick tunnel to the local receiver and stores its public URL in the
// repository's RECEIVER_URL Actions variable, so CI runs on GitHub-hosted runners can reach this computer.
const { spawn, execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.env.RECEIVER_PORT || 5050);
const root = path.join(__dirname, '..');

function findCloudflared() {
  const candidates = [
    process.env.CLOUDFLARED_PATH,
    path.join(root, 'tools', process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared'),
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

async function setRepoVariable(name, value) {
  const repo = repoSlug();
  const token = githubToken();
  if (!token) {
    console.log(`No GitHub token found. Set the Actions variable ${name}=${value} in ${repo} manually.`);
    return;
  }
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const base = `https://api.github.com/repos/${repo}/actions/variables`;
  let res = await fetch(`${base}/${name}`, { method: 'PATCH', headers, body: JSON.stringify({ name, value }) });
  if (res.status === 404) {
    res = await fetch(base, { method: 'POST', headers, body: JSON.stringify({ name, value }) });
  }
  if (!res.ok) throw new Error(`GitHub API answered ${res.status}: ${await res.text()}`);
  console.log(`Updated Actions variable ${name} in ${repo} -> ${value}`);
}

let child;
let attempts = 0;

function startTunnel() {
  attempts++;
  console.log(`Starting Cloudflare quick tunnel (attempt ${attempts})...`);
  let published = false;
  child = spawn(findCloudflared(), ['tunnel', '--no-autoupdate', '--url', `http://localhost:${PORT}`], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  function onOutput(chunk) {
    const text = chunk.toString();
    const match = text.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/);
    if (match && !published) {
      published = true;
      console.log(`Tunnel open: ${match[0]} -> http://localhost:${PORT}`);
      setRepoVariable('RECEIVER_URL', match[0]).catch((e) => console.error(`Could not update RECEIVER_URL: ${e.message}`));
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
    console.log(`cloudflared exited with code ${code}`);
    if (attempts < 5) {
      setTimeout(startTunnel, 5000);
    } else {
      process.exit(code || 1);
    }
  });
}

process.on('SIGINT', () => {
  attempts = Infinity;
  if (child) child.kill();
  process.exit(0);
});
startTunnel();
