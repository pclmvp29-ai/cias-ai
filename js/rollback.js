/**
 * Smart CI/CD Deployment and Monitoring System
 * Rollback Management Page (Genuine GitHub Actions workflow_dispatch)
 */
(function (root) {
  "use strict";

  let allRuns = [];
  let currentConfig = null;
  let currentActiveSha = null;
  let pendingValidation = null;
  let pollInterval = null;

  function updateAuthNotice() {
    const token = root.GitHubCICD.getAuthToken();
    const notice = document.getElementById("rollbackAuthNotice");
    const text = document.getElementById("rollbackAuthText");
    const dispatchLink = document.getElementById("manualGitHubDispatchLink");

    if (currentConfig && currentConfig.owner && currentConfig.repo) {
      dispatchLink.href = `https://github.com/${encodeURIComponent(currentConfig.owner)}/${encodeURIComponent(currentConfig.repo)}/actions/workflows/${encodeURIComponent(currentConfig.rollbackWorkflow || "rollback.yml")}`;
      dispatchLink.classList.remove("hidden");
    } else {
      dispatchLink.classList.add("hidden");
    }

    if (token) {
      notice.className = "alert alert-success";
      text.textContent = "Runtime GitHub Personal Access Token is loaded in browser memory. Rollback dispatch is enabled (subject to token 'Actions: Read and write' permission).";
    } else {
      notice.className = "alert alert-warning";
      text.textContent = "No GitHub token is configured in this browser. Read-only monitoring works for public repos, but triggering rollback.yml via API requires a token with 'Actions: Read and write' permission (or manual dispatch on GitHub).";
    }
  }

  function populateTargetDropdown(successfulRuns) {
    const select = document.getElementById("rollbackTargetSelect");
    const seen = new Set();
    const unique = [];
    for (const r of successfulRuns) {
      if (r.commitSha && !seen.has(r.commitSha)) {
        seen.add(r.commitSha);
        unique.push(r);
      }
    }

    select.innerHTML = `<option value="">-- Select a verified successful version --</option>` +
      unique.map((r) => {
        const isCur = currentActiveSha && r.commitSha === currentActiveSha;
        return `<option value="${root.AppUI.escapeHtml(r.commitSha)}">${root.AppUI.escapeHtml(r.shortSha)} — ${root.AppUI.escapeHtml(r.commitMessage.slice(0, 55))}${isCur ? " (Currently Active)" : ""}</option>`;
      }).join("");
  }

  function renderEligibleTable(successfulRuns) {
    const tbody = document.getElementById("eligibleVersionsBody");
    if (successfulRuns.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-state">No previously successful deployments found.</td></tr>`;
      return;
    }

    const seen = new Set();
    const rows = [];
    for (const r of successfulRuns) {
      if (r.commitSha && !seen.has(r.commitSha)) {
        seen.add(r.commitSha);
        rows.push(r);
      }
    }

    tbody.innerHTML = rows.map((r) => {
      const isCurrent = currentActiveSha && r.commitSha === currentActiveSha;
      return `
        <tr>
          <td class="mono">${root.AppUI.escapeHtml(r.deploymentId)}</td>
          <td><span class="sha-chip">${root.AppUI.escapeHtml(r.shortSha)}</span></td>
          <td class="truncate" title="${root.AppUI.escapeHtml(r.commitMessage)}">${root.AppUI.escapeHtml(r.commitMessage)}</td>
          <td class="mono">${root.AppUI.escapeHtml(r.branch)}</td>
          <td>${root.AppUI.formatDateTime(r.updatedAt || r.createdAt)}</td>
          <td>${isCurrent ? '<span class="badge badge-info">Current Live</span>' : root.AppUI.renderStatusBadge("success", "Verified")}</td>
          <td>
            <button type="button" class="btn btn-sm select-rollback-btn" data-sha="${root.AppUI.escapeHtml(r.commitSha)}">Select</button>
          </td>
        </tr>
      `;
    }).join("");

    tbody.querySelectorAll(".select-rollback-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sha = btn.getAttribute("data-sha");
        document.getElementById("rollbackShaInput").value = sha;
        document.getElementById("rollbackTargetSelect").value = sha;
        validateInputNow();
      });
    });
  }

  function renderRollbackHistory(runs) {
    const tbody = document.getElementById("rollbackHistoryBody");
    const rollbackRuns = runs.filter((r) => r.workflowType === "rollback");

    if (rollbackRuns.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-state">No rollback executions found in workflow history.</td></tr>`;
      return;
    }

    tbody.innerHTML = rollbackRuns.map((r) => `
      <tr>
        <td class="mono">${root.AppUI.escapeHtml(r.deploymentId)}</td>
        <td><span class="sha-chip">${root.AppUI.escapeHtml(r.shortSha)}</span></td>
        <td>${root.AppUI.escapeHtml(r.actor)}</td>
        <td>${root.AppUI.formatDateTime(r.createdAt)}</td>
        <td>${root.AppUI.formatDuration(r.durationSeconds)}</td>
        <td>${root.AppUI.renderStatusBadge(r.overallStatus, r.overallLabel)}</td>
        <td><a href="${root.AppUI.escapeHtml(r.htmlUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm">Inspect</a></td>
      </tr>
    `).join("");

    // Also update execution monitor with latest rollback run if none actively tracked
    renderExecutionMonitor(rollbackRuns[0]);
  }

  function renderExecutionMonitor(latestRollbackRun) {
    const box = document.getElementById("rollbackExecutionBox");
    if (!latestRollbackRun) return;

    box.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <strong>Latest Rollback Workflow Run (${root.AppUI.escapeHtml(latestRollbackRun.deploymentId)})</strong>
          ${root.AppUI.renderStatusBadge(latestRollbackRun.overallStatus, latestRollbackRun.overallLabel)}
        </div>
        <div class="kv-list">
          <span class="kv-key">Workflow</span><span class="kv-val">${root.AppUI.escapeHtml(latestRollbackRun.workflowName)}</span>
          <span class="kv-key">Triggered By</span><span class="kv-val">${root.AppUI.escapeHtml(latestRollbackRun.actor)}</span>
          <span class="kv-key">Started At</span><span class="kv-val">${root.AppUI.formatDateTime(latestRollbackRun.createdAt)}</span>
          <span class="kv-key">Duration</span><span class="kv-val">${root.AppUI.formatDuration(latestRollbackRun.durationSeconds)}</span>
        </div>
        <div>
          <a href="${root.AppUI.escapeHtml(latestRollbackRun.htmlUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm">View Rollback Logs on GitHub</a>
        </div>
      </div>
    `;
  }

  function validateInputNow() {
    const sha = document.getElementById("rollbackShaInput").value.trim();
    const msgBox = document.getElementById("rollbackValidationMsg");

    if (!sha) {
      msgBox.classList.add("hidden");
      pendingValidation = null;
      return null;
    }

    const res = root.GitHubCICD.validateRollbackTarget(sha, allRuns, currentActiveSha);
    pendingValidation = res;
    msgBox.classList.remove("hidden");

    if (!res.valid) {
      msgBox.className = "alert alert-danger";
      msgBox.innerHTML = `<div class="alert-content"><div class="alert-title">Validation Failed</div><p class="alert-text">${root.AppUI.escapeHtml(res.reason)}</p></div>`;
    } else if (res.warning) {
      msgBox.className = "alert alert-warning";
      msgBox.innerHTML = `<div class="alert-content"><div class="alert-title">Target Validated (Warning)</div><p class="alert-text">${root.AppUI.escapeHtml(res.warning)} Resolved SHA: <code>${root.AppUI.escapeHtml(res.resolvedSha)}</code></p></div>`;
    } else {
      msgBox.className = "alert alert-success";
      msgBox.innerHTML = `<div class="alert-content"><div class="alert-title">Eligible Version Verified</div><p class="alert-text">Commit <code>${root.AppUI.escapeHtml(res.resolvedSha.slice(0, 7))}</code> passed CI/CD verification and is ready for rollback.</p></div>`;
    }

    return res;
  }

  function openConfirmModal() {
    const res = validateInputNow();
    if (!res || !res.valid) {
      root.AppUI.showToast(res ? res.reason : "Select or enter a valid target commit SHA first.", "error");
      return;
    }

    const reason = document.getElementById("rollbackReasonInput").value.trim() || "Manual rollback from Smart CI/CD Dashboard";
    const details = document.getElementById("rollbackConfirmDetails");
    details.innerHTML = `
      <span class="kv-key">Repository</span><span class="kv-val mono">${root.AppUI.escapeHtml(currentConfig.owner)}/${root.AppUI.escapeHtml(currentConfig.repo)}</span>
      <span class="kv-key">Target SHA</span><span class="kv-val"><span class="sha-chip">${root.AppUI.escapeHtml(res.resolvedSha)}</span></span>
      <span class="kv-key">Commit Message</span><span class="kv-val">${root.AppUI.escapeHtml(res.matchedRun.commitMessage)}</span>
      <span class="kv-key">Workflow</span><span class="kv-val mono">${root.AppUI.escapeHtml(currentConfig.rollbackWorkflow || "rollback.yml")}</span>
      <span class="kv-key">Reason</span><span class="kv-val">${root.AppUI.escapeHtml(reason)}</span>
    `;

    document.getElementById("rollbackConfirmModal").classList.remove("hidden");
  }

  function closeConfirmModal() {
    document.getElementById("rollbackConfirmModal").classList.add("hidden");
  }

  async function executeRollback() {
    if (!pendingValidation || !pendingValidation.valid) return;
    const targetSha = pendingValidation.resolvedSha;
    const reason = document.getElementById("rollbackReasonInput").value.trim();
    const token = root.GitHubCICD.getAuthToken();
    const box = document.getElementById("rollbackExecutionBox");
    const confirmBtn = document.getElementById("confirmRollbackBtn");

    confirmBtn.disabled = true;
    confirmBtn.textContent = "Dispatching...";

    try {
      const dispatchRes = await root.GitHubCICD.triggerRollbackWorkflow(currentConfig, token, targetSha, reason);
      closeConfirmModal();
      root.AppUI.showToast("Rollback workflow dispatched to GitHub Actions.", "success");

      box.innerHTML = `
        <div class="alert alert-warning">
          <div class="alert-content">
            <div class="alert-title">Rollback Dispatched — Waiting for GitHub Runner</div>
            <p class="alert-text">Workflow <code>${root.AppUI.escapeHtml(dispatchRes.workflow)}</code> was triggered for commit <code>${root.AppUI.escapeHtml(targetSha.slice(0, 7))}</code>. Polling GitHub Actions for live execution status...</p>
          </div>
        </div>
        <div style="margin-top:12px;">
          <a href="${root.AppUI.escapeHtml(dispatchRes.actionsUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm">Open Workflow on GitHub</a>
        </div>
      `;

      // Poll GitHub Actions API after a short delay to catch the newly created rollback run
      if (pollInterval) clearInterval(pollInterval);
      let attempts = 0;
      pollInterval = setInterval(async () => {
        attempts += 1;
        await loadRollbackPage();
        const latestRb = allRuns.find((r) => r.workflowType === "rollback");
        if ((latestRb && (latestRb.overallStatus === "success" || latestRb.overallStatus === "failed") && attempts >= 2) || attempts >= 18) {
          clearInterval(pollInterval);
          pollInterval = null;
        }
      }, 5000);
    } catch (err) {
      closeConfirmModal();
      root.AppUI.showToast("Rollback could not be dispatched. See configuration details.", "error");
      const manualUrl = `https://github.com/${encodeURIComponent(currentConfig.owner)}/${encodeURIComponent(currentConfig.repo)}/actions/workflows/${encodeURIComponent(currentConfig.rollbackWorkflow || "rollback.yml")}`;

      box.innerHTML = `
        <div class="alert alert-danger">
          <div class="alert-content">
            <div class="alert-title">Rollback Dispatch Blocked (Real Error — Not Simulated)</div>
            <p class="alert-text">${root.AppUI.escapeHtml(err.message)}</p>
          </div>
        </div>
        <div class="console-box" style="margin-top:12px;">Required Configuration:
1. Open Repo Settings and provide a GitHub Personal Access Token with 'Actions: Read and write' permission.
2. Ensure .github/workflows/rollback.yml is pushed to branch '${root.AppUI.escapeHtml(currentConfig.defaultBranch || "main")}'.
3. Alternatively, trigger manually via GitHub UI or GitHub CLI:
   gh workflow run ${root.AppUI.escapeHtml(currentConfig.rollbackWorkflow || "rollback.yml")} -f target_sha=${root.AppUI.escapeHtml(targetSha)}</div>
        <div style="margin-top:12px;">
          <a href="${root.AppUI.escapeHtml(manualUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm">Open GitHub Actions Manual Dispatch</a>
        </div>
      `;
    } finally {
      confirmBtn.disabled = false;
      confirmBtn.textContent = "Confirm & Dispatch Rollback";
    }
  }

  async function loadRollbackPage() {
    const data = await root.AppUI.loadRepositoryData({ perPage: 40, jobsLimit: 6 });
    currentConfig = data.config;
    allRuns = data.runs;

    const metrics = root.GitHubCICD.computeDashboardMetrics(allRuns, data.liveInfo);
    currentActiveSha = metrics.currentVersion ? metrics.currentVersion.commitSha : null;

    const successfulRuns = allRuns.filter((r) => r.overallStatus === "success");
    updateAuthNotice();
    populateTargetDropdown(successfulRuns);
    renderEligibleTable(successfulRuns);
    renderRollbackHistory(allRuns);
  }

  document.addEventListener("DOMContentLoaded", () => {
    const select = document.getElementById("rollbackTargetSelect");
    const shaInput = document.getElementById("rollbackShaInput");

    select.addEventListener("change", () => {
      shaInput.value = select.value;
      validateInputNow();
    });
    shaInput.addEventListener("input", validateInputNow);

    document.getElementById("requestRollbackBtn").addEventListener("click", openConfirmModal);
    document.getElementById("confirmRollbackBtn").addEventListener("click", executeRollback);
    document.getElementById("cancelRollbackModalBtn").addEventListener("click", closeConfirmModal);
    document.getElementById("dismissRollbackBtn").addEventListener("click", closeConfirmModal);
    document.getElementById("configureTokenBtn").addEventListener("click", () => root.AppUI.openSettingsModal());

    root.AppUI.init({
      basePath: "..",
      pageKey: "rollback",
      onLoad: loadRollbackPage
    });
  });
})(typeof globalThis !== "undefined" ? globalThis : window);
