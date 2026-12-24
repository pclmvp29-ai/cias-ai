#!/usr/bin/env python3
"""
Smart CI/CD Deployment and Monitoring System
Automated File Validation, YAML Workflow Check & Build Verification Tests

Run locally or in CI:
    python tests/validate_project.py
"""

import json
import re
import shutil
import sys
import tempfile
import unittest
from html.parser import HTMLParser
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "scripts"))

import build as build_script  # noqa: E402


class TagBalanceParser(HTMLParser):
    """Lightweight HTML parser to validate basic HTML structure and collect asset links."""

    VOID_TAGS = {
        "area", "base", "br", "col", "embed", "hr", "img", "input",
        "link", "meta", "param", "source", "track", "wbr"
    }

    def __init__(self):
        super().__init__()
        self.stack = []
        self.refs = []
        self.has_title = False

    def handle_starttag(self, tag, attrs):
        t = tag.lower()
        if t == "title":
            self.has_title = True
        if t not in self.VOID_TAGS:
            self.stack.append(t)
        for key, val in attrs:
            if key in ("href", "src") and val:
                self.refs.append(val.strip())

    def handle_endtag(self, tag):
        t = tag.lower()
        if t in self.VOID_TAGS:
            return
        if t in self.stack:
            while self.stack:
                popped = self.stack.pop()
                if popped == t:
                    break


class TestApplicationFiles(unittest.TestCase):
    """Validate existence, structure, links, and secret hygiene across project files."""

    REQUIRED_FILES = [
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
        "scripts/build.py",
        ".github/workflows/ci-cd.yml",
        ".github/workflows/rollback.yml",
        "README.md",
        ".gitignore",
    ]

    def test_required_files_exist_and_non_empty(self):
        for rel in self.REQUIRED_FILES:
            path = REPO_ROOT / rel
            self.assertTrue(path.is_file(), f"Missing required file: {rel}")
            self.assertGreater(path.stat().st_size, 0, f"File is empty: {rel}")

    def test_html_pages_valid_and_links_resolve(self):
        html_files = [REPO_ROOT / "index.html", *(REPO_ROOT / "pages").glob("*.html")]
        self.assertEqual(len(html_files), 6, "Expected 6 HTML pages.")

        for html_path in html_files:
            text = html_path.read_text(encoding="utf-8")
            self.assertIn("<!DOCTYPE html>", text, f"Missing DOCTYPE in {html_path.name}")
            parser = TagBalanceParser()
            parser.feed(text)
            self.assertTrue(parser.has_title, f"Missing <title> in {html_path.name}")
            self.assertEqual(
                parser.stack,
                [],
                f"Unclosed HTML tags in {html_path.name}: {parser.stack}",
            )

            for ref in parser.refs:
                if ref.startswith(("#", "http://", "https://", "mailto:")):
                    continue
                target = (html_path.parent / ref.split("?")[0].split("#")[0]).resolve()
                self.assertTrue(
                    target.exists(),
                    f"Broken link '{ref}' in {html_path.relative_to(REPO_ROOT)}",
                )

    def test_deployment_manifest_template_is_valid_json(self):
        manifest_path = REPO_ROOT / "data" / "deployment-info.json"
        data = json.loads(manifest_path.read_text(encoding="utf-8"))
        self.assertIn("deployed", data)
        self.assertIsInstance(data["deployed"], bool)
        self.assertFalse(data["deployed"], "Template manifest must not fabricate a deployment.")

    def test_no_hardcoded_secrets_in_frontend(self):
        secret_patterns = [
            re.compile(r"ghp_[A-Za-z0-9]{20,}"),
            re.compile(r"github_pat_[A-Za-z0-9_]{20,}"),
            re.compile(r"gho_[A-Za-z0-9]{20,}"),
        ]
        for folder in ("js", "pages"):
            for file_path in (REPO_ROOT / folder).rglob("*"):
                if file_path.is_file():
                    content = file_path.read_text(encoding="utf-8")
                    for pat in secret_patterns:
                        self.assertIsNone(
                            pat.search(content),
                            f"Potential hardcoded token found in {file_path}",
                        )


class TestGitHubWorkflows(unittest.TestCase):
    """Validate YAML syntax hygiene and CI/CD & Rollback pipeline conditions."""

    def _check_yaml_basics(self, path: Path):
        text = path.read_text(encoding="utf-8")
        for idx, line in enumerate(text.splitlines(), start=1):
            self.assertNotIn("\t", line, f"Tab character found in YAML {path.name}:{idx}")
        # If PyYAML is available, perform full YAML parse
        try:
            import yaml  # type: ignore
            parsed = yaml.safe_load(text)
            self.assertIsInstance(parsed, dict)
            return parsed
        except ImportError:
            return None

    def test_cicd_workflow_stages_and_deployment_gate(self):
        wf_path = REPO_ROOT / ".github" / "workflows" / "ci-cd.yml"
        parsed = self._check_yaml_basics(wf_path)
        text = wf_path.read_text(encoding="utf-8")

        self.assertIn("push:", text)
        self.assertIn("- main", text)
        self.assertIn("pages: write", text)
        self.assertIn("id-token: write", text)
        self.assertIn("actions/checkout@v4", text)
        self.assertIn("tests/validate_project.py", text)
        self.assertIn("tests/test_dashboard_logic.mjs", text)
        self.assertIn("scripts/build.py", text)
        self.assertIn("decision_gate:", text)
        self.assertIn("needs.source_and_ci.result == 'success'", text)
        self.assertIn("actions/upload-pages-artifact@v3", text)
        self.assertIn("actions/deploy-pages@v4", text)

        if parsed is not None:
            # PyYAML parses unquoted `on:` as boolean True in YAML 1.1
            on_block = parsed.get("on") or parsed.get(True)
            self.assertIsNotNone(on_block, "Missing 'on' trigger block in ci-cd.yml")
            self.assertIn("push", on_block)
            self.assertIn("deploy_pages", parsed["jobs"])

    def test_rollback_workflow_conditions_and_validation(self):
        rb_path = REPO_ROOT / ".github" / "workflows" / "rollback.yml"
        parsed = self._check_yaml_basics(rb_path)
        text = rb_path.read_text(encoding="utf-8")

        self.assertIn("workflow_dispatch:", text)
        self.assertIn("target_sha:", text)
        self.assertIn("rev-parse", text)
        self.assertIn("--verify", text)
        self.assertIn("actions/runs?head_sha=", text)
        self.assertIn("conclusion", text)
        self.assertIn("actions/deploy-pages@v4", text)
        self.assertIn("--is-rollback", text)

        if parsed is not None:
            on_block = parsed.get("on") or parsed.get(True)
            self.assertIn("workflow_dispatch", on_block)
            inputs = on_block["workflow_dispatch"]["inputs"]
            self.assertIn("target_sha", inputs)
            self.assertTrue(inputs["target_sha"]["required"])


class TestBuildVerification(unittest.TestCase):
    """Test static site build packaging and failure detection."""

    def test_build_packages_clean_site_and_manifest(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            out_dir = Path(tmpdir) / "_site"

            class Args:
                source = str(REPO_ROOT)
                output = str(out_dir)
                sha = "abcdef1234567890abcdef1234567890abcdef12"
                commit_message = "Test verified build"
                branch = "main"
                run_id = "99999"
                run_number = "42"
                actor = "ci-tester"
                event = "push"
                workflow = "ci-cd.yml"
                is_rollback = False
                rollback_reason = ""
                mark_deployed = True

            build_script.build_site(Args())

            self.assertTrue((out_dir / "index.html").is_file())
            self.assertTrue((out_dir / ".nojekyll").is_file())
            self.assertFalse((out_dir / "tests").exists(), "Test files should not be published.")

            manifest = json.loads((out_dir / "data" / "deployment-info.json").read_text(encoding="utf-8"))
            self.assertTrue(manifest["deployed"])
            self.assertEqual(manifest["short_sha"], "abcdef1")
            self.assertEqual(manifest["run_number"], 42)
            self.assertFalse(manifest["is_rollback"])

    def test_build_verification_detects_broken_html_link(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            site_dir = Path(tmpdir)
            (site_dir / "index.html").write_text(
                '<!DOCTYPE html><html><head><title>Broken</title></head>'
                '<body><script src="./js/nonexistent.js"></script></body></html>',
                encoding="utf-8",
            )
            errors = build_script.verify_built_html_links(site_dir)
            self.assertEqual(len(errors), 1)
            self.assertIn("nonexistent.js", errors[0])

    def test_build_fails_when_required_file_is_missing(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            empty_src = Path(tmpdir) / "empty_repo"
            empty_src.mkdir()

            class Args:
                source = str(empty_src)
                output = str(Path(tmpdir) / "_site")
                sha = ""
                commit_message = ""
                branch = "main"
                run_id = ""
                run_number = ""
                actor = ""
                event = ""
                workflow = "ci-cd.yml"
                is_rollback = False
                rollback_reason = ""
                mark_deployed = False

            with self.assertRaises(FileNotFoundError):
                build_script.build_site(Args())


if __name__ == "__main__":
    unittest.main(verbosity=2)
