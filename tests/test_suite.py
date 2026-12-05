"""Top-level verification suite for evidence-first-skills."""
from html.parser import HTMLParser
import importlib.util
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest
import urllib.parse

REPO_ROOT = Path(__file__).resolve().parents[1]
SKILLS_DIR = REPO_ROOT / "skills"
EXPECTED_SKILLS = [
    "proposal-review",
    "notes-to-human-html",
    "workspace-organizer",
    "evidence-interviewer",
    "polish-prompt",
]


class ValidatingHTMLParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.scripts = 0
        self.has_title = False

    def handle_starttag(self, tag, attrs):
        if tag == "script":
            self.scripts += 1
        elif tag == "title":
            self.has_title = True


def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, str(path))
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


class SkillPackagingTests(unittest.TestCase):
    def test_all_skills_have_valid_contracts_and_agents_yaml(self):
        for skill in EXPECTED_SKILLS:
            sdir = SKILLS_DIR / skill
            self.assertTrue(sdir.is_dir(), f"Missing skill dir: {sdir}")
            skill_md = sdir / "SKILL.md"
            self.assertTrue(skill_md.is_file(), f"Missing SKILL.md: {skill_md}")
            text = skill_md.read_text(encoding="utf-8")
            m = re.match(r"^---\n(.*?)\n---", text, re.S)
            self.assertIsNotNone(m, f"Missing YAML frontmatter in {skill_md}")
            fm = m.group(1)
            self.assertRegex(fm, rf"(?m)^name:\s*{re.escape(skill)}\s*$")
            self.assertRegex(fm, r"(?m)^description:\s*.+")

            yaml_file = sdir / "agents" / "openai.yaml"
            self.assertTrue(yaml_file.is_file(), f"Missing openai.yaml in {skill}")
            yaml_text = yaml_file.read_text(encoding="utf-8")
            self.assertRegex(yaml_text, r'(?m)^\s*display_name:\s*".+"')
            self.assertRegex(yaml_text, r'(?m)^\s*short_description:\s*".+"')
            self.assertIn(f"${skill}", yaml_text)

    def test_relative_markdown_links_resolve(self):
        md_files = [
            REPO_ROOT / "README.md",
            REPO_ROOT / "README.zh-CN.md",
            *[SKILLS_DIR / s / "SKILL.md" for s in EXPECTED_SKILLS],
        ]
        for md in md_files:
            content = md.read_text(encoding="utf-8")
            for link in re.findall(r"\[[^\]]+\]\(([^)]+)\)", content):
                if link.startswith(("http://", "https://", "#")):
                    continue
                target = md.parent / urllib.parse.unquote(link.split("#")[0])
                self.assertTrue(target.exists(), f"Broken relative link in {md}: {link}")


class ProposalReviewIntegrationTests(unittest.TestCase):
    def test_proposal_review_renderer_suite(self):
        scripts_dir = SKILLS_DIR / "proposal-review" / "scripts"
        sys.path.insert(0, str(scripts_dir))
        try:
            load_module("render_review", scripts_dir / "render_review.py")
            test_mod = load_module("test_renderer", scripts_dir / "test_renderer.py")
            suite = unittest.defaultTestLoader.loadTestsFromModule(test_mod)
            result = unittest.TextTestRunner(verbosity=0).run(suite)
            self.assertTrue(result.wasSuccessful(), f"Failures: {result.failures}, Errors: {result.errors}")
        finally:
            sys.path.pop(0)

    def test_sample_review_json_renders(self):
        script = SKILLS_DIR / "proposal-review" / "scripts" / "render_review.py"
        sample_json = REPO_ROOT / "examples" / "review-sample.json"
        with tempfile.TemporaryDirectory() as tmp:
            out_html = Path(tmp) / "review.html"
            proc = subprocess.run(
                [sys.executable, str(script), "--input", str(sample_json), "--output", str(out_html)],
                capture_output=True,
                text=True,
            )
            self.assertEqual(proc.returncode, 0, proc.stderr)
            html = out_html.read_text(encoding="utf-8")
            parser = ValidatingHTMLParser()
            parser.feed(html)
            self.assertTrue(parser.has_title)
            self.assertEqual(parser.scripts, 1)


class NotesToHumanHtmlTests(unittest.TestCase):
    def test_all_seven_themes_and_xss_escaping(self):
        script = SKILLS_DIR / "notes-to-human-html" / "scripts" / "render_html_brief.py"
        mod = load_module("render_html_brief", script)
        sample = json.loads((REPO_ROOT / "examples" / "brief-sample.json").read_text(encoding="utf-8"))
        sample["headline"] = "<script>alert(1)</script> Brief"

        for style in mod.STYLE_CHOICES:
            html = mod.render(sample, style)
            parser = ValidatingHTMLParser()
            parser.feed(html)
            self.assertTrue(parser.has_title)
            self.assertEqual(parser.scripts, 1, f"Unexpected script count for style={style}")
            self.assertIn("&lt;script&gt;alert(1)&lt;/script&gt;", html)

    def test_cli_brief_renders(self):
        script = SKILLS_DIR / "notes-to-human-html" / "scripts" / "render_html_brief.py"
        sample_json = REPO_ROOT / "examples" / "brief-sample.json"
        with tempfile.TemporaryDirectory() as tmp:
            out_html = Path(tmp) / "brief.html"
            proc = subprocess.run(
                [sys.executable, str(script), "--content", str(sample_json), "--style", "executive", "--output", str(out_html)],
                capture_output=True,
                text=True,
            )
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertIn("Three Habits", out_html.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
