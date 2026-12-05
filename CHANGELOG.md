# Changelog

## v0.1.1 — 2026-12-05

Generalized interview question bank into a reusable template; sanitization gate now reads a private local term list and rejects encoded word lists; minor wording cleanup.

## v0.1.0 — 2026-12-05

Initial public release of **evidence-first-skills**.

### Added
- `skills/proposal-review`: 8-dimension proposal review contract + standalone HTML report generator (`render_review.py`).
- `skills/notes-to-human-html`: De-AI human-voiced brief rewriting guide + 7-theme single-file HTML generator (`render_html_brief.py`).
- `skills/workspace-organizer`: Read-only incremental filesystem scanner (`inventory-source.mjs`), SHA-256 frozen-plan validator (`check-plan.mjs`), and safety-guarded execution preview (`execute-plan.mjs`).
- `skills/evidence-interviewer`: Claim-ledger interview question designer, dynamic single-step follow-up logic, and N/A-honest rubric.
- `skills/polish-prompt`: 8-dimension AI efficiency prompt refiner with explicit missing-context placeholders.
- `examples/`: Reproducible sample JSON inputs and rendered standalone HTML previews.
- `tests/`: Automated Python/Node test suites and repository sanitization gate.
