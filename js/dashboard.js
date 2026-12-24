/**
 * Smart CI/CD Deployment and Monitoring System
 * Dashboard Overview Page Logic & Canvas Visualizations
 */
(function (root) {
  "use strict";

  const STATUS_COLORS = {
    success: "#10b981",
    failed: "#ef4444",
    progress: "#f59e0b",
    neutral: "#64748b"
  };

  function getCssVar(name, fallback) {
    const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return val || fallback;
  }

  function setupCanvas(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(rect.width || 480, 280);
    const height = Math.max(rect.height || 230, 200);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, width, height };
  }

  function drawDurationBarChart(canvas, runs) {
    if (!canvas) return;
    const { ctx, width, height } = setupCanvas(canvas);
    ctx.clearRect(0, 0, width, height);

    const textMuted = getCssVar("--text-muted", "#64748b");
    const borderSubtle = getCssVar("--border-subtle", "#1f2937");

    const sample = [...runs].slice(0, 12).reverse();
    if (sample.length === 0) {
      ctx.fillStyle = textMuted;
      ctx.font = "13px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("No workflow execution data available yet.", width / 2, height / 2);
      return;
    }

    const pad = { top: 20, right: 16, bottom: 34, left: 42 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const durations = sample.map((r) => Math.max(r.durationSeconds || 1, 1));
    const maxVal = Math.max(...durations, 30);

    // Horizontal gridlines
    ctx.strokeStyle = borderSubtle;
    ctx.lineWidth = 1;
    ctx.fillStyle = textMuted;
    ctx.font = "11px JetBrains Mono, monospace";
    ctx.textAlign = "right";

    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (plotH * i) / 4;
      const val = Math.round(maxVal * (1 - i / 4));
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();
      ctx.fillText(`${val}s`, pad.left - 6, y + 4);
    }

    // Bars
    const slotW = plotW / sample.length;
    const barW = Math.min(28, Math.max(10, slotW * 0.56));

    sample.forEach((run, idx) => {
      const dur = Math.max(run.durationSeconds || 1, 1);
      const barH = Math.max(4, (dur / maxVal) * plotH);
      const x = pad.left + idx * slotW + (slotW - barW) / 2;
      const y = pad.top + plotH - barH;

      ctx.fillStyle = STATUS_COLORS[run.overallStatus] || STATUS_COLORS.neutral;
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(x, y, barW, barH, [4, 4, 0, 0]);
      } else {
        ctx.rect(x, y, barW, barH);
      }
      ctx.fill();

      // X-axis label (#run)
      ctx.fillStyle = textMuted;
      ctx.font = "10.5px JetBrains Mono, monospace";
      ctx.textAlign = "center";
      ctx.fillText(`#${run.runNumber || idx + 1}`, x + barW / 2, height - 12);
    });
  }

  function drawOutcomeDonutChart(canvas, metrics) {
    if (!canvas) return;
    const { ctx, width, height } = setupCanvas(canvas);
    ctx.clearRect(0, 0, width, height);

    const textPrimary = getCssVar("--text-primary", "#f1f5f9");
    const textMuted = getCssVar("--text-muted", "#64748b");

    const total = metrics.totalDeployments || 0;
    const other = Math.max(
      0,
      total - metrics.successfulDeployments - metrics.failedDeployments - metrics.inProgressDeployments
    );

    if (total === 0) {
      ctx.fillStyle = textMuted;
      ctx.font = "13px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Connect a repository to visualize outcomes.", width / 2, height / 2);
      return;
    }

    const segments = [
      { label: "Success", value: metrics.successfulDeployments, color: STATUS_COLORS.success },
      { label: "Failed", value: metrics.failedDeployments, color: STATUS_COLORS.failed },
      { label: "In Progress", value: metrics.inProgressDeployments, color: STATUS_COLORS.progress },
      { label: "Other", value: other, color: STATUS_COLORS.neutral }
    ].filter((s) => s.value > 0);

    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.min(width, height) * 0.36;
    const innerR = radius * 0.62;

    let angle = -Math.PI / 2;
    segments.forEach((seg) => {
      const slice = (seg.value / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, angle, angle + slice);
      ctx.closePath();
      ctx.fillStyle = seg.color;
      ctx.fill();
      angle += slice;
    });

    // Cutout center
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.fillStyle = getCssVar("--bg-surface", "#111827");
    ctx.fill();

    // Center label
    ctx.fillStyle = textPrimary;
    ctx.font = "bold 20px Inter, sans-serif";
    ctx.textAlign = "center";
    const rateLabel = metrics.successRate !== null ? `${metrics.successRate}%` : "—";
    ctx.fillText(rateLabel, cx, cy + 4);

    ctx.fillStyle = textMuted;
    ctx.font = "11px Inter, sans-serif";
    ctx.fillText("Success Rate", cx, cy + 20);
  }

  function renderKpis(metrics) {
    document.getElementById("kpiTotal").textContent = String(metrics.totalDeployments);
    document.getElementById("kpiSuccess").textContent = String(metrics.successfulDeployments);
    document.getElementById("kpiFailed").textContent = String(metrics.failedDeployments);
    document.getElementById("kpiRate").textContent =
      metrics.successRate !== null ? `${metrics.successRate}%` : "—";

    if (metrics.currentVersion) {
      document.getElementById("kpiCurrentVersion").textContent = metrics.currentVersion.shortSha;
      document.getElementById("kpiVersionMeta").textContent =
        metrics.currentVersion.isRollback
          ? `Rollback active (${metrics.currentVersion.branch})`
          : `Branch: ${metrics.currentVersion.branch}`;
    } else {
      document.getElementById("kpiCurrentVersion").textContent = "—";
      document.getElementById("kpiVersionMeta").textContent = "No successful deployment yet";
    }

    document.getElementById("kpiLastTime").textContent =
      metrics.lastDeploymentAt ? root.AppUI.formatDateTime(metrics.lastDeploymentAt) : "—";
  }

  function renderLatestRun(runs) {
    const badgeEl = document.getElementById("latestRunBadge");
    const boxEl = document.getElementById("latestRunSummary");
    if (!runs || runs.length === 0) {
      badgeEl.innerHTML = "";
      boxEl.innerHTML = `
        <div class="empty-state">
          <p class="empty-state-title">No workflow executions found</p>
          <p class="empty-state-text">Push a commit to <code>main</code> or check repository settings.</p>
        </div>`;
      return;
    }

    const latest = runs[0];
    badgeEl.innerHTML = root.AppUI.renderStatusBadge(latest.overallStatus, latest.overallLabel);

    const errBox = latest.stages && latest.stages.failedDetails && latest.stages.failedDetails.length > 0
      ? `<div class="alert alert-danger" style="margin-top:12px;">
           <div class="alert-content">
             <div class="alert-title">Failure Detected</div>
             <p class="alert-text">${root.AppUI.escapeHtml(latest.stages.failedDetails.map((d) => `${d.jobName} -> ${d.stepName}`).join("; "))}</p>
           </div>
         </div>`
      : "";

    boxEl.innerHTML = `
      <div class="kv-list">
        <span class="kv-key">Deployment ID</span>
        <span class="kv-val mono">${root.AppUI.escapeHtml(latest.deploymentId)} (${root.AppUI.escapeHtml(latest.workflowName)})</span>
        <span class="kv-key">Commit SHA</span>
        <span class="kv-val"><span class="sha-chip">${root.AppUI.escapeHtml(latest.shortSha)}</span></span>
        <span class="kv-key">Message</span>
        <span class="kv-val">${root.AppUI.escapeHtml(latest.commitMessage)}</span>
        <span class="kv-key">Build Status</span>
        <span class="kv-val">${root.AppUI.renderStatusBadge(latest.buildStatus, root.GitHubCICD.getStatusLabel(latest.buildStatus))}</span>
        <span class="kv-key">Test Status</span>
        <span class="kv-val">${root.AppUI.renderStatusBadge(latest.testStatus, root.GitHubCICD.getStatusLabel(latest.testStatus))}</span>
        <span class="kv-key">Deploy Status</span>
        <span class="kv-val">${root.AppUI.renderStatusBadge(latest.deployStatus, root.GitHubCICD.getStatusLabel(latest.deployStatus))}</span>
      </div>
      ${errBox}
    `;
  }

  function renderVersionSnapshot(metrics) {
    const box = document.getElementById("versionSnapshotBox");
    if (!metrics.currentVersion) {
      box.innerHTML = `
        <div class="empty-state">
          <p class="empty-state-title">No Deployed Version Yet</p>
          <p class="empty-state-text">Once a CI/CD deployment completes successfully, active and previous SHAs appear here.</p>
        </div>`;
      return;
    }

    const cur = metrics.currentVersion;
    const prev = metrics.previousVersion;

    box.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:14px;">
        <div class="version-box current">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>Currently Deployed</strong>
            <span class="sha-chip">${root.AppUI.escapeHtml(cur.shortSha)}</span>
          </div>
          <div class="text-secondary" style="font-size:13px;">${root.AppUI.escapeHtml(cur.commitMessage)}</div>
          <div class="text-muted" style="font-size:12px;">Deployed: ${root.AppUI.formatDateTime(cur.deployedAt)}</div>
        </div>
        <div class="version-box">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>Previously Deployed</strong>
            <span class="sha-chip">${prev ? root.AppUI.escapeHtml(prev.shortSha) : "None"}</span>
          </div>
          <div class="text-secondary" style="font-size:13px;">${prev ? root.AppUI.escapeHtml(prev.commitMessage) : "No earlier successful commit recorded."}</div>
          <div class="text-muted" style="font-size:12px;">${prev ? `Deployed: ${root.AppUI.formatDateTime(prev.deployedAt)}` : ""}</div>
        </div>
      </div>
    `;
  }

  function renderRecentTable(runs) {
    const tbody = document.getElementById("recentDeploymentsBody");
    if (!runs || runs.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="empty-state">No workflow executions available.</td></tr>`;
      return;
    }

    tbody.innerHTML = runs.slice(0, 8).map((r) => `
      <tr>
        <td class="mono">${root.AppUI.escapeHtml(r.deploymentId)}</td>
        <td><span class="badge ${r.workflowType === "rollback" ? "badge-info" : "badge-neutral"}">${r.workflowType === "rollback" ? "Rollback" : "CI/CD"}</span></td>
        <td><span class="sha-chip">${root.AppUI.escapeHtml(r.shortSha)}</span></td>
        <td class="truncate" title="${root.AppUI.escapeHtml(r.commitMessage)}">${root.AppUI.escapeHtml(r.commitMessage)}</td>
        <td class="mono">${root.AppUI.escapeHtml(r.branch)}</td>
        <td>${root.AppUI.renderStatusBadge(r.buildStatus, root.GitHubCICD.getStatusLabel(r.buildStatus))}</td>
        <td>${root.AppUI.renderStatusBadge(r.deployStatus, root.GitHubCICD.getStatusLabel(r.deployStatus))}</td>
        <td>${root.AppUI.formatDateTime(r.createdAt)}</td>
      </tr>
    `).join("");
  }

  let latestState = { runs: [], metrics: null };

  async function loadDashboard() {
    const data = await root.AppUI.loadRepositoryData({ perPage: 30, jobsLimit: 6 });
    const metrics = root.GitHubCICD.computeDashboardMetrics(data.runs, data.liveInfo);
    latestState = { runs: data.runs, metrics };

    if (!data.configured || data.error) {
      document.getElementById("kpiTotal").textContent = "—";
      document.getElementById("kpiSuccess").textContent = "—";
      document.getElementById("kpiFailed").textContent = "—";
      document.getElementById("kpiRate").textContent = "—";
      document.getElementById("kpiCurrentVersion").textContent =
        data.liveInfo && data.liveInfo.deployed && data.liveInfo.short_sha ? data.liveInfo.short_sha : "—";
      document.getElementById("kpiLastTime").textContent = "—";
    } else {
      renderKpis(metrics);
    }

    renderLatestRun(data.runs);
    renderVersionSnapshot(metrics);
    renderRecentTable(data.runs);
    drawDurationBarChart(document.getElementById("durationChart"), data.runs);
    drawOutcomeDonutChart(document.getElementById("outcomeChart"), metrics);

    const summaryEl = document.getElementById("outcomeSummaryText");
    if (summaryEl) {
      summaryEl.innerHTML = data.runs.length > 0
        ? `<span>Total: <strong>${metrics.totalDeployments}</strong></span>
           <span>Success: <strong class="text-success">${metrics.successfulDeployments}</strong></span>
           <span>Failed: <strong class="text-failed">${metrics.failedDeployments}</strong></span>`
        : `<span class="text-muted">No run outcomes to summarize.</span>`;
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    root.AppUI.init({
      basePath: ".",
      pageKey: "dashboard",
      onLoad: loadDashboard
    });

    window.addEventListener("resize", () => {
      if (latestState.metrics) {
        drawDurationBarChart(document.getElementById("durationChart"), latestState.runs);
        drawOutcomeDonutChart(document.getElementById("outcomeChart"), latestState.metrics);
      }
    });
  });
})(typeof globalThis !== "undefined" ? globalThis : window);
