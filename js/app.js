/**
 * Smart CI/CD Deployment and Monitoring System
 * Shared Application Shell, Navigation, Theme, Settings Modal & Helpers
 */
(function (root) {
  "use strict";

  const AppUI = {
    refreshCallbacks: [],
    autoRefreshTimer: null,

    init(options) {
      const opts = options || {};
      this.basePath = opts.basePath || ".";
      this.pageKey = opts.pageKey || "dashboard";

      this.applyStoredTheme();
      this.bindSidebarToggle();
      this.bindHeaderActions();
      this.injectSettingsModal();
      this.updateRepoSidebarBadge();
      this.setupAutoRefresh();

      if (typeof opts.onLoad === "function") {
        this.refreshCallbacks.push(opts.onLoad);
        opts.onLoad();
      }
    },

    onRefresh(cb) {
      if (typeof cb === "function") {
        this.refreshCallbacks.push(cb);
      }
    },

    triggerRefresh() {
      this.refreshCallbacks.forEach((cb) => cb());
    },

    applyStoredTheme() {
      const saved = localStorage.getItem(root.GitHubCICD.STORAGE_KEYS.THEME) || "dark";
      document.documentElement.setAttribute("data-theme", saved);
      const btn = document.getElementById("themeToggleBtn");
      if (btn) {
        btn.textContent = saved === "dark" ? "Light Mode" : "Dark Mode";
      }
    },

    toggleTheme() {
      const current = document.documentElement.getAttribute("data-theme") || "dark";
      const next = current === "dark" ? "light" : "dark";
      localStorage.setItem(root.GitHubCICD.STORAGE_KEYS.THEME, next);
      this.applyStoredTheme();
      this.triggerRefresh();
    },

    bindSidebarToggle() {
      const menuBtn = document.getElementById("mobileMenuBtn");
      const sidebar = document.getElementById("sidebar");
      const overlay = document.getElementById("sidebarOverlay");

      if (menuBtn && sidebar && overlay) {
        menuBtn.addEventListener("click", () => {
          sidebar.classList.toggle("open");
          overlay.classList.toggle("open");
        });
        overlay.addEventListener("click", () => {
          sidebar.classList.remove("open");
          overlay.classList.remove("open");
        });
      }
    },

    bindHeaderActions() {
      const refreshBtn = document.getElementById("refreshDataBtn");
      if (refreshBtn) {
        refreshBtn.addEventListener("click", () => {
          root.GitHubCICD.clearApiCache();
          this.triggerRefresh();
        });
      }

      const themeBtn = document.getElementById("themeToggleBtn");
      if (themeBtn) {
        themeBtn.addEventListener("click", () => this.toggleTheme());
      }

      const settingsBtn = document.getElementById("openSettingsBtn");
      if (settingsBtn) {
        settingsBtn.addEventListener("click", () => this.openSettingsModal());
      }
    },

    setupAutoRefresh() {
      const toggle = document.getElementById("autoRefreshToggle");
      if (!toggle) return;

      const enabled = localStorage.getItem(root.GitHubCICD.STORAGE_KEYS.AUTO_REFRESH) === "true";
      toggle.checked = enabled;

      const applyTimer = (isOn) => {
        if (this.autoRefreshTimer) {
          clearInterval(this.autoRefreshTimer);
          this.autoRefreshTimer = null;
        }
        if (isOn) {
          this.autoRefreshTimer = setInterval(() => this.triggerRefresh(), 30000);
        }
      };

      applyTimer(enabled);
      toggle.addEventListener("change", () => {
        localStorage.setItem(root.GitHubCICD.STORAGE_KEYS.AUTO_REFRESH, String(toggle.checked));
        applyTimer(toggle.checked);
        this.showToast(
          toggle.checked ? "Auto-refresh enabled (every 30s)." : "Auto-refresh disabled.",
          "info"
        );
      });
    },

    updateRepoSidebarBadge() {
      const cfg = root.GitHubCICD.getConfig();
      const el = document.getElementById("sidebarRepoName");
      if (el) {
        el.textContent = cfg.owner && cfg.repo
          ? `${cfg.owner}/${cfg.repo}`
          : "Not Configured";
      }
    },

    setConnectionStatus(state, label) {
      const dot = document.getElementById("connectionDot");
      const text = document.getElementById("connectionText");
      if (dot) {
        dot.className = `dot ${state || "neutral"}`;
      }
      if (text) {
        text.textContent = label || "Not Connected";
      }
    },

    setLoading(isLoading) {
      const bar = document.getElementById("globalLoadingBar");
      if (bar) {
        bar.classList.toggle("hidden", !isLoading);
      }
    },

    injectSettingsModal() {
      if (document.getElementById("repoSettingsModal")) return;

      const modalHtml = `
        <div id="repoSettingsModal" class="modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="settingsModalTitle">
          <div class="modal-dialog">
            <div class="modal-header">
              <h3 id="settingsModalTitle" class="modal-title">GitHub Repository &amp; API Settings</h3>
              <button type="button" class="btn btn-sm" id="closeSettingsModalBtn">Close</button>
            </div>
            <form id="repoSettingsForm">
              <div class="modal-body" style="display:flex;flex-direction:column;gap:14px;">
                <div class="alert alert-info">
                  <div class="alert-content">
                    <div class="alert-title">Public &amp; Private Repository Support</div>
                    <p class="alert-text">
                      Public repositories work without a token. Add a GitHub Personal Access Token only if your repository is private or if you want to trigger rollbacks directly from this dashboard. Tokens are never hardcoded or committed.
                    </p>
                  </div>
                </div>
                <div class="form-grid">
                  <div class="form-group">
                    <label class="form-label" for="cfgOwner">Repository Owner *</label>
                    <input class="form-control" id="cfgOwner" type="text" placeholder="e.g. your-username" required />
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="cfgRepo">Repository Name *</label>
                    <input class="form-control" id="cfgRepo" type="text" placeholder="e.g. smart-cicd-system" required />
                  </div>
                </div>
                <div class="form-grid">
                  <div class="form-group">
                    <label class="form-label" for="cfgBranch">Default Branch</label>
                    <input class="form-control" id="cfgBranch" type="text" placeholder="main" />
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="cfgCiWorkflow">CI/CD Workflow File</label>
                    <input class="form-control" id="cfgCiWorkflow" type="text" placeholder="ci-cd.yml" />
                  </div>
                </div>
                <div class="form-group">
                  <label class="form-label" for="cfgRollbackWorkflow">Rollback Workflow File</label>
                  <input class="form-control" id="cfgRollbackWorkflow" type="text" placeholder="rollback.yml" />
                </div>
                <div class="form-group">
                  <label class="form-label" for="cfgToken">GitHub Personal Access Token (Optional)</label>
                  <input class="form-control" id="cfgToken" type="password" autocomplete="off" placeholder="ghp_... or github_pat_..." />
                  <span class="form-hint">Required permissions for Rollback dispatch: Actions (Read &amp; Write). Leave blank to keep existing or use unauthenticated mode.</span>
                </div>
                <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--text-secondary);cursor:pointer;">
                  <input type="checkbox" id="cfgPersistToken" />
                  Remember token in browser localStorage (unchecked = sessionStorage only)
                </label>
              </div>
              <div class="modal-footer">
                <button type="button" class="btn" id="clearTokenBtn">Clear Token</button>
                <button type="submit" class="btn btn-primary">Save &amp; Connect</button>
              </div>
            </form>
          </div>
        </div>
      `;

      document.body.insertAdjacentHTML("beforeend", modalHtml);

      const modal = document.getElementById("repoSettingsModal");
      const closeBtn = document.getElementById("closeSettingsModalBtn");
      const clearBtn = document.getElementById("clearTokenBtn");
      const form = document.getElementById("repoSettingsForm");

      closeBtn.addEventListener("click", () => modal.classList.add("hidden"));
      modal.addEventListener("click", (e) => {
        if (e.target === modal) modal.classList.add("hidden");
      });

      clearBtn.addEventListener("click", () => {
        root.GitHubCICD.clearAuthToken();
        document.getElementById("cfgToken").value = "";
        this.showToast("Stored GitHub token cleared.", "info");
      });

      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const owner = document.getElementById("cfgOwner").value.trim();
        const repo = document.getElementById("cfgRepo").value.trim();
        const defaultBranch = document.getElementById("cfgBranch").value.trim() || "main";
        const ciWorkflow = document.getElementById("cfgCiWorkflow").value.trim() || "ci-cd.yml";
        const rollbackWorkflow = document.getElementById("cfgRollbackWorkflow").value.trim() || "rollback.yml";
        const tokenInput = document.getElementById("cfgToken").value.trim();
        const persist = document.getElementById("cfgPersistToken").checked;

        root.GitHubCICD.saveConfig({ owner, repo, defaultBranch, ciWorkflow, rollbackWorkflow });
        if (tokenInput) {
          root.GitHubCICD.saveAuthToken(tokenInput, persist);
        }

        this.updateRepoSidebarBadge();
        root.GitHubCICD.clearApiCache();
        modal.classList.add("hidden");
        this.showToast(`Connected to ${owner}/${repo}.`, "success");
        this.triggerRefresh();
      });
    },

    openSettingsModal() {
      const modal = document.getElementById("repoSettingsModal");
      if (!modal) return;
      const cfg = root.GitHubCICD.getConfig();
      const token = root.GitHubCICD.getAuthToken();

      document.getElementById("cfgOwner").value = cfg.owner || "";
      document.getElementById("cfgRepo").value = cfg.repo || "";
      document.getElementById("cfgBranch").value = cfg.defaultBranch || "main";
      document.getElementById("cfgCiWorkflow").value = cfg.ciWorkflow || "ci-cd.yml";
      document.getElementById("cfgRollbackWorkflow").value = cfg.rollbackWorkflow || "rollback.yml";
      document.getElementById("cfgToken").value = token || "";
      document.getElementById("cfgPersistToken").checked = Boolean(
        localStorage.getItem(root.GitHubCICD.STORAGE_KEYS.TOKEN_LOCAL)
      );

      modal.classList.remove("hidden");
    },

    renderStatusBadge(normalized, label) {
      const map = {
        success: "badge-success",
        failed: "badge-failed",
        progress: "badge-progress",
        neutral: "badge-neutral"
      };
      const cls = map[normalized] || "badge-neutral";
      const safeLabel = this.escapeHtml(label || normalized || "Unknown");
      return `<span class="badge ${cls}"><span class="dot ${normalized || "neutral"}"></span>${safeLabel}</span>`;
    },

    formatDateTime(isoString) {
      if (!isoString) return "—";
      const dt = new Date(isoString);
      if (Number.isNaN(dt.getTime())) return "—";
      return dt.toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      });
    },

    formatDuration(seconds) {
      if (seconds === null || seconds === undefined) return "—";
      if (seconds < 60) return `${seconds}s`;
      const mins = Math.floor(seconds / 60);
      const rem = seconds % 60;
      return `${mins}m ${rem}s`;
    },

    escapeHtml(str) {
      return String(str === null || str === undefined ? "" : str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    },

    showToast(message, type) {
      let container = document.getElementById("toastContainer");
      if (!container) {
        container = document.createElement("div");
        container.id = "toastContainer";
        container.className = "toast-container";
        document.body.appendChild(container);
      }
      const toast = document.createElement("div");
      toast.className = `toast ${type || "info"}`;
      toast.textContent = message;
      container.appendChild(toast);
      setTimeout(() => {
        toast.remove();
      }, 4500);
    },

    /**
     * Loads real workflow runs & live deployment manifest, handling unconfigured & error banners cleanly.
     */
    async loadRepositoryData(options) {
      const cfg = root.GitHubCICD.getConfig();
      const token = root.GitHubCICD.getAuthToken();
      const bannerEl = document.getElementById("repoStatusBanner");

      this.setLoading(true);
      const liveInfo = await root.GitHubCICD.fetchDeploymentInfo(this.basePath);

      if (!root.GitHubCICD.isRepoConfigured(cfg)) {
        this.setLoading(false);
        this.setConnectionStatus("neutral", "Repository Not Configured");
        if (bannerEl) {
          bannerEl.className = "alert alert-warning";
          bannerEl.classList.remove("hidden");
          bannerEl.innerHTML = `
            <div class="alert-content">
              <div class="alert-title">GitHub Repository Not Connected</div>
              <p class="alert-text">
                Configure your GitHub repository owner and name to load live GitHub Actions workflow runs, build/test statuses, commit tracking, and rollback targets. No simulated or fake deployment data is displayed.
              </p>
            </div>
            <button type="button" class="btn btn-primary btn-sm" id="bannerConfigureBtn">Configure Repository</button>
          `;
          const btn = document.getElementById("bannerConfigureBtn");
          if (btn) btn.addEventListener("click", () => this.openSettingsModal());
        }
        return { configured: false, config: cfg, runs: [], liveInfo, error: null };
      }

      try {
        const result = await root.GitHubCICD.fetchAllWorkflowRuns(cfg, token, options);
        this.setLoading(false);
        this.setConnectionStatus("success", `Connected: ${cfg.owner}/${cfg.repo}`);
        if (bannerEl) bannerEl.classList.add("hidden");
        return {
          configured: true,
          config: cfg,
          runs: result.runs,
          rateLimit: result.rateLimit,
          liveInfo,
          error: null
        };
      } catch (err) {
        this.setLoading(false);
        this.setConnectionStatus("failed", "API Error");
        if (bannerEl) {
          bannerEl.className = "alert alert-danger";
          bannerEl.classList.remove("hidden");
          bannerEl.innerHTML = `
            <div class="alert-content">
              <div class="alert-title">Unable to Fetch GitHub Actions Data</div>
              <p class="alert-text">${this.escapeHtml(err.message)}</p>
            </div>
            <button type="button" class="btn btn-sm" id="bannerRetrySettingsBtn">Repository Settings</button>
          `;
          const btn = document.getElementById("bannerRetrySettingsBtn");
          if (btn) btn.addEventListener("click", () => this.openSettingsModal());
        }
        return { configured: true, config: cfg, runs: [], liveInfo, error: err };
      }
    }
  };

  root.AppUI = AppUI;
})(typeof globalThis !== "undefined" ? globalThis : window);
