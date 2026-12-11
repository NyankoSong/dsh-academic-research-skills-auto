---
name: ars-full
description: ARS full pipeline — research → write → review → revise → finalize
disable-model-invocation: true
user-invocable: true
---

The user invoked `/ars-full`. First call the `skill` tool with name `academic-pipeline` to load that skill (unless it is already loaded in this session), then execute the mode it specifies:

Trigger the `academic-pipeline` orchestrator (`(pipeline)` in `${DSH_ARS_ROOT}/MODE_REGISTRY.md` — the orchestrator has no named mode of its own). Loads the skill and executes the complete academic research workflow (10-stage orchestration: deep-research → academic-paper → integrity → academic-paper-reviewer → revision → re-review → final integrity → finalize).

Mode reference: `${DSH_ARS_ROOT}/MODE_REGISTRY.md` § academic-pipeline.
Skill entry: `${DSH_ARS_ROOT}/skills/academic-pipeline/SKILL.md`.

Resolve plugin resources from `${DSH_ARS_ROOT}`, not from the paper project's working directory. If the skill or a required file cannot be loaded, report the loading failure and stop; do not substitute this command summary for the mode instructions.

Note: this command was adapted from the ARS Claude Code plugin (Imbad0202/academic-research-skills, CC-BY-NC-4.0). The ARS core (scripts/, shared/, agents/, MODE_REGISTRY.md) is vendored in this package; resolve those paths against DSH_ARS_ROOT, not the paper project directory.
