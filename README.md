# Assignment Submission Portal

A simple portal where students submit their name, registration number, assignment title, and a submission URL. Valid submissions are saved and listed on the page.

The portal runs in Docker. Jenkins builds, tests, and deploys it on every push to this repository.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | Port the portal listens on |
| `HOST` | `0.0.0.0` | Address the portal listens on (`0.0.0.0` makes it reachable from outside a container) |
| `DATA_DIR` | `./data` (`/app/data` in the image) | Directory that holds `submissions.json`, the portal's only data |

The tests start the portal with a new temporary data directory for every test and delete it afterwards, so they never touch `DATA_DIR`.

`GET /health` returns `{"status":"ok"}` while the portal is running.

## Tests

| Test case | Expected result |
|---|---|
| Complete details and a valid submission URL | Saved and shown in the submission list |
| Missing registration number | Rejected with a validation message |
| Invalid submission URL | Rejected and not saved |
| Missing fields | All four missing fields are reported |
| Non-http URL scheme (`ftp://`) | Rejected and not saved |

`npm test` writes `reports/test-report.json` and a JUnit report, `reports/junit.xml`. It exits with code 1 if any test fails.

## Method 1: Dockerfile and docker run

```bash
# Build the image
docker build -t assignment-portal:latest .

# Start the portal with a published port and a named volume on the data directory
docker volume create portal-docker-data
docker run -d --name portal-docker -p 3001:3000 -v portal-docker-data:/app/data assignment-portal:latest
# Open http://localhost:3001

# Run the tests in a container made from the same image
docker run --rm assignment-portal:latest npm test
```

To check persistence:

1. Save a submission.
2. Remove the container with `docker rm -f portal-docker`.
3. Start a new container from the same image and volume:

   ```bash
   docker run -d --name portal-docker-2 -p 3001:3000 -v portal-docker-data:/app/data assignment-portal:latest
   ```

4. The submission is still listed.

## Method 2: Docker Compose

`compose.yaml` defines two services:

- `portal`: built from the `Dockerfile`, published on port 3000, with the named volume `portal-data` mounted on `/app/data`, and a healthcheck
- `test`: runs the automated tests in a container from the same image

```bash
# Build the image and start the portal
docker compose up -d --build
# Open http://localhost:3000

# Run the tests in a container
docker compose run --rm test

# Stop and remove the containers. The portal-data volume is kept.
docker compose down

# Start again. Saved submissions are still there.
docker compose up -d
```

`docker compose down -v` also deletes the named volumes declared in `compose.yaml`. It removes `portal-data`, so every saved submission is lost, and the next `docker compose up -d` starts with an empty portal.

Check the volume with:

```bash
docker volume ls --filter name=portal-data
docker volume inspect portal-data
```

## Jenkins pipeline

`Jenkinsfile` stages, in order:

| Stage | What it does |
|---|---|
| Docker Versions | Prints `docker version` and `docker compose version` |
| Build | `docker build`, tagged `assignment-portal:<short commit SHA>` and `assignment-portal:build-<build number>` |
| Test with Docker | `docker run` of the tests in a container from that image |
| Test with Compose | `docker compose run` of the `test` service with the same image |
| Deploy | Runs only if both test stages pass. Starts or updates the portal with `docker compose up -d` on the `portal-data` volume. |
| Push to Docker Hub | Logs in with the Jenkins credential `dockerhub` and pushes `<user>/assignment-portal:<full commit SHA>` |
| Health Check | Waits for the container healthcheck to report `healthy`, then sends HTTP requests to the portal. Fails the build if either check fails. |

A failing test fails its stage, so the later stages are skipped and the running portal and its data stay unchanged. After every run, passing or failing, both test stages:

- copy their JUnit XML into `test-results/`
- remove their test containers

Jenkins then publishes the JUnit results.

### Start Jenkins

Jenkins runs in Docker from `jenkins/`. Its image contains the Docker CLI and the Compose plugin, and it uses the host's Docker engine through `/var/run/docker.sock`. Configuration as Code (`jenkins/casc.yaml`) creates:

- the admin user
- the `dockerhub` credential, stored in the Jenkins credentials store
- the `assignment-portal` Pipeline job, which reads its pipeline from the `Jenkinsfile` in this repository (Pipeline script from SCM) and has the GitHub push trigger enabled

```bash
cp jenkins/.env.example jenkins/.env      # fill in the admin password and Docker Hub token
docker compose -f jenkins/compose.yaml up -d --build
# Open http://localhost:8080 and sign in as admin
```

`jenkins/.env` is ignored by git, so no credentials are stored in the repository.

### GitHub webhook

GitHub cannot reach `localhost`, so the webhook goes through a Cloudflare quick tunnel:

```bash
npm run jenkins:tunnel
```

This opens a tunnel to `http://localhost:8080`. It then creates the repository's push webhook, or updates it if it already exists, to point at `<tunnel URL>/github-webhook/`. It uses `GH_TOKEN` or your stored git credentials for GitHub. Keep it running, because every push now starts a Jenkins build automatically.

## Lab midterm (GitHub Actions)

The midterm workflow `.github/workflows/ci.yml` and the report receiver (`npm run receiver`, `npm run tunnel`) are still in the repository. See the commit history for their setup.
