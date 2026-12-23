# Assignment Submission Portal

A simple portal where students submit their name, registration number, assignment title, and a submission URL. Valid submissions are saved to `data/submissions.json` and listed on the page. Every push runs the automated tests on GitHub Actions. The test report is sent to a receiver on the instructor's computer, which saves it as `test-report.json`.

## Requirements

- Node.js 22.9 or newer
- [cloudflared](https://github.com/cloudflare/cloudflared/releases), only for the receiver tunnel

```bash
npm install
```

## Run the application

```bash
npm start
```

Open http://localhost:3000. Set `PORT` to use a different port.

## Run the tests

```bash
npm test
```

This runs the tests in `test/` and prints the results. It also writes `reports/test-report.json` and exits with code 1 if any test fails.

| Test case | Expected result |
|---|---|
| Complete details and a valid submission URL | Saved and shown in the submission list |
| Missing registration number | Rejected with a validation message |
| Invalid submission URL | Rejected and not saved |
| Missing fields | All four missing fields are reported |
| Non-http URL scheme (`ftp://`) | Rejected and not saved |

## Start the report receiver

The receiver needs two terminals, and both must stay open while pipelines run.

First create a `.env` file in the project root (it is gitignored). Its value must match the `RECEIVER_TOKEN` secret.

```
RECEIVER_TOKEN=<same value as the RECEIVER_TOKEN secret>
```

```bash
# Terminal 1: local HTTP receiver on http://localhost:5050
npm run receiver

# Terminal 2: public tunnel to the receiver
npm run tunnel
```

`npm run tunnel` starts a Cloudflare quick tunnel. It writes the tunnel's public URL into the repository's `RECEIVER_URL` Actions variable, using `GH_TOKEN` or your stored git credentials for GitHub. If neither is available, set that variable yourself to the printed URL.

Each pipeline run sends its report to `POST /report`, which:

- saves it as `received-reports/test-report.json`, replacing the previous report
- keeps a copy of every report in `received-reports/history/`

`GET /report` returns the latest report.

The report contains:

- repository, branch, commit SHA, pipeline run ID, number and URL, and execution timestamp
- every test's name, result, and failure message
- total, passed, and failed counts, and the overall status

## CI/CD pipeline (`.github/workflows/ci.yml`)

On every push, the **Test** job:

1. installs dependencies and runs `npm test`. A failing test fails this job.
2. always sends the report to the receiver and emails it, whether the tests passed or failed.
3. uploads the report as a run artifact.

The **Deploy to GitHub Pages** job runs only for pushes to `main`, and only if the Test job passed. When tests fail it is skipped, so the published site stays as it was. The published site is the static frontend in `public/`. GitHub Pages cannot run the backend, so this demo stores submissions in the browser's local storage.

### Repository settings

| Name | Kind | Purpose |
|---|---|---|
| `RECEIVER_URL` | variable | Tunnel URL of the receiver. `npm run tunnel` sets it. |
| `RECEIVER_TOKEN` | secret | Shared token that the receiver checks (`X-Report-Token` header) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | secrets | SMTP account for the email report. For Gmail, use `smtp.gmail.com`, port `465`, and an app password. |
| `REPORT_EMAIL_TO` | variable | Address that receives the email report |
| `REPORT_EMAIL_FROM` | variable | Optional sender address |

The email step is skipped until the SMTP secrets and `REPORT_EMAIL_TO` are set.
