/**
 * Smart CI/CD Deployment and Monitoring System
 * Version Tracking Page Logic
 */
(function (root) {
  "use strict";

  function renderVersionDetails(containerId, ver, emptyText) {
    const el = document.getElementById(containerId);
    if (!ver) {
      el.innerHTML = `<span class="kv-key">Status</span><span class="kv-val text-muted">${emptyText}</span>`;
      return;
    }

    el.innerHTML = `
      <span class="kv-key">Commit SHA</span>
      <span class="kv-val"><span class="sha-chip">${root.AppUI.escapeHtml(ver.commitSha)}</span></span>
      <span class="kv-key">Version Tag</span>
      <span class="kv-val mono">${root.AppUI.escapeHtml(ver.versionLabel || ver.shortSha)}</span>
      <span class="kv-key">Commit Message</span>
      <span class="kv-val">${root.AppUI.escapeHtml(ver.commitMessage)}</span>
      <span class="kv-key">Branch</span>
      <span class="kv-val mono">${root.AppUI.escapeHtml(ver.branch || "main")}</span>
      <span class="kv-key">Deployed At</span>
      <span class="kv-val">${root.AppUI.formatDateTime(ver.deployedAt)}</span>
    `;
  }

  function renderTimeline(runs, currentSha) {
    const container = document.getElementById("versionTimeline");
    const successful = runs.filter((r) => r.overallStatus === "success");

    if (successful.length === 0) {
      container.innerHTML = `<div class="empty-state">No successful deployments recorded yet.</div>`;
      return;
    }

    container.innerHTML = successful.map((r) => {
      const isCurrent = currentSha && r.commitSha === currentSha;
      return `
        <div class="timeline-item">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="sha-chip">${root.AppUI.escapeHtml(r.shortSha)}</span>
              <strong>${root.AppUI.escapeHtml(r.versionLabel)}</strong>
              ${isCurrent ? '<span class="badge badge-success">Active Live Version</span>' : ""}
              ${r.workflowType === "rollback" ? '<span class="badge badge-info">Rollback Release</span>' : ""}
            </div>
            <span class="text-muted" style="font-size:12px;">${root.AppUI.formatDateTime(r.updatedAt || r.createdAt)}</span>
          </div>
          <p style="margin:6px 0 4px;color:var(--text-secondary);">${root.AppUI.escapeHtml(r.commitMessage)}</p>
          <div style="font-size:12px;color:var(--text-muted);">
            Run: <a href="${root.AppUI.escapeHtml(r.htmlUrl)}" target="_blank" rel="noopener noreferrer">${root.AppUI.escapeHtml(r.deploymentId)}</a> | Actor: ${root.AppUI.escapeHtml(r.actor)} | Branch: <code>${root.AppUI.escapeHtml(r.branch)}</code>
          </div>
        </div>
      `;
    }).join("");
  }

  async function loadVersionsPage() {
    const data = await root.AppUI.loadRepositoryData({ perPage: 40, jobsLimit: 5 });
    const metrics = root.GitHubCICD.computeDashboardMetrics(data.runs, data.liveInfo);

    const srcEl = document.getElementById("currentVersionSource");
    if (metrics.currentVersion) {
      srcEl.textContent = metrics.currentVersion.source === "live-manifest"
        ? "Verified via GitHub Pages manifest"
        : "Detected from GitHub Actions API";
    } else {
      srcEl.textContent = "—";
    }

    renderVersionDetails("currentVersionDetails", metrics.currentVersion, "No active deployment detected.");
    renderVersionDetails("previousVersionDetails", metrics.previousVersion, "No earlier successful commit found.");

    const compareLink = document.getElementById("compareCommitsLink");
    if (metrics.currentVersion && metrics.previousVersion && data.config.owner && data.config.repo) {
      compareLink.href = `https://github.com/${encodeURIComponent(data.config.owner)}/${encodeURIComponent(data.config.repo)}/compare/${metrics.previousVersion.commitSha}...${metrics.currentVersion.commitSha}`;
      compareLink.classList.remove("hidden");
    } else {
      compareLink.classList.add("hidden");
    }

    renderTimeline(data.runs, metrics.currentVersion ? metrics.currentVersion.commitSha : null);
  }

  document.addEventListener("DOMContentLoaded", () => {
    root.AppUI.init({
      basePath: "..",
      pageKey: "versions",
      onLoad: loadVersionsPage
    });
  });
})(typeof globalThis !== "undefined" ? globalThis : window);
