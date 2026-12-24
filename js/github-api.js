/**
 * Smart CI/CD Deployment and Monitoring System
 * GitHub REST API Client, Data Normalization & Rollback Validation
 *
 * Security Note:
 * - Never hardcode Personal Access Tokens (PATs) or secrets in source files.
 * - Public repositories work unauthenticated (subject to GitHub's 60 req/hr IP limit).
 * - Private repos and rollback dispatch require a user-supplied token stored at runtime
 *   in browser storage (sessionStorage by default).
 */
(function (root) {
  "use strict";

  const STORAGE_KEYS = {
    CONFIG: "smart_cicd_repo_config",
    USER_SESSION: "smart_cicd_user_session",
    USER_LOCAL: "smart_cicd_user_persisted",
    TOKEN_SESSION: "smart_cicd_gh_token",
    TOKEN_LOCAL: "smart_cicd_gh_token_persisted",
    THEME: "smart_cicd_theme",
    AUTO_REFRESH: "smart_cicd_auto_refresh"
  };

  const DEFAULT_CONFIG = {
    owner: "",
    repo: "",
    defaultBranch: "main",
    ciWorkflow: "ci-cd.yml",
    rollbackWorkflow: "rollback.yml"
  };

  class GitHubApiError extends Error {
    constructor(message, status, details) {
      super(message);
      this.name = "GitHubApiError";
      this.status = status || 0;
      this.details = details || "";
    }
  }

  /**
   * Automatically infer owner & repo when hosted on GitHub Pages:
   * https://<owner>.github.io/<repo>/...
   */
  function detectGitHubPagesRepo(loc) {
    const locationObj = loc || (typeof window !== "undefined" ? window.location : null);
    if (!locationObj || !locationObj.hostname) return null;

    const host = locationObj.hostname.toLowerCase();
    if (!host.endsWith(".github.io")) return null;

    const owner = host.replace(/\.github\.io$/, "");
    const pathParts = (locationObj.pathname || "/")
      .split("/")
      .filter(Boolean);

    // For user/org root sites (<owner>.github.io), repo is <owner>.github.io
    // For project sites (<owner>.github.io/<repo>/...), first path segment is repo (unless it's 'pages')
    let repo = `${owner}.github.io`;
    if (pathParts.length > 0 && pathParts[0] !== "pages" && !pathParts[0].endsWith(".html")) {
      repo = pathParts[0];
    }

    return { owner, repo };
  }

  function getConfig() {
    let saved = {};
    if (typeof localStorage !== "undefined") {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.CONFIG);
        if (raw) saved = JSON.parse(raw);
      } catch (_) {
        saved = {};
      }
    }

    const detected = detectGitHubPagesRepo();
    return {
      owner: (saved.owner || (detected && detected.owner) || DEFAULT_CONFIG.owner).trim(),
      repo: (saved.repo || (detected && detected.repo) || DEFAULT_CONFIG.repo).trim(),
      defaultBranch: (saved.defaultBranch || DEFAULT_CONFIG.defaultBranch).trim(),
      ciWorkflow: (saved.ciWorkflow || DEFAULT_CONFIG.ciWorkflow).trim(),
      rollbackWorkflow: (saved.rollbackWorkflow || DEFAULT_CONFIG.rollbackWorkflow).trim()
    };
  }

  function saveConfig(partial) {
    const current = getConfig();
    const next = {
      owner: (partial.owner !== undefined ? partial.owner : current.owner).trim(),
      repo: (partial.repo !== undefined ? partial.repo : current.repo).trim(),
      defaultBranch: (partial.defaultBranch !== undefined ? partial.defaultBranch : current.defaultBranch).trim() || "main",
      ciWorkflow: (partial.ciWorkflow !== undefined ? partial.ciWorkflow : current.ciWorkflow).trim() || "ci-cd.yml",
      rollbackWorkflow: (partial.rollbackWorkflow !== undefined ? partial.rollbackWorkflow : current.rollbackWorkflow).trim() || "rollback.yml"
    };
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(next));
    }
    return next;
  }

  function isRepoConfigured(config) {
    const cfg = config || getConfig();
    return Boolean(cfg.owner && cfg.repo);
  }

  function getAuthToken() {
    if (typeof sessionStorage !== "undefined") {
      const s = sessionStorage.getItem(STORAGE_KEYS.TOKEN_SESSION);
      if (s) return s;
    }
    if (typeof localStorage !== "undefined") {
      const l = localStorage.getItem(STORAGE_KEYS.TOKEN_LOCAL);
      if (l) return l;
    }
    return "";
  }

  function saveAuthToken(token, persistInBrowser) {
    const clean = (token || "").trim();
    clearAuthToken();
    if (!clean) return;
    if (persistInBrowser && typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEYS.TOKEN_LOCAL, clean);
    } else if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem(STORAGE_KEYS.TOKEN_SESSION, clean);
    }
  }

  function clearAuthToken() {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem(STORAGE_KEYS.TOKEN_SESSION);
    }
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(STORAGE_KEYS.TOKEN_LOCAL);
    }
  }

  function resetConfig() {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(STORAGE_KEYS.CONFIG);
    }
  }

  function getUserSession() {
    const readFrom = (store) => {
      if (!store) return null;
      try {
        const raw = store.getItem(STORAGE_KEYS.USER_SESSION) || store.getItem(STORAGE_KEYS.USER_LOCAL);
        return raw ? JSON.parse(raw) : null;
      } catch (_) {
        return null;
      }
    };
    return readFrom(typeof sessionStorage !== "undefined" ? sessionStorage : null) ||
      readFrom(typeof localStorage !== "undefined" ? localStorage : null);
  }

  function saveUserSession(sessionData, persistInBrowser) {
    clearUserSession();
    if (!sessionData || !sessionData.user) return null;
    const payload = JSON.stringify(sessionData);
    if (persistInBrowser && typeof localStorage !== "undefined") {
      localStorage.setItem(STORAGE_KEYS.USER_LOCAL, payload);
    } else if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem(STORAGE_KEYS.USER_SESSION, payload);
    }
    return sessionData;
  }

  function clearUserSession() {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem(STORAGE_KEYS.USER_SESSION);
    }
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(STORAGE_KEYS.USER_LOCAL);
    }
  }

  function normalizeRepoItem(raw) {
    if (!raw) return null;
    return {
      owner: (raw.owner && raw.owner.login) || "",
      name: raw.name || "",
      fullName: raw.full_name || "",
      isPrivate: Boolean(raw.private),
      defaultBranch: raw.default_branch || "main",
      updatedAt: raw.updated_at || null,
      htmlUrl: raw.html_url || ""
    };
  }

  /**
   * Signs into a specific GitHub user account (via PAT or public username)
   * and fetches all repositories owned by or accessible to that user.
   */
  async function fetchGitHubUserAndRepos(username, token) {
    const cleanUser = (username || "").trim();
    const cleanToken = (token || "").trim();

    if (!cleanUser && !cleanToken) {
      throw new GitHubApiError("Enter your GitHub username or Personal Access Token to connect.", 400);
    }

    let userProfile;
    let rawRepos = [];

    if (cleanToken && (!cleanUser)) {
      const userRes = await fetchJson("https://api.github.com/user", cleanToken);
      userProfile = userRes.data;
      const reposRes = await fetchJson(
        "https://api.github.com/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator",
        cleanToken
      );
      rawRepos = Array.isArray(reposRes.data) ? reposRes.data : [];
    } else if (cleanToken && cleanUser) {
      // Check if token belongs to cleanUser; if so fetch private + public repos via /user/repos
      const meRes = await fetchJson("https://api.github.com/user", cleanToken);
      if (meRes.data && meRes.data.login && meRes.data.login.toLowerCase() === cleanUser.toLowerCase()) {
        userProfile = meRes.data;
        const reposRes = await fetchJson(
          "https://api.github.com/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator",
          cleanToken
        );
        rawRepos = Array.isArray(reposRes.data) ? reposRes.data : [];
      } else {
        const userRes = await fetchJson(`https://api.github.com/users/${encodeURIComponent(cleanUser)}`, cleanToken);
        userProfile = userRes.data;
        const reposRes = await fetchJson(
          `https://api.github.com/users/${encodeURIComponent(cleanUser)}/repos?sort=updated&per_page=100&type=owner`,
          cleanToken
        );
        rawRepos = Array.isArray(reposRes.data) ? reposRes.data : [];
      }
    } else {
      const userRes = await fetchJson(`https://api.github.com/users/${encodeURIComponent(cleanUser)}`, "");
      userProfile = userRes.data;
      const reposRes = await fetchJson(
        `https://api.github.com/users/${encodeURIComponent(cleanUser)}/repos?sort=updated&per_page=100&type=owner`,
        ""
      );
      rawRepos = Array.isArray(reposRes.data) ? reposRes.data : [];
    }

    const user = {
      login: userProfile.login,
      name: userProfile.name || userProfile.login,
      avatarUrl: userProfile.avatar_url || "",
      htmlUrl: userProfile.html_url || `https://github.com/${userProfile.login}`
    };

    const repos = rawRepos
      .map(normalizeRepoItem)
      .filter((r) => r && r.owner && r.name);

    return { user, repos };
  }

  /**
   * Maps GitHub Actions status/conclusion into 4 UI states:
   * - success (Green)
   * - failed (Red)
   * - progress (Yellow)
   * - neutral (Grey - Not Started / Cancelled / Skipped)
   */
  function normalizeStatus(status, conclusion) {
    const s = (status || "").toLowerCase();
    const c = (conclusion || "").toLowerCase();

    if (!s || s === "not_started") return "neutral";
    if (s === "queued" || s === "waiting" || s === "pending" || s === "requested") {
      return "neutral";
    }
    if (s === "in_progress") return "progress";

    if (s === "completed") {
      if (c === "success") return "success";
      if (c === "failure" || c === "timed_out" || c === "startup_failure" || c === "action_required") {
        return "failed";
      }
      if (c === "cancelled" || c === "skipped" || c === "neutral" || c === "stale") {
        return "neutral";
      }
      return c ? "failed" : "neutral";
    }
    return "neutral";
  }

  function getStatusLabel(normalized, rawStatus, rawConclusion) {
    if (normalized === "success") return "Success";
    if (normalized === "failed") {
      if (rawConclusion === "timed_out") return "Timed Out";
      return "Failed";
    }
    if (normalized === "progress") return "In Progress";
    if (rawStatus === "queued" || rawStatus === "waiting") return "Queued";
    if (rawConclusion === "cancelled") return "Cancelled";
    if (rawConclusion === "skipped") return "Skipped";
    return "Not Started";
  }

  function isValidCommitSha(sha) {
    if (typeof sha !== "string") return false;
    return /^[0-9a-fA-F]{7,40}$/.test(sha.trim());
  }

  /**
   * Derive detailed Build, Test, Decision, and Deploy statuses from a run's jobs & steps.
   */
  function extractPipelineStages(run, jobs) {
    const list = Array.isArray(jobs) ? jobs : [];
    const runOverall = normalizeStatus(run.status, run.conclusion);

    if (list.length === 0) {
      return {
        scmStatus: runOverall === "neutral" ? "neutral" : "success",
        buildStatus: runOverall,
        testStatus: runOverall,
        decisionStatus: runOverall,
        deployStatus: runOverall,
        monitorStatus: runOverall === "success" || runOverall === "failed" ? "success" : runOverall,
        failedDetails: []
      };
    }

    const findJob = (keywords, excludeKeywords) =>
      list.find((j) => {
        const name = (j.name || "").toLowerCase();
        const excluded = Array.isArray(excludeKeywords) && excludeKeywords.some((ex) => name.includes(ex));
        return !excluded && keywords.some((kw) => name.includes(kw));
      });

    const ciJob = findJob(["source", "continuous integration", "build", "validate"], ["decision", "gate", "rollback"]) || list[0];
    const decisionJob = findJob(["decision", "gate"]);
    const deployJob = findJob(["pages", "deploy to", "deploy rollback", "publish"], ["decision", "gate"]);
    const monitorJob = findJob(["monitor", "audit", "summary"]);

    const steps = (ciJob && Array.isArray(ciJob.steps)) ? ciJob.steps : [];
    const findStepStatus = (keywords, fallback) => {
      const matched = steps.filter((st) =>
        keywords.some((kw) => (st.name || "").toLowerCase().includes(kw))
      );
      if (matched.length === 0) return fallback;
      if (matched.some((st) => normalizeStatus(st.status, st.conclusion) === "failed")) return "failed";
      if (matched.some((st) => normalizeStatus(st.status, st.conclusion) === "progress")) return "progress";
      if (matched.every((st) => normalizeStatus(st.status, st.conclusion) === "success")) return "success";
      return fallback;
    };

    const ciOverall = ciJob ? normalizeStatus(ciJob.status, ciJob.conclusion) : runOverall;
    const scmStatus = findStepStatus(["checkout", "source", "stage 1"], ciOverall);
    const buildStatus = findStepStatus(["build", "validat", "environment", "package"], ciOverall);
    const testStatus = findStepStatus(["test", "unit"], ciOverall);

    const decisionStatus = decisionJob
      ? normalizeStatus(decisionJob.status, decisionJob.conclusion)
      : (ciOverall === "failed" ? "failed" : ciOverall);

    const deployStatus = deployJob
      ? normalizeStatus(deployJob.status, deployJob.conclusion)
      : (ciOverall === "failed" ? "neutral" : runOverall);

    const monitorStatus = monitorJob
      ? normalizeStatus(monitorJob.status, monitorJob.conclusion)
      : (runOverall === "success" || runOverall === "failed" ? "success" : "neutral");

    // Collect exact failure details from jobs & steps
    const failedDetails = [];
    for (const job of list) {
      const jobNorm = normalizeStatus(job.status, job.conclusion);
      const jobSteps = Array.isArray(job.steps) ? job.steps : [];
      const failedSteps = jobSteps.filter(
        (st) => normalizeStatus(st.status, st.conclusion) === "failed"
      );

      if (failedSteps.length > 0) {
        for (const st of failedSteps) {
          failedDetails.push({
            jobName: job.name,
            stepName: st.name,
            stepNumber: st.number,
            conclusion: st.conclusion || job.conclusion || "failure",
            completedAt: st.completed_at || job.completed_at || null,
            jobUrl: job.html_url || run.html_url
          });
        }
      } else if (jobNorm === "failed") {
        failedDetails.push({
          jobName: job.name,
          stepName: "Job execution failed",
          stepNumber: null,
          conclusion: job.conclusion || "failure",
          completedAt: job.completed_at || null,
          jobUrl: job.html_url || run.html_url
        });
      }
    }

    return {
      scmStatus,
      buildStatus,
      testStatus,
      decisionStatus,
      deployStatus,
      monitorStatus,
      failedDetails
    };
  }

  /**
   * Normalizes a GitHub Actions workflow run into a dashboard deployment record.
   */
  function normalizeWorkflowRun(run, jobs, workflowKind) {
    const stages = extractPipelineStages(run, jobs);
    const overallStatus = normalizeStatus(run.status, run.conclusion);
    const headCommit = run.head_commit || {};
    const sha = run.head_sha || "";
    const shortSha = sha ? sha.slice(0, 7) : "unknown";

    const startedMs = run.run_started_at ? Date.parse(run.run_started_at) : Date.parse(run.created_at);
    const endedMs = run.updated_at ? Date.parse(run.updated_at) : Date.now();
    const durationSeconds = (!Number.isNaN(startedMs) && !Number.isNaN(endedMs) && endedMs >= startedMs)
      ? Math.round((endedMs - startedMs) / 1000)
      : null;

    const isRollback = workflowKind === "rollback" ||
      (run.path && run.path.endsWith("rollback.yml")) ||
      (run.name && run.name.toLowerCase().includes("rollback"));

    return {
      id: run.id,
      deploymentId: `DEP-${run.run_number || run.id}`,
      runNumber: run.run_number || 0,
      workflowName: run.name || (isRollback ? "Rollback Deployment" : "CI/CD Pipeline"),
      workflowType: isRollback ? "rollback" : "ci-cd",
      commitSha: sha,
      shortSha,
      commitMessage: (headCommit.message || run.display_title || "No commit message").split("\n")[0],
      branch: run.head_branch || "main",
      actor: (run.triggering_actor && run.triggering_actor.login) || (run.actor && run.actor.login) || "github-actions",
      event: run.event || "push",
      createdAt: run.created_at,
      updatedAt: run.updated_at,
      durationSeconds,
      rawStatus: run.status,
      rawConclusion: run.conclusion,
      overallStatus,
      overallLabel: getStatusLabel(overallStatus, run.status, run.conclusion),
      buildStatus: stages.buildStatus,
      testStatus: stages.testStatus,
      deployStatus: stages.deployStatus,
      stages,
      versionLabel: `v1.${run.run_number || 0} (${shortSha})`,
      htmlUrl: run.html_url || "#"
    };
  }

  /**
   * Compute dashboard KPI metrics and version history strictly from real runs.
   */
  function computeDashboardMetrics(runs, liveDeploymentInfo) {
    const list = Array.isArray(runs) ? runs : [];
    const totalDeployments = list.length;
    const successfulDeployments = list.filter((r) => r.overallStatus === "success").length;
    const failedDeployments = list.filter((r) => r.overallStatus === "failed").length;
    const inProgressDeployments = list.filter((r) => r.overallStatus === "progress").length;

    const decidedCount = successfulDeployments + failedDeployments;
    const successRate = decidedCount > 0
      ? Math.round((successfulDeployments / decidedCount) * 1000) / 10
      : null;

    const successfulRuns = list
      .filter((r) => r.overallStatus === "success")
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    let currentVersion = null;
    if (liveDeploymentInfo && liveDeploymentInfo.deployed && liveDeploymentInfo.commit_sha) {
      const matchedRun = successfulRuns.find(
        (r) => r.commitSha === liveDeploymentInfo.commit_sha
      );
      currentVersion = {
        commitSha: liveDeploymentInfo.commit_sha,
        shortSha: liveDeploymentInfo.short_sha || liveDeploymentInfo.commit_sha.slice(0, 7),
        commitMessage: liveDeploymentInfo.commit_message || (matchedRun && matchedRun.commitMessage) || "Deployed via GitHub Pages",
        deployedAt: liveDeploymentInfo.deployed_at || (matchedRun && matchedRun.updatedAt) || null,
        branch: liveDeploymentInfo.branch || (matchedRun && matchedRun.branch) || "main",
        versionLabel: matchedRun ? matchedRun.versionLabel : `live (${liveDeploymentInfo.commit_sha.slice(0, 7)})`,
        isRollback: Boolean(liveDeploymentInfo.is_rollback),
        source: "live-manifest"
      };
    } else if (successfulRuns.length > 0) {
      const latestOk = successfulRuns[0];
      currentVersion = {
        commitSha: latestOk.commitSha,
        shortSha: latestOk.shortSha,
        commitMessage: latestOk.commitMessage,
        deployedAt: latestOk.updatedAt || latestOk.createdAt,
        branch: latestOk.branch,
        versionLabel: latestOk.versionLabel,
        isRollback: latestOk.workflowType === "rollback",
        source: "actions-api"
      };
    }

    let previousVersion = null;
    if (successfulRuns.length > 0) {
      const currentSha = currentVersion ? currentVersion.commitSha : null;
      const prevRun = successfulRuns.find((r) => r.commitSha !== currentSha);
      if (prevRun) {
        previousVersion = {
          commitSha: prevRun.commitSha,
          shortSha: prevRun.shortSha,
          commitMessage: prevRun.commitMessage,
          deployedAt: prevRun.updatedAt || prevRun.createdAt,
          branch: prevRun.branch,
          versionLabel: prevRun.versionLabel
        };
      }
    }

    const lastDeploymentAt = list.length > 0 ? list[0].createdAt : null;

    return {
      totalDeployments,
      successfulDeployments,
      failedDeployments,
      inProgressDeployments,
      successRate,
      currentVersion,
      previousVersion,
      lastDeploymentAt
    };
  }

  /**
   * Filter and sort deployment history rows.
   */
  function filterAndSortHistory(records, options) {
    const list = Array.isArray(records) ? [...records] : [];
    const opts = options || {};
    const query = (opts.search || "").trim().toLowerCase();
    const statusFilter = (opts.status || "all").toLowerCase();
    const branchFilter = (opts.branch || "all").toLowerCase();
    const typeFilter = (opts.type || "all").toLowerCase();
    const sortBy = opts.sortBy || "date";
    const sortDir = opts.sortDir === "asc" ? 1 : -1;

    const filtered = list.filter((item) => {
      if (statusFilter !== "all" && item.overallStatus !== statusFilter) return false;
      if (branchFilter !== "all" && (item.branch || "").toLowerCase() !== branchFilter) return false;
      if (typeFilter !== "all" && item.workflowType !== typeFilter) return false;

      if (query) {
        const haystack = [
          item.deploymentId,
          item.commitSha,
          item.shortSha,
          item.commitMessage,
          item.branch,
          item.actor,
          item.versionLabel
        ].join(" ").toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      let cmp = 0;
      if (sortBy === "date") {
        cmp = Date.parse(a.createdAt || 0) - Date.parse(b.createdAt || 0);
      } else if (sortBy === "id") {
        cmp = (a.runNumber || 0) - (b.runNumber || 0);
      } else if (sortBy === "branch") {
        cmp = (a.branch || "").localeCompare(b.branch || "");
      } else if (sortBy === "status") {
        cmp = (a.overallStatus || "").localeCompare(b.overallStatus || "");
      } else if (sortBy === "build") {
        cmp = (a.buildStatus || "").localeCompare(b.buildStatus || "");
      }
      return cmp * sortDir;
    });

    return filtered;
  }

  /**
   * Validates whether a commit SHA can safely be used for rollback.
   */
  function validateRollbackTarget(targetSha, runs, currentSha) {
    const sha = (targetSha || "").trim();
    if (!sha) {
      return { valid: false, reason: "Target commit SHA is required." };
    }
    if (!isValidCommitSha(sha)) {
      return {
        valid: false,
        reason: "Invalid commit SHA format. Enter a 7-40 character hexadecimal Git SHA."
      };
    }

    const list = Array.isArray(runs) ? runs : [];
    const matchingRuns = list.filter(
      (r) => r.commitSha && r.commitSha.toLowerCase().startsWith(sha.toLowerCase())
    );

    if (matchingRuns.length === 0) {
      return {
        valid: false,
        reason: `Commit ${sha} was not found in the repository's CI/CD workflow history.`
      };
    }

    const successfulMatch = matchingRuns.find((r) => r.overallStatus === "success");
    if (!successfulMatch) {
      return {
        valid: false,
        reason: `Rollback blocked: Commit ${sha.slice(0, 7)} does not have a previously successful deployment.`
      };
    }

    const isSameAsCurrent = Boolean(
      currentSha && successfulMatch.commitSha.toLowerCase() === currentSha.toLowerCase()
    );

    return {
      valid: true,
      isSameAsCurrent,
      resolvedSha: successfulMatch.commitSha,
      matchedRun: successfulMatch,
      warning: isSameAsCurrent
        ? "This commit is already the currently active deployment."
        : null
    };
  }

  // =========================================================================
  // Network Calls to GitHub REST API & Local Manifest
  // =========================================================================

  async function fetchJson(url, token) {
    const headers = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28"
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(url, { headers });
    const remaining = response.headers.get("X-RateLimit-Remaining");
    const resetEpoch = response.headers.get("X-RateLimit-Reset");

    let payload = null;
    const text = await response.text();
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch (_) {
        payload = { message: text };
      }
    }

    if (!response.ok) {
      const apiMsg = (payload && payload.message) ? payload.message : `HTTP ${response.status}`;
      if (response.status === 401) {
        throw new GitHubApiError(
          "GitHub authentication failed (401 Unauthorized). Check your Personal Access Token.",
          401,
          apiMsg
        );
      }
      if (response.status === 403 && remaining === "0") {
        const resetTime = resetEpoch
          ? new Date(Number(resetEpoch) * 1000).toLocaleTimeString()
          : "soon";
        throw new GitHubApiError(
          `GitHub API rate limit exceeded. Resets at ${resetTime}. Add a GitHub token in Settings to increase the limit.`,
          403,
          apiMsg
        );
      }
      if (response.status === 403) {
        throw new GitHubApiError(
          `GitHub API permission denied (403 Forbidden): ${apiMsg}`,
          403,
          apiMsg
        );
      }
      if (response.status === 404) {
        throw new GitHubApiError(
          `Repository, workflow, or endpoint not found (404): ${apiMsg}`,
          404,
          apiMsg
        );
      }
      throw new GitHubApiError(`GitHub API error (${response.status}): ${apiMsg}`, response.status, apiMsg);
    }

    return {
      data: payload,
      rateLimit: {
        remaining: remaining !== null ? Number(remaining) : null,
        resetAt: resetEpoch ? new Date(Number(resetEpoch) * 1000) : null
      }
    };
  }

  async function fetchDeploymentInfo(basePrefix) {
    const prefix = basePrefix || ".";
    try {
      const res = await fetch(`${prefix}/data/deployment-info.json`, { cache: "no-store" });
      if (!res.ok) return null;
      return await res.json();
    } catch (_) {
      return null;
    }
  }

  const RUNS_CACHE_TTL_MS = 60000;

  function getSessionCache(key) {
    if (typeof sessionStorage === "undefined") return null;
    try {
      const raw = sessionStorage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (_) {
      return null;
    }
  }

  function setSessionCache(key, value) {
    if (typeof sessionStorage === "undefined") return;
    try {
      sessionStorage.setItem(key, JSON.stringify(value));
    } catch (_) {
      // Ignore storage quota errors
    }
  }

  function clearApiCache() {
    if (typeof sessionStorage === "undefined") return;
    try {
      const keysToRemove = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const k = sessionStorage.key(i);
        if (k && (k.startsWith("smart_cicd_runs_cache:") || k.startsWith("smart_cicd_jobs_cache:"))) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => sessionStorage.removeItem(k));
    } catch (_) {
      // Ignore storage errors
    }
  }

  async function fetchRunJobs(config, runId, token) {
    const cacheKey = `smart_cicd_jobs_cache:${config.owner}/${config.repo}:${runId}`;
    const cached = getSessionCache(cacheKey);
    if (cached && Array.isArray(cached.jobs)) {
      return cached.jobs;
    }

    const url = `https://api.github.com/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/actions/runs/${encodeURIComponent(runId)}/jobs?per_page=30`;
    const res = await fetchJson(url, token);
    const jobs = (res.data && Array.isArray(res.data.jobs)) ? res.data.jobs : [];

    // Cache completed job breakdowns since finished jobs are immutable
    if (jobs.length > 0 && jobs.every((j) => j.status === "completed")) {
      setSessionCache(cacheKey, { jobs });
    }
    return jobs;
  }

  async function fetchAllWorkflowRuns(config, token, options) {
    if (!isRepoConfigured(config)) {
      throw new GitHubApiError("Repository owner and name are not configured.", 0, "NOT_CONFIGURED");
    }

    const opts = options || {};
    const owner = encodeURIComponent(config.owner);
    const repo = encodeURIComponent(config.repo);
    const perPage = opts.perPage || 30;
    const runsCacheKey = `smart_cicd_runs_cache:${config.owner}/${config.repo}:${config.ciWorkflow}:${config.rollbackWorkflow}`;

    if (!opts.forceRefresh) {
      const cached = getSessionCache(runsCacheKey);
      if (cached && (Date.now() - cached.ts) < RUNS_CACHE_TTL_MS && Array.isArray(cached.runs)) {
        return {
          runs: cached.runs,
          rateLimit: cached.rateLimit || { remaining: null, resetAt: null },
          fromCache: true
        };
      }
    }

    // Fetch all repository workflow runs so both ci-cd.yml and rollback.yml appear together
    const runsUrl = `https://api.github.com/repos/${owner}/${repo}/actions/runs?per_page=${perPage}`;
    const res = await fetchJson(runsUrl, token);
    const rawRuns = (res.data && Array.isArray(res.data.workflow_runs)) ? res.data.workflow_runs : [];

    // Filter to CI/CD and Rollback workflows when configured, or include all if custom
    const ciFile = (config.ciWorkflow || "ci-cd.yml").toLowerCase();
    const rbFile = (config.rollbackWorkflow || "rollback.yml").toLowerCase();

    const relevantRuns = rawRuns.filter((r) => {
      const path = (r.path || "").toLowerCase();
      if (!path) return true;
      if (path.endsWith(ciFile) || path.endsWith(rbFile)) return true;
      // Ignore GitHub's auto-generated pages-build-deployment if our ci-cd.yml/rollback.yml runs exist
      return !path.includes("pages-build-deployment");
    });

    const selected = relevantRuns.length > 0 ? relevantRuns : rawRuns;

    // Conserve unauthenticated IP quota (60 req/hr) by limiting extra per-run job requests when no token is set
    const requestedLimit = opts.jobsLimit !== undefined ? opts.jobsLimit : 8;
    const jobsLimit = token ? requestedLimit : Math.min(requestedLimit, 3);
    const jobsByRunId = {};

    await Promise.all(
      selected.slice(0, jobsLimit).map(async (run) => {
        try {
          jobsByRunId[run.id] = await fetchRunJobs(config, run.id, token);
        } catch (_) {
          jobsByRunId[run.id] = [];
        }
      })
    );

    const normalizedRuns = selected.map((run) => {
      const path = (run.path || "").toLowerCase();
      const kind = path.endsWith(rbFile) ? "rollback" : "ci-cd";
      return normalizeWorkflowRun(run, jobsByRunId[run.id] || [], kind);
    });

    setSessionCache(runsCacheKey, {
      ts: Date.now(),
      runs: normalizedRuns,
      rateLimit: res.rateLimit
    });

    return {
      runs: normalizedRuns,
      rateLimit: res.rateLimit,
      fromCache: false
    };
  }

  /**
   * Triggers a real GitHub Actions workflow_dispatch on rollback.yml.
   * Never simulates success; requires a token with Actions: Read & Write permission.
   */
  async function triggerRollbackWorkflow(config, token, targetSha, reason) {
    if (!isRepoConfigured(config)) {
      throw new GitHubApiError("Repository owner and name must be configured before triggering rollback.", 0);
    }
    if (!token) {
      throw new GitHubApiError(
        "Missing GitHub Personal Access Token. Triggering GitHub Actions workflows from the browser requires a token with 'Actions: Read and write' permission.",
        401,
        "TOKEN_REQUIRED"
      );
    }
    if (!isValidCommitSha(targetSha)) {
      throw new GitHubApiError("Invalid target commit SHA format.", 400);
    }

    const owner = encodeURIComponent(config.owner);
    const repo = encodeURIComponent(config.repo);
    const workflow = encodeURIComponent(config.rollbackWorkflow || "rollback.yml");
    const url = `https://api.github.com/repos/${owner}/${repo}/actions/workflows/${workflow}/dispatches`;

    const response = await fetch(url, {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        ref: config.defaultBranch || "main",
        inputs: {
          target_sha: targetSha.trim(),
          reason: (reason || "Manual rollback triggered from Smart CI/CD Dashboard").trim()
        }
      })
    });

    // GitHub returns 204 No Content on successful workflow_dispatch
    if (response.status === 204) {
      return {
        dispatched: true,
        workflow: config.rollbackWorkflow || "rollback.yml",
        ref: config.defaultBranch || "main",
        targetSha: targetSha.trim(),
        actionsUrl: `https://github.com/${config.owner}/${config.repo}/actions/workflows/${config.rollbackWorkflow || "rollback.yml"}`
      };
    }

    let message = `HTTP ${response.status}`;
    try {
      const errJson = await response.json();
      if (errJson && errJson.message) message = errJson.message;
    } catch (_) {
      // ignore parse errors
    }

    if (response.status === 401 || response.status === 403) {
      throw new GitHubApiError(
        `Permission denied (${response.status}): ${message}. Ensure your GitHub token has 'Actions: Read and write' (fine-grained) or 'workflow' + 'repo' (classic) scope.`,
        response.status,
        message
      );
    }
    if (response.status === 404) {
      throw new GitHubApiError(
        `Rollback workflow '${config.rollbackWorkflow}' not found on '${config.owner}/${config.repo}' (404). Push .github/workflows/${config.rollbackWorkflow} to the '${config.defaultBranch}' branch first.`,
        404,
        message
      );
    }
    if (response.status === 422) {
      throw new GitHubApiError(
        `GitHub rejected dispatch inputs (422): ${message}. Verify branch '${config.defaultBranch}' exists and workflow_dispatch inputs match rollback.yml.`,
        422,
        message
      );
    }

    throw new GitHubApiError(`Rollback dispatch failed (${response.status}): ${message}`, response.status, message);
  }

  const exported = {
    STORAGE_KEYS,
    DEFAULT_CONFIG,
    GitHubApiError,
    detectGitHubPagesRepo,
    getConfig,
    saveConfig,
    resetConfig,
    isRepoConfigured,
    getAuthToken,
    saveAuthToken,
    clearAuthToken,
    getUserSession,
    saveUserSession,
    clearUserSession,
    normalizeRepoItem,
    fetchGitHubUserAndRepos,
    normalizeStatus,
    getStatusLabel,
    isValidCommitSha,
    extractPipelineStages,
    normalizeWorkflowRun,
    computeDashboardMetrics,
    filterAndSortHistory,
    validateRollbackTarget,
    fetchJson,
    fetchDeploymentInfo,
    fetchRunJobs,
    fetchAllWorkflowRuns,
    clearApiCache,
    triggerRollbackWorkflow
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
  root.GitHubCICD = exported;
})(typeof globalThis !== "undefined" ? globalThis : window);
