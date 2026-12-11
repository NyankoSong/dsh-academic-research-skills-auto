---
name: ars-rebuttal-audit
description: ARS academic-paper `rebuttal-audit` mode — QA an existing rebuttal
  draft against reviewer comments
disable-model-invocation: true
user-invocable: true
---

The user invoked `/ars-rebuttal-audit`. First call the `skill` tool with name `academic-paper` to load that skill (unless it is already loaded in this session), then execute the mode it specifies:

Trigger the `academic-paper` skill in `rebuttal-audit` mode. Requires BOTH the reviewer comments AND an existing rebuttal/response draft to evaluate. Produces an advisory QA report (per-comment coverage + gaps + risk flags). Does NOT generate a new response, and does NOT emit Schema 11 / Material Passport / verified status (standalone invocation runs outside the pipeline). Fidelity spectrum, low oversight.

If only reviewer comments are present (no draft yet), use `revision-coach` instead.

Mode reference: `${DSH_ARS_ROOT}/MODE_REGISTRY.md` § academic-paper.
Skill entry: `${DSH_ARS_ROOT}/skills/academic-paper/SKILL.md`.

Resolve plugin resources from `${DSH_ARS_ROOT}`, not from the paper project's working directory. If the skill or a required file cannot be loaded, report the loading failure and stop; do not substitute this command summary for the mode instructions.

Note: this command was adapted from the ARS Claude Code plugin (Imbad0202/academic-research-skills, CC-BY-NC-4.0). The ARS core (scripts/, shared/, agents/, MODE_REGISTRY.md) is vendored in this package; resolve those paths against DSH_ARS_ROOT, not the paper project directory.
