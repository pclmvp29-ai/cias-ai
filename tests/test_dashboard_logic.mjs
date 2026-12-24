/**
 * Smart CI/CD Deployment and Monitoring System
 * Unit Tests for Workflow State Mapping, Metrics, Filtering & Rollback Validation
 *
 * Run locally or in CI (zero external dependencies):
 *   node --test tests/test_dashboard_logic.mjs
 */

import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const GitHubCICD = require("../js/github-api.js");

test("normalizeStatus maps GitHub Actions states to Green/Red/Yellow/Grey", () => {
  assert.equal(GitHubCICD.normalizeStatus("completed", "success"), "success");
  assert.equal(GitHubCICD.normalizeStatus("completed", "failure"), "failed");
  assert.equal(GitHubCICD.normalizeStatus("completed", "timed_out"), "failed");
  assert.equal(GitHubCICD.normalizeStatus("in_progress", null), "progress");
  assert.equal(GitHubCICD.normalizeStatus("queued", null), "neutral");
  assert.equal(GitHubCICD.normalizeStatus("completed", "cancelled"), "neutral");
  assert.equal(GitHubCICD.normalizeStatus("", null), "neutral");
});

test("extractPipelineStages identifies build, test, deploy and exact failed step", () => {
  const failedRun = {
    status: "completed",
    conclusion: "failure",
    html_url: "https://github.com/org/repo/actions/runs/101"
  };

  const jobs = [
    {
      name: "Stage 1 & 2: Source, Validation, Tests & Build",
      status: "completed",
      conclusion: "failure",
      html_url: "https://github.com/org/repo/actions/runs/101/jobs/1",
      steps: [
        { number: 1, name: "Stage 1: Checkout latest source code", status: "completed", conclusion: "success" },
        { number: 4, name: "Stage 2: Validate application files and YAML workflows", status: "completed", conclusion: "success" },
        { number: 5, name: "Stage 2: Run automated JavaScript unit tests", status: "completed", conclusion: "failure" }
      ]
    },
    {
      name: "Stage 3: Deployment Decision Gate",
      status: "completed",
      conclusion: "failure",
      steps: []
    },
    {
      name: "Stage 4: Deploy to GitHub Pages",
      status: "completed",
      conclusion: "skipped",
      steps: []
    }
  ];

  const stages = GitHubCICD.extractPipelineStages(failedRun, jobs);
  assert.equal(stages.scmStatus, "success");
  assert.equal(stages.buildStatus, "success");
  assert.equal(stages.testStatus, "failed");
  assert.equal(stages.decisionStatus, "failed");
  assert.equal(stages.deployStatus, "neutral");
  assert.ok(stages.failedDetails.length >= 1);
  assert.equal(stages.failedDetails[0].stepName, "Stage 2: Run automated JavaScript unit tests");
});

test("computeDashboardMetrics calculates accurate counts, rate, current & previous SHA", () => {
  const runs = [
    GitHubCICD.normalizeWorkflowRun({
      id: 3,
      run_number: 3,
      name: "Smart CI/CD Pipeline",
      head_sha: "3333333333333333333333333333333333333333",
      head_branch: "main",
      head_commit: { message: "Broken commit" },
      status: "completed",
      conclusion: "failure",
      created_at: "2026-12-02T10:00:00Z",
      updated_at: "2026-12-02T10:01:00Z"
    }, []),
    GitHubCICD.normalizeWorkflowRun({
      id: 2,
      run_number: 2,
      name: "Smart CI/CD Pipeline",
      head_sha: "2222222222222222222222222222222222222222",
      head_branch: "main",
      head_commit: { message: "Second healthy release" },
      status: "completed",
      conclusion: "success",
      created_at: "2026-12-01T10:00:00Z",
      updated_at: "2026-12-01T10:01:00Z"
    }, []),
    GitHubCICD.normalizeWorkflowRun({
      id: 1,
      run_number: 1,
      name: "Smart CI/CD Pipeline",
      head_sha: "1111111111111111111111111111111111111111",
      head_branch: "main",
      head_commit: { message: "Initial release" },
      status: "completed",
      conclusion: "success",
      created_at: "2026-11-30T10:00:00Z",
      updated_at: "2026-11-30T10:01:00Z"
    }, [])
  ];

  const metrics = GitHubCICD.computeDashboardMetrics(runs, null);
  assert.equal(metrics.totalDeployments, 3);
  assert.equal(metrics.successfulDeployments, 2);
  assert.equal(metrics.failedDeployments, 1);
  assert.equal(metrics.successRate, 66.7);
  assert.equal(metrics.currentVersion.shortSha, "2222222");
  assert.equal(metrics.previousVersion.shortSha, "1111111");
});

test("filterAndSortHistory filters by search, status, branch and sorts properly", () => {
  const runs = [
    {
      deploymentId: "DEP-1",
      runNumber: 1,
      commitSha: "aaaa1111111",
      shortSha: "aaaa111",
      commitMessage: "Add navbar",
      branch: "main",
      overallStatus: "success",
      buildStatus: "success",
      workflowType: "ci-cd",
      createdAt: "2026-12-01T08:00:00Z"
    },
    {
      deploymentId: "DEP-2",
      runNumber: 2,
      commitSha: "bbbb2222222",
      shortSha: "bbbb222",
      commitMessage: "Fix CSS",
      branch: "feature-ui",
      overallStatus: "failed",
      buildStatus: "failed",
      workflowType: "ci-cd",
      createdAt: "2026-12-02T08:00:00Z"
    }
  ];

  const byBranch = GitHubCICD.filterAndSortHistory(runs, { branch: "feature-ui" });
  assert.equal(byBranch.length, 1);
  assert.equal(byBranch[0].deploymentId, "DEP-2");

  const bySearch = GitHubCICD.filterAndSortHistory(runs, { search: "navbar" });
  assert.equal(bySearch.length, 1);
  assert.equal(bySearch[0].deploymentId, "DEP-1");

  const sortedAsc = GitHubCICD.filterAndSortHistory(runs, { sortBy: "id", sortDir: "asc" });
  assert.equal(sortedAsc[0].runNumber, 1);
  assert.equal(sortedAsc[1].runNumber, 2);
});

test("isValidCommitSha rejects malformed and injection-style inputs", () => {
  assert.equal(GitHubCICD.isValidCommitSha("abc1234"), true);
  assert.equal(GitHubCICD.isValidCommitSha("0123456789abcdef0123456789abcdef01234567"), true);
  assert.equal(GitHubCICD.isValidCommitSha("abc12"), false);
  assert.equal(GitHubCICD.isValidCommitSha("zzzzzzz"), false);
  assert.equal(GitHubCICD.isValidCommitSha("abc1234; rm -rf /"), false);
  assert.equal(GitHubCICD.isValidCommitSha(""), false);
});

test("validateRollbackTarget enforces prior successful deployment and handles invalid SHAs", () => {
  const runs = [
    {
      commitSha: "aaaa111111111111111111111111111111111111",
      overallStatus: "success",
      commitMessage: "Verified v1"
    },
    {
      commitSha: "bbbb222222222222222222222222222222222222",
      overallStatus: "failed",
      commitMessage: "Broken build"
    }
  ];

  // Invalid format
  const badFmt = GitHubCICD.validateRollbackTarget("not-a-sha!", runs, null);
  assert.equal(badFmt.valid, false);

  // Unknown SHA
  const missingSha = GitHubCICD.validateRollbackTarget("cccc333", runs, null);
  assert.equal(missingSha.valid, false);

  // Failed commit cannot be rolled back to
  const failedCommit = GitHubCICD.validateRollbackTarget("bbbb222", runs, null);
  assert.equal(failedCommit.valid, false);
  assert.match(failedCommit.reason, /does not have a previously successful deployment/i);

  // Successful commit is eligible
  const okCommit = GitHubCICD.validateRollbackTarget("aaaa111", runs, null);
  assert.equal(okCommit.valid, true);
  assert.equal(okCommit.resolvedSha, "aaaa111111111111111111111111111111111111");
  assert.equal(okCommit.isSameAsCurrent, false);

  // Warning if same as currently active commit
  const sameCommit = GitHubCICD.validateRollbackTarget(
    "aaaa111",
    runs,
    "aaaa111111111111111111111111111111111111"
  );
  assert.equal(sameCommit.valid, true);
  assert.equal(sameCommit.isSameAsCurrent, true);
});

test("triggerRollbackWorkflow refuses execution when token is missing instead of simulating success", async () => {
  await assert.rejects(
    () => GitHubCICD.triggerRollbackWorkflow(
      { owner: "demo", repo: "app", defaultBranch: "main", rollbackWorkflow: "rollback.yml" },
      "",
      "aaaa111",
      "Test"
    ),
    /Missing GitHub Personal Access Token/
  );
});

test("normalizeRepoItem extracts owner, name, privacy, and default branch", () => {
  const item = GitHubCICD.normalizeRepoItem({
    name: "portfolio",
    full_name: "student/portfolio",
    private: true,
    default_branch: "main",
    owner: { login: "student" },
    updated_at: "2026-12-24T05:00:00Z"
  });

  assert.equal(item.owner, "student");
  assert.equal(item.name, "portfolio");
  assert.equal(item.fullName, "student/portfolio");
  assert.equal(item.isPrivate, true);
  assert.equal(item.defaultBranch, "main");
});

test("fetchGitHubUserAndRepos rejects empty username and token", async () => {
  await assert.rejects(
    () => GitHubCICD.fetchGitHubUserAndRepos("", ""),
    /Enter your GitHub username or Personal Access Token/
  );
});

