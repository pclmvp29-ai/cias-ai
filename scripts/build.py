#!/usr/bin/env python3
"""
Smart CI/CD Deployment and Monitoring System
Build Verification, Static Asset Packaging & Deployment Manifest Generator

Packages the production frontend into `_site/` for GitHub Pages deployment
and writes real build/commit metadata into `_site/data/deployment-info.json`.
"""

import argparse
import datetime
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

REQUIRED_PUBLIC_FILES = [
    "index.html",
    "pages/deployments.html",
    "pages/history.html",
    "pages/versions.html",
    "pages/rollback.html",
    "pages/about.html",
    "css/style.css",
    "css/dashboard.css",
    "js/github-api.js",
    "js/app.js",
    "js/dashboard.js",
    "js/deployments.js",
    "js/history.js",
    "js/versions.js",
    "js/rollback.js",
    "data/deployment-info.json",
]

COPY_DIRS = ["pages", "css", "js", "data"]
COPY_FILES = ["index.html"]


def get_git_commit_info(repo_root: Path):
    """Retrieve current commit SHA and subject from Git if available."""
    sha = None
    message = None
    try:
        sha = subprocess.check_output(
            ["git", "rev-parse", "HEAD"], cwd=repo_root, text=True, stderr=subprocess.DEVNULL
        ).strip()
        message = subprocess.check_output(
            ["git", "log", "-1", "--pretty=%s"], cwd=repo_root, text=True, stderr=subprocess.DEVNULL
        ).strip()
    except Exception:
        pass
    return sha, message


def verify_built_html_links(site_dir: Path):
    """Verify every relative href/src attribute in HTML files resolves inside `_site`."""
    errors = []
    attr_pattern = re.compile(r'(?:href|src)=["\']([^"\']+)["\']', re.IGNORECASE)

    for html_file in site_dir.rglob("*.html"):
        content = html_file.read_text(encoding="utf-8")
        for match in attr_pattern.finditer(content):
            ref = match.group(1).strip()
            if (
                not ref
                or ref.startswith("#")
                or ref.startswith("http://")
                or ref.startswith("https://")
                or ref.startswith("mailto:")
            ):
                continue
            target = (html_file.parent / ref.split("?")[0].split("#")[0]).resolve()
            if not target.exists():
                errors.append(
                    f"Broken relative reference '{ref}' in {html_file.relative_to(site_dir)}"
                )
    return errors


def build_site(args):
    repo_root = Path(args.source).resolve()
    output_dir = Path(args.output).resolve()

    # 1. Verify required source files exist before packaging
    missing = [f for f in REQUIRED_PUBLIC_FILES if not (repo_root / f).is_file()]
    if missing:
        raise FileNotFoundError(f"Missing required application files: {', '.join(missing)}")

    # 2. Clean and recreate output directory
    if output_dir.exists():
        shutil.rmtree(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    # 3. Copy production static assets (excluding tests, workflows, scripts)
    for rel_file in COPY_FILES:
        shutil.copy2(repo_root / rel_file, output_dir / rel_file)

    for rel_dir in COPY_DIRS:
        src_dir = repo_root / rel_dir
        if src_dir.is_dir():
            shutil.copytree(src_dir, output_dir / rel_dir)

    # Ensure GitHub Pages serves files directly without Jekyll processing
    (output_dir / ".nojekyll").write_text("", encoding="utf-8")

    # 4. Generate deployment-info.json when triggered in CI or when --mark-deployed is passed
    git_sha, git_msg = get_git_commit_info(repo_root)
    final_sha = args.sha or git_sha
    final_msg = args.commit_message or git_msg

    if args.mark_deployed or args.sha:
        manifest = {
            "deployed": True,
            "message": "Rollback deployment published via GitHub Actions"
            if args.is_rollback
            else "Verified deployment published via GitHub Actions",
            "commit_sha": final_sha,
            "short_sha": final_sha[:7] if final_sha else None,
            "commit_message": final_msg,
            "branch": args.branch,
            "run_id": args.run_id,
            "run_number": int(args.run_number) if args.run_number and args.run_number.isdigit() else args.run_number,
            "actor": args.actor,
            "event": args.event,
            "workflow": args.workflow,
            "is_rollback": bool(args.is_rollback),
            "rollback_reason": args.rollback_reason if args.is_rollback else None,
            "deployed_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        }
        manifest_path = output_dir / "data" / "deployment-info.json"
        manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    # 5. Verify built links inside `_site/`
    link_errors = verify_built_html_links(output_dir)
    if link_errors:
        raise RuntimeError("Build verification failed:\n" + "\n".join(link_errors))

    print(f"[BUILD VERIFIED] Packaged static site into {output_dir}")
    print(f"[BUILD VERIFIED] Commit SHA: {final_sha or 'N/A'} | Rollback: {args.is_rollback}")


def main():
    parser = argparse.ArgumentParser(description="Verify and package Smart CI/CD site for GitHub Pages.")
    parser.add_argument("--source", default=".", help="Repository root directory")
    parser.add_argument("--output", default="_site", help="Build output directory")
    parser.add_argument("--sha", default="", help="Git commit SHA being built")
    parser.add_argument("--commit-message", default="", help="Commit message override")
    parser.add_argument("--branch", default="main", help="Git branch name")
    parser.add_argument("--run-id", default="", help="GitHub Actions run ID")
    parser.add_argument("--run-number", default="", help="GitHub Actions run number")
    parser.add_argument("--actor", default="", help="GitHub actor triggering the run")
    parser.add_argument("--event", default="", help="GitHub event name")
    parser.add_argument("--workflow", default="ci-cd.yml", help="Workflow identifier")
    parser.add_argument("--is-rollback", action="store_true", help="Mark build as a rollback deployment")
    parser.add_argument("--rollback-reason", default="", help="Rollback reason")
    parser.add_argument("--mark-deployed", action="store_true", help="Write deployed=true in manifest")
    args = parser.parse_args()

    try:
        build_site(args)
    except Exception as exc:
        print(f"[BUILD FAILED] {exc}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
