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
      const session = root.GitHubCICD.getUserSession();
      const settingsBtn = document.getElementById("openSettingsBtn");

      if (settingsBtn) {
        settingsBtn.textContent = session && session.user
          ? `@${session.user.login}`
          : "GitHub Sign In";
      }

      const footer = document.querySelector(".sidebar-footer");
      if (!footer) return;

      const currentFull = cfg.owner && cfg.repo ? `${cfg.owner}/${cfg.repo}` : "";
      if (session && session.user) {
        const repos = Array.isArray(session.repos) ? session.repos : [];
        const optionsHtml = repos.length > 0
          ? repos.map((r) => {
              const selected = r.fullName.toLowerCase() === currentFull.toLowerCase() ? "selected" : "";
              const tag = r.isPrivate ? " (Private)" : "";
              return `<option value="${this.escapeHtml(r.fullName)}" ${selected}>${this.escapeHtml(r.name)}${tag}</option>`;
            }).join("")
          : `<option value="">No repositories found</option>`;

        footer.innerHTML = `
          <div class="repo-pill-card" style="gap:8px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                ${session.user.avatarUrl ? `<img src="${this.escapeHtml(session.user.avatarUrl)}" alt="" style="width:22px;height:22px;border-radius:50%;flex-shrink:0;" />` : ""}
                <span class="mono" style="font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">@${this.escapeHtml(session.user.login)}</span>
              </div>
              <button type="button" id="sidebarSignOutBtn" class="btn btn-sm" style="padding:2px 7px;font-size:11px;">Sign Out</button>
            </div>
            <label for="sidebarRepoSwitcher" class="repo-pill-label" style="margin-top:2px;">Your Repositories (${repos.length})</label>
            <select id="sidebarRepoSwitcher" class="form-control" style="padding:6px 8px;font-size:12px;">
              ${optionsHtml}
            </select>
            <span id="sidebarRepoName" class="repo-pill-name" style="font-size:11px;color:var(--text-muted);">${this.escapeHtml(currentFull || "Not Configured")}</span>
          </div>
        `;

        const switcher = document.getElementById("sidebarRepoSwitcher");
        if (switcher) {
          switcher.addEventListener("change", () => {
            const picked = repos.find((r) => r.fullName === switcher.value);
            if (!picked) return;
            root.GitHubCICD.saveConfig({
              owner: picked.owner,
              repo: picked.name,
              defaultBranch: picked.defaultBranch || "main"
            });
            root.GitHubCICD.clearApiCache();
            this.updateRepoSidebarBadge();
            this.showToast(`Switched to ${picked.fullName}.`, "success");
            this.triggerRefresh();
          });
        }

        const signOutBtn = document.getElementById("sidebarSignOutBtn");
        if (signOutBtn) {
          signOutBtn.addEventListener("click", () => this.signOutGitHubUser());
        }
      } else {
        footer.innerHTML = `
          <div class="repo-pill-card">
            <span class="repo-pill-label">Target Repository</span>
            <span id="sidebarRepoName" class="repo-pill-name">${this.escapeHtml(currentFull || "Not Configured")}</span>
            <button type="button" id="sidebarConnectBtn" class="btn btn-sm" style="margin-top:4px;width:100%;">Connect Your GitHub</button>
          </div>
        `;
        const connectBtn = document.getElementById("sidebarConnectBtn");
        if (connectBtn) {
          connectBtn.addEventListener("click", () => this.openSettingsModal());
        }
      }
    },

    signOutGitHubUser() {
      root.GitHubCICD.clearUserSession();
      root.GitHubCICD.clearAuthToken();
      root.GitHubCICD.resetConfig();
      root.GitHubCICD.clearApiCache();
      this.updateRepoSidebarBadge();
      this.showToast("Signed out of GitHub session.", "info");
      this.triggerRefresh();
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
              <h3 id="settingsModalTitle" class="modal-title">Connect Your GitHub Account &amp; Repository</h3>
              <button type="button" class="btn btn-sm" id="closeSettingsModalBtn">Close</button>
            </div>
            <form id="repoSettingsForm">
              <div class="modal-body" style="display:flex;flex-direction:column;gap:14px;">
                <div class="alert alert-info">
                  <div class="alert-content">
                    <div class="alert-title">Personal Browser Session (Per-User)</div>
                    <p class="alert-text">
                      Sign in with your own GitHub username or Personal Access Token to load <strong>your</strong> repositories and monitor only your account in this browser. Public repos work with username only; private repos, 5,000 req/hr, and Rollback require a token.
                    </p>
                  </div>
                </div>

                <div style="padding:12px;border:1px solid var(--border-default);border-radius:var(--radius-sm);background:var(--bg-surface-elevated);display:flex;flex-direction:column;gap:10px;">
                  <div style="font-size:12.5px;font-weight:600;">Step 1: Sign In with Your GitHub ID</div>
                  <div class="form-grid">
                    <div class="form-group">
                      <label class="form-label" for="cfgGitHubUser">GitHub Username</label>
                      <input class="form-control" id="cfgGitHubUser" type="text" placeholder="e.g. lathika-ai" />
                    </div>
                    <div class="form-group">
                      <label class="form-label" for="cfgToken">Personal Access Token (Optional)</label>
                      <input class="form-control" id="cfgToken" type="password" autocomplete="off" placeholder="github_pat_... or ghp_..." />
                    </div>
                  </div>
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                    <label style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--text-secondary);cursor:pointer;">
                      <input type="checkbox" id="cfgPersistToken" />
                      Remember session in this browser
                    </label>
                    <button type="button" class="btn btn-primary btn-sm" id="loadUserReposBtn">Load My Repositories</button>
                  </div>
                  <div id="cfgRepoPickerGroup" class="form-group hidden">
                    <label class="form-label" for="cfgRepoSelect">Select From Your Repositories</label>
                    <select class="form-control" id="cfgRepoSelect"></select>
                  </div>
                </div>

                <div style="font-size:12.5px;font-weight:600;margin-top:2px;">Step 2: Active Repository &amp; Workflow Config</div>
                <div class="form-grid">
                  <div class="form-group">
                    <label class="form-label" for="cfgOwner">Repository Owner *</label>
                    <input class="form-control" id="cfgOwner" type="text" placeholder="e.g. your-username" required />
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="cfgRepo">Repository Name *</label>
                    <input class="form-control" id="cfgRepo" type="text" placeholder="e.g. my-project" required />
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
              </div>
              <div class="modal-footer">
                <button type="button" class="btn" id="signOutModalBtn">Sign Out / Reset</button>
                <button type="button" class="btn" id="clearTokenBtn">Clear Token</button>
                <button type="submit" class="btn btn-primary">Save &amp; Monitor</button>
              </div>
            </form>
          </div>
        </div>
      `;

      document.body.insertAdjacentHTML("beforeend", modalHtml);

      const modal = document.getElementById("repoSettingsModal");
      const closeBtn = document.getElementById("closeSettingsModalBtn");
      const clearBtn = document.getElementById("clearTokenBtn");
      const signOutBtn = document.getElementById("signOutModalBtn");
      const loadReposBtn = document.getElementById("loadUserReposBtn");
      const repoSelect = document.getElementById("cfgRepoSelect");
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

      signOutBtn.addEventListener("click", () => {
        modal.classList.add("hidden");
        this.signOutGitHubUser();
      });

      repoSelect.addEventListener("change", () => {
        const session = root.GitHubCICD.getUserSession();
        const repos = (session && session.repos) || [];
        const picked = repos.find((r) => r.fullName === repoSelect.value);
        if (picked) {
          document.getElementById("cfgOwner").value = picked.owner;
          document.getElementById("cfgRepo").value = picked.name;
          document.getElementById("cfgBranch").value = picked.defaultBranch || "main";
        }
      });

      loadReposBtn.addEventListener("click", async () => {
        const username = document.getElementById("cfgGitHubUser").value.trim();
        const tokenInput = document.getElementById("cfgToken").value.trim();
        const persist = document.getElementById("cfgPersistToken").checked;

        loadReposBtn.disabled = true;
        loadReposBtn.textContent = "Loading...";
        try {
          const account = await root.GitHubCICD.fetchGitHubUserAndRepos(username, tokenInput);
          if (tokenInput) {
            root.GitHubCICD.saveAuthToken(tokenInput, persist);
          }
          root.GitHubCICD.saveUserSession(account, persist);

          document.getElementById("cfgGitHubUser").value = account.user.login;
          this.populateModalRepoPicker(account.repos, null);

          if (account.repos.length > 0) {
            const first = account.repos[0];
            document.getElementById("cfgOwner").value = first.owner;
            document.getElementById("cfgRepo").value = first.name;
            document.getElementById("cfgBranch").value = first.defaultBranch || "main";
          }

          this.updateRepoSidebarBadge();
          this.showToast(`Signed in as @${account.user.login} (${account.repos.length} repositories loaded).`, "success");
        } catch (err) {
          this.showToast(err.message, "error");
        } finally {
          loadReposBtn.disabled = false;
          loadReposBtn.textContent = "Load My Repositories";
        }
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

    populateModalRepoPicker(repos, activeFullName) {
      const group = document.getElementById("cfgRepoPickerGroup");
      const select = document.getElementById("cfgRepoSelect");
      if (!group || !select) return;

      if (!Array.isArray(repos) || repos.length === 0) {
        group.classList.add("hidden");
        select.innerHTML = "";
        return;
      }

      group.classList.remove("hidden");
      select.innerHTML = repos.map((r) => {
        const selected = activeFullName && r.fullName.toLowerCase() === activeFullName.toLowerCase() ? "selected" : "";
        const vis = r.isPrivate ? "Private" : "Public";
        return `<option value="${this.escapeHtml(r.fullName)}" ${selected}>${this.escapeHtml(r.fullName)} (${vis})</option>`;
      }).join("");
    },

    openSettingsModal() {
      const modal = document.getElementById("repoSettingsModal");
      if (!modal) return;
      const cfg = root.GitHubCICD.getConfig();
      const token = root.GitHubCICD.getAuthToken();
      const session = root.GitHubCICD.getUserSession();

      document.getElementById("cfgGitHubUser").value = (session && session.user && session.user.login) || "";
      document.getElementById("cfgOwner").value = cfg.owner || "";
      document.getElementById("cfgRepo").value = cfg.repo || "";
      document.getElementById("cfgBranch").value = cfg.defaultBranch || "main";
      document.getElementById("cfgCiWorkflow").value = cfg.ciWorkflow || "ci-cd.yml";
      document.getElementById("cfgRollbackWorkflow").value = cfg.rollbackWorkflow || "rollback.yml";
      document.getElementById("cfgToken").value = token || "";
      document.getElementById("cfgPersistToken").checked = Boolean(
        localStorage.getItem(root.GitHubCICD.STORAGE_KEYS.TOKEN_LOCAL) ||
        localStorage.getItem(root.GitHubCICD.STORAGE_KEYS.USER_LOCAL)
      );

      const full = cfg.owner && cfg.repo ? `${cfg.owner}/${cfg.repo}` : "";
      this.populateModalRepoPicker(session && session.repos ? session.repos : [], full);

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
      const hostedRepo = root.GitHubCICD.detectGitHubPagesRepo();
      const matchesHostedRepo = !hostedRepo || (
        hostedRepo.owner.toLowerCase() === cfg.owner.toLowerCase() &&
        hostedRepo.repo.toLowerCase() === cfg.repo.toLowerCase()
      );
      const liveInfo = matchesHostedRepo
        ? await root.GitHubCICD.fetchDeploymentInfo(this.basePath)
        : null;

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
        if (bannerEl) {
          if (result.runs.length === 0) {
            bannerEl.className = "alert alert-info";
            bannerEl.classList.remove("hidden");
            bannerEl.innerHTML = `
              <div class="alert-content">
                <div class="alert-title">No GitHub Actions Runs Found in ${this.escapeHtml(cfg.owner)}/${this.escapeHtml(cfg.repo)}</div>
                <p class="alert-text">
                  This repository is connected, but it has 0 workflow executions in its Actions tab yet. Add a workflow file at <code>.github/workflows/ci-cd.yml</code> in this repository and push to <code>${this.escapeHtml(cfg.defaultBranch || "main")}</code> to start automated CI/CD monitoring.
                </p>
              </div>
              <a href="https://github.com/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/actions" target="_blank" rel="noopener noreferrer" class="btn btn-sm">Open Repo Actions</a>
            `;
          } else {
            bannerEl.classList.add("hidden");
          }
        }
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
