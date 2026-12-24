# Smart CI/CD Deployment and Monitoring System Using GitHub Actions

A complete, real-world web-based CI/CD deployment, monitoring, version tracking, and rollback management system built using **HTML, CSS, JavaScript, Git, GitHub, GitHub Actions (YAML), and GitHub Pages**.

---

## 1. Project Introduction

Modern software delivery requires automated pipelines that validate code, run tests, verify builds, deploy reliably, and recover quickly when regressions occur. **Smart CI/CD Deployment and Monitoring System Using GitHub Actions** is a B.Tech Computer Science academic project implemented as a genuine working DevOps platform without external backend servers, databases, or paid cloud services.

---

## 2. Problem Statement

Manual software deployment is slow, error-prone, and lacks visibility:
- Developers forget to run validation or tests before publishing updates.
- Broken HTML/CSS/JavaScript changes can overwrite a working live website.
- Teams lack a centralized dashboard to view deployment history, build/test outcomes, and active commit versions.
- Recovering from a bad release manually requires checking out old commits and re-uploading files by hand.

---

## 3. Objectives

1. Automate source checkout, file validation, unit testing, and build packaging on every push to `main`.
2. Enforce an automated **Decision Gate** that blocks deployment whenever any validation or test check fails.
3. Deploy verified builds automatically to **GitHub Pages** using official GitHub Actions workflows.
4. Monitor real workflow runs, job steps, error details, and commit SHAs in a professional web dashboard via the **GitHub REST API**.
5. Provide a genuine, verified **Rollback Mechanism** using `workflow_dispatch` to redeploy previously successful versions.

---

## 4. Proposed Solution

The system combines two synchronized layers:
- **Automation Layer (`.github/workflows/`)**:
  - `ci-cd.yml`: Executes a 5-stage pipeline (Source Code Management -> Continuous Integration -> Decision Gate -> Continuous Deployment -> Monitoring Summary).
  - `rollback.yml`: Accepts a target Git commit SHA via `workflow_dispatch`, verifies the commit exists and had a prior successful CI/CD run, rebuilds that exact commit, redeploys it to GitHub Pages, and records an audit report.
- **Monitoring Dashboard (`index.html`, `pages/*.html`, `js/*.js`)**:
  - Connects directly to the GitHub REST API (`/actions/runs`, `/jobs`, `/dispatches`) and the live `./data/deployment-info.json` build manifest.
  - Displays real KPI metrics, interactive HTML5 Canvas charts, stage-by-stage monitoring, searchable/filterable/sortable deployment history, commit-based version tracking, and controlled rollback dispatch.

---

## 5. System Architecture

```text
+--------------------+      push to main       +------------------------------------------+
|  Developer / Git   | ----------------------> |        GitHub Actions: ci-cd.yml         |
+--------------------+                         |                                          |
                                               |  Stage 1: Checkout Source (fetch-depth:0)|
                                               |  Stage 2: Validate + Unit Tests + Build  |
                                               |  Stage 3: Decision Gate (Stop on Fail)   |
                                               |  Stage 4: Deploy _site -> GitHub Pages   |
                                               |  Stage 5: Record Monitoring Summary      |
                                               +--------------------+---------------------+
                                                                    |
                                                                    v
+--------------------+    GitHub REST API      +------------------------------------------+
|  Web Dashboard UI  | <---------------------> |   GitHub Pages Live Site + Actions API   |
|  (HTML/CSS/JS)     |    workflow_dispatch    |   (.github/workflows/rollback.yml)       |
+--------------------+ ----------------------> +------------------------------------------+
```

---

## 6. Technologies Used

- **Frontend:** HTML5, CSS3, Vanilla JavaScript (ES6+)
- **Version Control:** Git & GitHub
- **CI/CD Automation:** GitHub Actions
- **Pipeline Configuration:** YAML (`.github/workflows/ci-cd.yml`, `.github/workflows/rollback.yml`)
- **Hosting:** GitHub Pages (`actions/upload-pages-artifact@v3`, `actions/deploy-pages@v4`)
- **Testing & Build Verification:** Python 3 standard library (`unittest`) & Node.js built-in test runner (`node:test`)
- **IDE:** Visual Studio Code

---

## 7. Project Folder Structure

```text
smart-cicd-system/
├── index.html                      # Dashboard home & KPI overview
├── pages/
│   ├── deployments.html            # Live 5-stage deployment monitoring & failure diagnostics
│   ├── history.html                # Searchable, filterable, sortable deployment history
│   ├── versions.html               # Active vs previous Git commit version tracking
│   ├── rollback.html               # Verified rollback selector & workflow_dispatch console
│   └── about.html                  # Academic overview & architecture
├── css/
│   ├── style.css                   # Core design system, themes, sidebar, tables, modals
│   └── dashboard.css               # KPI grids, charts, pipeline stage cards & console styles
├── js/
│   ├── github-api.js               # GitHub REST API client, normalizer & rollback validator
│   ├── app.js                      # Shared shell, theme switcher, settings modal & alerts
│   ├── dashboard.js                # Overview metrics & HTML5 Canvas charts
│   ├── deployments.js              # Stage & step inspection + error extraction
│   ├── history.js                  # Search, filter, sort & CSV export
│   ├── versions.js                 # Commit timeline & diff comparison
│   └── rollback.js                 # Rollback validation, confirmation & live polling
├── data/
│   └── deployment-info.json        # Template manifest populated by CI/CD build on deploy
├── scripts/
│   └── build.py                    # Static site packager & link verifier
├── .github/
│   └── workflows/
│       ├── ci-cd.yml               # Automated 5-stage CI/CD pipeline
│       └── rollback.yml            # Manual workflow_dispatch rollback pipeline
├── tests/
│   ├── validate_project.py         # File, HTML, YAML & build verification tests
│   └── test_dashboard_logic.mjs    # JS unit tests (metrics, status, filters, rollback)
├── README.md
└── .gitignore
```

---

## 8. Installation & Local Run Instructions

No `npm install` or external packages are required.

1. **Clone or open the repository** in Visual Studio Code:
   ```bash
   git clone https://github.com/<your-username>/<your-repo>.git
   cd <your-repo>
   ```
2. **Start a local static web server** (required so browser `fetch()` works properly):
   ```bash
   python -m http.server 8000
   ```
   *(On Windows if `python` is mapped to Python 3.12: `python -m http.server 8000`)*
3. **Open the dashboard** in your browser:
   ```text
   http://localhost:8000/index.html
   ```
4. Click **Repo Settings** in the top bar and enter your GitHub **Owner** and **Repository Name**.

---

## 9. GitHub Repository Configuration

1. Create a new repository on GitHub (e.g., `smart-cicd-system`).
2. Initialize Git locally (if not already initialized), commit all files, and push to `main`:
   ```bash
   git init
   git branch -M main
   git add .
   git commit -m "Initial commit: Smart CI/CD Deployment and Monitoring System"
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```

---

## 10. GitHub Actions Setup

1. Open your GitHub repository -> **Settings** -> **Actions** -> **General**.
2. Under **Actions permissions**, ensure **Allow all actions and reusable workflows** is enabled.
3. Under **Workflow permissions**, select **Read and write permissions** (or rely on the explicit `permissions:` blocks inside `ci-cd.yml` and `rollback.yml`).

---

## 11. GitHub Pages Configuration

1. Open your GitHub repository -> **Settings** -> **Pages**.
2. Under **Build and deployment** -> **Source**, choose **GitHub Actions** (NOT "Deploy from a branch").
3. Save the setting.
4. On the next push to `main`, `ci-cd.yml` will build `_site/` and deploy it automatically via `actions/deploy-pages@v4`.
5. Your live dashboard URL will be:
   ```text
   https://<your-username>.github.io/<your-repo>/
   ```
   When opened from `*.github.io`, the dashboard automatically detects your repository owner and name.

---

## 12. How to Monitor Deployments

1. Open **Dashboard Overview** (`index.html`) to view total/successful/failed counts, success rate, current version SHA, last deployment timestamp, and charts.
2. Open **Deployment Monitoring** (`pages/deployments.html`) to inspect the latest run stage-by-stage (`Stage 1` through `Stage 5`).
   - **Green:** Success
   - **Red:** Failed (displays exact failing job & step in the **Failure Diagnostics** panel)
   - **Yellow:** In Progress
   - **Grey:** Not Started / Queued / Cancelled
3. Open **Deployment History** (`pages/history.html`) to search by commit SHA/message, filter by status/branch/workflow, sort columns, or export CSV.
4. Open **Version Tracking** (`pages/versions.html`) to compare the active commit against the previously deployed commit and view the GitHub diff.

---

## 13. How to Perform a Rollback

> **Security Note:** Never hardcode GitHub Personal Access Tokens in JavaScript files. Public repositories can be monitored without a token, while triggering `rollback.yml` from the dashboard requires a runtime token entered in **Repo Settings** (stored only in your browser's `sessionStorage` by default).

1. Create a **Fine-Grained Personal Access Token** on GitHub (`Settings -> Developer settings -> Personal access tokens -> Fine-grained tokens`) scoped to your repository with:
   - **Actions:** `Read and write`
   - **Contents:** `Read-only` (required if the repository is private)
2. In the dashboard, click **Repo Settings**, paste your token, and click **Save & Connect**.
3. Open **Rollback Management** (`pages/rollback.html`).
4. Select any **previously successful commit** from the dropdown or table.
5. Click **Trigger Rollback Deployment**, review the target SHA in the confirmation modal, and click **Confirm & Dispatch Rollback**.
6. The dashboard sends a real `POST /repos/{owner}/{repo}/actions/workflows/rollback.yml/dispatches` request and polls GitHub Actions until the rollback completes.
7. *Alternative (without browser token):* Click **Open GitHub Actions Dispatch** on the Rollback page to trigger `rollback.yml` directly in GitHub's UI, or run:
   ```bash
   gh workflow run rollback.yml -f target_sha=<commit-sha> -f reason="Rollback test"
   ```

---

## 14. Testing Instructions

Run both automated test suites locally before committing:

1. **Application File, HTML Link, YAML & Build Verification Tests (Python):**
   ```bash
   python tests/validate_project.py
   ```
2. **JavaScript Logic Unit Tests (Node.js built-in test runner, zero dependencies):**
   ```bash
   node --test tests/test_dashboard_logic.mjs
   ```
3. **Local Production Build Packaging Check:**
   ```bash
   python scripts/build.py --source . --output _site
   ```
   *(Remember `_site/` is ignored by `.gitignore` and generated cleanly during CI.)*

---

## 15. Screenshots

Add screenshots of your live deployment here after pushing to GitHub:

- `Dashboard Overview`: *(Add screenshot of `index.html` showing KPIs and charts)*
- `Deployment Monitoring`: *(Add screenshot of `pages/deployments.html` showing 5-stage pipeline)*
- `Failure Gate Diagnostics`: *(Add screenshot showing a failed run blocked before deployment)*
- `Rollback Management`: *(Add screenshot of `pages/rollback.html` showing verified targets and rollback confirmation)*
