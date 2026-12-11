---
name: ars-format-convert
description: ARS academic-paper `format-convert` mode — convert to LaTeX / DOCX
  / PDF / Markdown
disable-model-invocation: true
user-invocable: true
---

The user invoked `/ars-format-convert`. First call the `skill` tool with name `academic-paper` to load that skill (unless it is already loaded in this session), then execute the mode it specifies:

Trigger the `academic-paper` skill in `format-convert` mode. Converts a paper between LaTeX, DOCX (via Pandoc), PDF, or Markdown, and converts citation styles between major formats. Fidelity spectrum, low oversight.

Mode reference: `${DSH_ARS_ROOT}/MODE_REGISTRY.md` § academic-paper.
Skill entry: `${DSH_ARS_ROOT}/skills/academic-paper/SKILL.md`.

Resolve plugin resources from `${DSH_ARS_ROOT}`, not from the paper project's working directory. If the skill or a required file cannot be loaded, report the loading failure and stop; do not substitute this command summary for the mode instructions.

Note: this command was adapted from the ARS Claude Code plugin (Imbad0202/academic-research-skills, CC-BY-NC-4.0). The ARS core (scripts/, shared/, agents/, MODE_REGISTRY.md) is vendored in this package; resolve those paths against DSH_ARS_ROOT, not the paper project directory.
