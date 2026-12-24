/**
 * Smart CI/CD Deployment and Monitoring System
 * Deployment Monitoring Page (5-Stage Pipeline, Jobs & Error Diagnostics)
 */
(function (root) {
  "use strict";

  let cachedRuns = [];
  let currentConfig = null;

  function renderRunMeta(run) {
    const el = document.getElementById("runMetaGrid");
    const ghBtn = document.getElementById("openInGitHubBtn");

    if (!run) {
      ghBtn.classList.add("hidden");
      el.innerHTML = `
        <div class="empty-state">
          <p class="empty-state-title">No Workflow Executions Available</p>
          <p class="empty-state-text">Push code to <code>main</code> or configure a valid repository to inspect runs.</p>
        </div>`;
      return;
    }

    ghBtn.href = run.htmlUrl;
    ghBtn.classList.remove("hidden");

    el.innerHTML = `
      <div class="form-grid">
        <div class="kv-list">
          <span class="kv-key">Deployment ID</span>
          <span class="kv-val mono">${root.AppUI.escapeHtml(run.deploymentId)}</span>
          <span class="kv-key">Workflow</span>
          <span class="kv-val">${root.AppUI.escapeHtml(run.workflowName)}</span>
          <span class="kv-key">Overall Status</span>
          <span class="kv-val">${root.AppUI.renderStatusBadge(run.overallStatus, run.overallLabel)}</span>
        </div>
        <div class="kv-list">
          <span class="kv-key">Commit SHA</span>
          <span class="kv-val"><span class="sha-chip">${root.AppUI.escapeHtml(run.commitSha)}</span></span>
          <span class="kv-key">Branch / Event</span>
          <span class="kv-val mono">${root.AppUI.escapeHtml(run.branch)} (${root.AppUI.escapeHtml(run.event)})</span>
          <span class="kv-key">Started / Duration</span>
          <span class="kv-val">${root.AppUI.formatDateTime(run.createdAt)} (${root.AppUI.formatDuration(run.durationSeconds)})</span>
        </div>
      </div>
    `;
  }

  function renderPipelineStages(stages) {
    const container = document.getElementById("pipelineStagesContainer");
    const defs = [
      {
        num: "Stage 1",
        title: "Source Code",
        desc: "Detect commits & checkout repo",
        status: stages ? stages.scmStatus : "neutral"
      },
      {
        num: "Stage 2A",
        title: "Build & Validate",
        desc: "File validation & package build",
        status: stages ? stages.buildStatus : "neutral"
      },
      {
        num: "Stage 2B",
        title: "Automated Tests",
        desc: "Unit & pipeline logic checks",
        status: stages ? stages.testStatus : "neutral"
      },
      {
        num: "Stage 3",
        title: "Decision Gate",
        desc: "Block deploy if CI fails",
        status: stages ? stages.decisionStatus : "neutral"
      },
      {
        num: "Stage 4 & 5",
        title: "Deploy & Monitor",
        desc: "GitHub Pages & Audit Summary",
        status: stages ? stages.deployStatus : "neutral"
      }
    ];

    container.innerHTML = defs.map((s) => {
      const label = root.GitHubCICD.getStatusLabel(s.status);
      return `
        <article class="stage-card ${s.status}">
          <div class="stage-header">
            <span class="stage-step-num">${s.num}</span>
            ${root.AppUI.renderStatusBadge(s.status, label)}
          </div>
          <div class="stage-name">${s.title}</div>
          <div class="stage-desc">${s.desc}</div>
        </article>
      `;
    }).join("");
  }

  function renderFailureDiagnostics(stages) {
    const card = document.getElementById("failureDiagnosticsCard");
    const body = document.getElementById("failureDiagnosticsBody");
    const details = (stages && stages.failedDetails) || [];

    if (details.length === 0) {
      card.classList.add("hidden");
      body.innerHTML = "";
      return;
    }

    card.classList.remove("hidden");
    const lines = details.map((d, idx) =>
      `[${idx + 1}] Job: ${d.jobName}\n    Failed Step: ${d.stepName}${d.stepNumber ? ` (Step #${d.stepNumber})` : ""}\n    Conclusion: ${d.conclusion}\n    Completed: ${d.completedAt || "N/A"}\n    Logs URL: ${d.jobUrl}`
    ).join("\n\n");

    body.innerHTML = `
      <div class="alert alert-danger" style="margin-bottom:14px;">
        <div class="alert-content">
          <div class="alert-title">Pipeline Stopped at Verification / Execution Gate</div>
          <p class="alert-text">Deployment to GitHub Pages was halted because ${details.length} failure(s) occurred. Inspect the failing step below and open the job logs on GitHub for full stdout/stderr.</p>
        </div>
      </div>
      <pre class="console-box">${root.AppUI.escapeHtml(lines)}</pre>
    `;
  }

  function renderJobsBreakdown(jobs) {
    const container = document.getElementById("jobsBreakdownContainer");
    if (!jobs || jobs.length === 0) {
      container.innerHTML = `<div class="empty-state">No job step details available for this execution.</div>`;
      return;
    }

    container.innerHTML = jobs.map((job) => {
      const jobNorm = root.GitHubCICD.normalizeStatus(job.status, job.conclusion);
      const jobLabel = root.GitHubCICD.getStatusLabel(jobNorm, job.status, job.conclusion);
      const steps = Array.isArray(job.steps) ? job.steps : [];

      const stepsHtml = steps.length > 0
        ? steps.map((st) => {
            const stNorm = root.GitHubCICD.normalizeStatus(st.status, st.conclusion);
            const stLabel = root.GitHubCICD.getStatusLabel(stNorm, st.status, st.conclusion);
            return `
              <li class="step-item">
                <span>${st.number}. ${root.AppUI.escapeHtml(st.name)}</span>
                ${root.AppUI.renderStatusBadge(stNorm, stLabel)}
              </li>`;
          }).join("")
        : `<li class="step-item"><span class="text-muted">No individual steps reported.</span></li>`;

      return `
        <div class="job-card">
          <div class="job-card-header">
            <div>
              <strong>${root.AppUI.escapeHtml(job.name)}</strong>
              <span class="text-muted" style="margin-left:8px;font-size:12px;">Runner: ${root.AppUI.escapeHtml(job.runner_name || "ubuntu-latest")}</span>
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              ${root.AppUI.renderStatusBadge(jobNorm, jobLabel)}
              ${job.html_url ? `<a href="${root.AppUI.escapeHtml(job.html_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm">Job Logs</a>` : ""}
            </div>
          </div>
          <ul class="step-list">${stepsHtml}</ul>
        </div>
      `;
    }).join("");
  }

  async function inspectRunById(runId) {
    const run = cachedRuns.find((r) => String(r.id) === String(runId)) || cachedRuns[0];
    if (!run) {
      renderRunMeta(null);
      renderPipelineStages(null);
      renderFailureDiagnostics(null);
      renderJobsBreakdown([]);
      return;
    }

    renderRunMeta(run);
    root.AppUI.setLoading(true);
    try {
      const token = root.GitHubCICD.getAuthToken();
      const jobs = await root.GitHubCICD.fetchRunJobs(currentConfig, run.id, token);
      const stages = root.GitHubCICD.extractPipelineStages(
        { status: run.rawStatus, conclusion: run.rawConclusion, html_url: run.htmlUrl },
        jobs
      );
      renderPipelineStages(stages);
      renderFailureDiagnostics(stages);
      renderJobsBreakdown(jobs);
    } catch (_) {
      renderPipelineStages(run.stages);
      renderFailureDiagnostics(run.stages);
      renderJobsBreakdown([]);
    } finally {
      root.AppUI.setLoading(false);
    }
  }

  async function loadMonitoringPage() {
    const data = await root.AppUI.loadRepositoryData({ perPage: 25, jobsLimit: 2 });
    currentConfig = data.config;
    cachedRuns = data.runs;

    const selector = document.getElementById("runSelector");
    if (cachedRuns.length === 0) {
      selector.innerHTML = `<option value="">No workflow runs loaded</option>`;
      inspectRunById(null);
      return;
    }

    const prevSelected = selector.value;
    selector.innerHTML = cachedRuns.map((r) =>
      `<option value="${r.id}">${root.AppUI.escapeHtml(r.deploymentId)} | ${root.AppUI.escapeHtml(r.shortSha)} | ${root.AppUI.escapeHtml(r.overallLabel)} (${root.AppUI.escapeHtml(r.workflowName)})</option>`
    ).join("");

    const targetId = cachedRuns.some((r) => String(r.id) === prevSelected)
      ? prevSelected
      : String(cachedRuns[0].id);
    selector.value = targetId;
    await inspectRunById(targetId);
  }

  document.addEventListener("DOMContentLoaded", () => {
    const selector = document.getElementById("runSelector");
    if (selector) {
      selector.addEventListener("change", () => inspectRunById(selector.value));
    }

    root.AppUI.init({
      basePath: "..",
      pageKey: "deployments",
      onLoad: loadMonitoringPage
    });
  });
})(typeof globalThis !== "undefined" ? globalThis : window);
