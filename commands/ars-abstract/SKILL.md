---
name: ars-abstract
description: ARS academic-paper `abstract-only` mode — bilingual abstract + keywords
disable-model-invocation: true
user-invocable: true
---

The user invoked `/ars-abstract`. First call the `skill` tool with name `academic-paper` to load that skill (unless it is already loaded in this session), then execute the mode it specifies:

Trigger the `academic-paper` skill in `abstract-only` mode. Produces a bilingual abstract plus keywords. Abstract languages follow the run's declared `output_language_pair`, which is a per-run value defaulting to `zh-tw-en` (zh-TW + EN) — so an unconfigured run keeps the pre-#862 pairing. Fidelity spectrum, medium oversight. Carries the v3.6.7 `report_compiler_agent` PATTERN PROTECTION layer when invoked through the pipeline.

Mode reference: `${DSH_ARS_ROOT}/MODE_REGISTRY.md` § academic-paper.
Skill entry: `${DSH_ARS_ROOT}/skills/academic-paper/SKILL.md`.

Resolve plugin resources from `${DSH_ARS_ROOT}`, not from the paper project's working directory. If the skill or a required file cannot be loaded, report the loading failure and stop; do not substitute this command summary for the mode instructions.

Note: this command was adapted from the ARS Claude Code plugin (Imbad0202/academic-research-skills, CC-BY-NC-4.0). The ARS core (scripts/, shared/, agents/, MODE_REGISTRY.md) is vendored in this package; resolve those paths against DSH_ARS_ROOT, not the paper project directory.
