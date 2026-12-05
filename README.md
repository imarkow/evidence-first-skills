# evidence-first-skills

> **Stop AI agents from fabricating context, silently overwriting files, and writing generic buzzword fluff.**
> A suite of **evidence-first, preview-by-default, human-voiced** Agent Skills compatible with **Claude Code**, **OpenAI Codex**, **Cursor**, and **Antigravity**.

**English** · [简体中文](README.zh-CN.md)

---

## Why This Repository?

When using coding agents for real-world product reviews, technical briefs, workspace maintenance, or hiring loops, three failure modes show up repeatedly:

1. **Confident Fabrication**: When context is missing, agents guess tech stacks, dates, or acceptance status instead of marking explicit gaps.
2. **Opaque Side Effects**: Asking an agent to organize folders or update drafts often causes silent overwrites or destructive moves.
3. **AI-Sounding Output**: Generated summaries and reviews are packed with hollow slogans rather than crisp, grounded observations.

**`evidence-first-skills`** turns battle-tested personal workflows into portable skill packages combining **declarative contracts (`SKILL.md`)**, **deterministic local scripts (`scripts/`)**, and **progressive-disclosure references (`references/`)**.

---

## Core Design Principles

- **Evidence-First Epistemology**: Strictly separate *verified facts*, *scoped observations*, *inferences*, and *unverified gaps*. Missing parameters stay explicit placeholders (`【待补充】` / `[TBD]`).
- **Preview-by-Default Safety**: Directory organization and batch operations output read-only inventories and SHA-256 frozen plans first—apply/rollback flags are explicitly disabled by default until verified.
- **De-AI Human Voice**: Plain, grounded prose tailored for real colleagues and decision-makers, stripping template hype.
- **Self-Contained Deliverables**: Deterministic Python/Node.js renderers generate single-file, mobile-friendly HTML artifacts with built-in static validation and zero server or third-party package dependencies.

---

## Included Skills

| Skill | Purpose | Deterministic Tooling & Mechanics | Input → Output |
|---|---|---|---|
| [`proposal-review`](skills/proposal-review/SKILL.md) | 8-dimension review for PRDs, specs & prototypes | `location -> status -> reason -> action -> acceptance` rubric + [`render_review.py`](skills/proposal-review/scripts/render_review.py) | Proposal / PRD → Prioritized action ledger + interactive HTML report |
| [`notes-to-human-html`](skills/notes-to-human-html/SKILL.md) | Turn messy notes into de-AI single-file HTML briefs | 7 visual themes (`dune`, `swiss`, `executive`, `finance`, `magazine`, `notion`, `lab`) + [`render_html_brief.py`](skills/notes-to-human-html/scripts/render_html_brief.py) | Raw notes / transcript → Mobile-ready standalone HTML brief |
| [`workspace-organizer`](skills/workspace-organizer/SKILL.md) | Safe local document-family inventory & plan verification | Metadata-only scanner [`inventory-source.mjs`](skills/workspace-organizer/scripts/inventory-source.mjs) + SHA-256 validator [`check-plan.mjs`](skills/workspace-organizer/scripts/check-plan.mjs) | Scattered folders & versions → Deduplication & routing preview |
| [`evidence-interviewer`](skills/evidence-interviewer/SKILL.md) | Evidence-led interview design & follow-ups | 5–8 item *Claim Ledger*, `N/A`-honest 1/3/5 rubric, single-question high-gain follow-ups | Resume + JD / transcript → Targeted probes & evidence-backed rubric |
| [`polish-prompt`](skills/polish-prompt/SKILL.md) | Cross-platform prompt refiner aligned to 8 common AI collaboration dimensions | Explicit placeholders for missing context without altering user intent | Casual one-line request → Structured, copy-ready prompt |

---

## Workflow Overview

```mermaid
flowchart LR
    Raw["Casual Prompt / Raw Notes / Drafts"] -->|"polish-prompt"| Prompt["Structured High-Signal Prompt"]
    Raw -->|"notes-to-human-html"| Brief["De-AI Single-File HTML Brief"]
    Doc["PRDs / Specs / Prototypes"] -->|"proposal-review"| Review["8-Dimension Review + Interactive HTML"]
    Files["Scattered Local Folders & Versions"] -->|"workspace-organizer"| Plan["Read-Only Inventory & Frozen SHA-256 Plan"]
    CV["Candidate Resume + JD"] -->|"evidence-interviewer"| Ledger["Claim Ledger + High-Gain Follow-ups"]
```

---

## Quick Start

### Prerequisites
- **Python 3.9+** (standard library only, zero `pip` dependencies)
- **Node.js 18+** (for `workspace-organizer` inventory, plan validation & test suite)

### Installation

Clone the repository and copy or symlink the skills into your agent's skill directory:

```bash
git clone https://github.com/imarkow/evidence-first-skills.git
cd evidence-first-skills

# Option 1: Project-scoped (OpenAI Codex / Antigravity / .agents standard)
mkdir -p /path/to/your-project/.agents/skills
cp -R skills/* /path/to/your-project/.agents/skills/

# Option 2: Global Claude Code (symlink for easy git pull updates)
mkdir -p ~/.claude/skills
ln -s "$(pwd)/skills/"* ~/.claude/skills/

# Option 3: Global .agents (Cursor / Codex)
mkdir -p ~/.agents/skills
ln -s "$(pwd)/skills/"* ~/.agents/skills/
```

---

## Standalone Script & Test Verification

Try the included sample renderers and run the full test & sanitization suites locally:

```bash
# 1. Render sample single-file HTML outputs
python3 skills/notes-to-human-html/scripts/render_html_brief.py \
  --content examples/brief-sample.json \
  --style executive \
  --output /tmp/brief-executive.html

python3 skills/proposal-review/scripts/render_review.py \
  --input examples/review-sample.json \
  --output /tmp/proposal-review.html

# 2. Run Python unit tests (skill contracts, link integrity, HTML renderers)
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p "test_*.py" -v

# 3. Run Node.js safety & policy tests for workspace-organizer
node --test skills/workspace-organizer/tests/*.test.mjs

# 4. Run repository sanitization check
bash tests/check_sanitization.sh

# Optional: require a private local term list (.sanitize-terms.local.txt, git-ignored)
SANITIZE_STRICT=1 bash tests/check_sanitization.sh
```

> **Private term list**: Place optional local-only exclusions in `.sanitize-terms.local.txt` (git-ignored and never committed). Set `SANITIZE_STRICT=1` in CI or local hooks to fail if the file is missing.

Sample rendered previews generated from `examples/` are also committed in [`examples/human-brief-executive.html`](examples/human-brief-executive.html) and [`examples/proposal-review-sample.html`](examples/proposal-review-sample.html).

---

## Repository Structure

```text
evidence-first-skills/
├── README.md
├── README.zh-CN.md
├── LICENSE
├── CHANGELOG.md
├── .gitignore
├── skills/
│   ├── proposal-review/
│   ├── notes-to-human-html/
│   ├── workspace-organizer/
│   ├── evidence-interviewer/
│   └── polish-prompt/
├── examples/
│   ├── brief-sample.json
│   ├── human-brief-executive.html
│   ├── review-sample.json
│   └── proposal-review-sample.html
└── tests/
    ├── check_sanitization.sh
    └── test_suite.py
```

---

## Non-Goals & Boundaries

- **Human-in-the-loop decisions**: Skills produce structured evidence and recommendations; final approval, hiring decisions, and destructive file operations remain strictly human-authorized.
- **Local-first & zero telemetry**: Bundled scripts run completely offline without external API keys or network calls.
- **Honest verification states**: Output generation, static syntax checks, and live browser rendering are tracked and reported separately.

---

## License

Released under the [MIT License](LICENSE).
