/**
 * Smart CI/CD Deployment and Monitoring System
 * Deployment History Page (Search, Filter, Sort & CSV Export)
 */
(function (root) {
  "use strict";

  let allRuns = [];
  let sortState = { sortBy: "date", sortDir: "desc" };

  function populateBranchFilter(runs) {
    const select = document.getElementById("historyBranchFilter");
    if (!select) return;
    const current = select.value;
    const branches = Array.from(new Set(runs.map((r) => r.branch).filter(Boolean))).sort();

    select.innerHTML = `<option value="all">All Branches</option>` +
      branches.map((b) => `<option value="${root.AppUI.escapeHtml(b)}">${root.AppUI.escapeHtml(b)}</option>`).join("");

    if (branches.includes(current)) {
      select.value = current;
    }
  }

  function getFilteredRows() {
    const search = document.getElementById("historySearch").value;
    const status = document.getElementById("historyStatusFilter").value;
    const branch = document.getElementById("historyBranchFilter").value;
    const type = document.getElementById("historyTypeFilter").value;

    return root.GitHubCICD.filterAndSortHistory(allRuns, {
      search,
      status,
      branch,
      type,
      sortBy: sortState.sortBy,
      sortDir: sortState.sortDir
    });
  }

  function renderHistoryTable() {
    const rows = getFilteredRows();
    const tbody = document.getElementById("historyTableBody");
    const countLabel = document.getElementById("historyCountLabel");

    countLabel.textContent = `${rows.length} deployment record${rows.length === 1 ? "" : "s"}`;

    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="9" class="empty-state">No deployment records match your current search or filter criteria.</td></tr>`;
      return;
    }

    tbody.innerHTML = rows.map((r) => `
      <tr>
        <td class="mono">
          <strong>${root.AppUI.escapeHtml(r.deploymentId)}</strong>
          ${r.workflowType === "rollback" ? '<br><span class="badge badge-info">Rollback</span>' : ""}
        </td>
        <td><span class="sha-chip" title="${root.AppUI.escapeHtml(r.commitSha)}">${root.AppUI.escapeHtml(r.shortSha)}</span></td>
        <td class="truncate" title="${root.AppUI.escapeHtml(r.commitMessage)}">${root.AppUI.escapeHtml(r.commitMessage)}</td>
        <td class="mono">${root.AppUI.escapeHtml(r.branch)}</td>
        <td>${root.AppUI.formatDateTime(r.createdAt)}</td>
        <td>${root.AppUI.renderStatusBadge(r.buildStatus, root.GitHubCICD.getStatusLabel(r.buildStatus))}</td>
        <td>${root.AppUI.renderStatusBadge(r.deployStatus, root.GitHubCICD.getStatusLabel(r.deployStatus))}</td>
        <td class="mono">${root.AppUI.escapeHtml(r.versionLabel)}</td>
        <td>
          <a href="${root.AppUI.escapeHtml(r.htmlUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm">Logs</a>
        </td>
      </tr>
    `).join("");
  }

  function exportCsv() {
    const rows = getFilteredRows();
    if (rows.length === 0) {
      root.AppUI.showToast("No deployment rows available to export.", "warning");
      return;
    }

    const headers = [
      "Deployment ID",
      "Workflow Type",
      "Commit SHA",
      "Commit Message",
      "Branch",
      "Deployment Date",
      "Build Status",
      "Deployment Status",
      "Version Info",
      "GitHub Run URL"
    ];

    const csvEscape = (val) => `"${String(val === null || val === undefined ? "" : val).replace(/"/g, '""')}"`;
    const lines = [
      headers.join(","),
      ...rows.map((r) => [
        r.deploymentId,
        r.workflowType,
        r.commitSha,
        r.commitMessage,
        r.branch,
        r.createdAt,
        r.buildStatus,
        r.deployStatus,
        r.versionLabel,
        r.htmlUrl
      ].map(csvEscape).join(","))
    ];

    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "deployment-history.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function loadHistoryPage() {
    const data = await root.AppUI.loadRepositoryData({ perPage: 50, jobsLimit: 12 });
    allRuns = data.runs;
    populateBranchFilter(allRuns);
    renderHistoryTable();
  }

  document.addEventListener("DOMContentLoaded", () => {
    ["historySearch", "historyStatusFilter", "historyBranchFilter", "historyTypeFilter"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener("input", renderHistoryTable);
        el.addEventListener("change", renderHistoryTable);
      }
    });

    document.querySelectorAll(".data-table th.sortable").forEach((th) => {
      th.addEventListener("click", () => {
        const field = th.getAttribute("data-sort");
        if (sortState.sortBy === field) {
          sortState.sortDir = sortState.sortDir === "asc" ? "desc" : "asc";
        } else {
          sortState.sortBy = field;
          sortState.sortDir = "desc";
        }
        renderHistoryTable();
      });
    });

    const csvBtn = document.getElementById("exportCsvBtn");
    if (csvBtn) csvBtn.addEventListener("click", exportCsv);

    root.AppUI.init({
      basePath: "..",
      pageKey: "history",
      onLoad: loadHistoryPage
    });
  });
})(typeof globalThis !== "undefined" ? globalThis : window);
