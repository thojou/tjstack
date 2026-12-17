---
name: setup-tjstack
description: >-
  Configure which models tjstack uses per role, at what reasoning budget,
  and whether subagents run in cloud or local. Asks for a budget, runs
  `propose.py` (it calls `agent models`), proposes a slug per role, and
  writes two always-applied rules, plus a harness rule outside Cursor.
  Deletes a leftover home PR-remote rule. Use for /setup-tjstack,
  "configure tjstack models", "tjstack budget", "subagent environment",
  "cloud or local", or changing those choices.
---

# Setup tjstack

Write two always-applied rules. `~/.cursor/rules/tjstack-models.mdc` sets tjstack's model per role. Skills that spawn a subagent read it through `/spawn-subagent`. `~/.cursor/rules/tjstack-environment.mdc` sets whether subagents run as cloud agents or on this machine. `/spawn-subagent` reads it too. The default is `local`. Opening a PR does not read a home remote rule. Its alias is `origin` by default. The project's configuration (a rule, `AGENTS.md`, or `CLAUDE.md`) or the operator's prompt overrides it. Outside Cursor, first read `harness/<harness>.md` in this skill's directory (`claude-code.md` in Claude Code, `antigravity.md` in Antigravity, `opencode.md` in OpenCode). Use its rule-path rows for every path below, and write each rule without the frontmatter.

## Steps

### 1. Detect available models

Do not do this yourself. Do not read the Task tool schema, search MCP, or look for a CLI. Step 3 runs `propose.py`, which runs `agent models` and prints one slug per role. `inherit-parent` and `auto` stay valid values. Never write a real slug `propose.py` did not print.

### 2. Load current state

If `~/.cursor/rules/tjstack-models.mdc` exists, read it. Its `# budget` line and its role values are the current choices. If the file is missing, there is no current choice. Do not list the rules directory. A line whose role is not in the step 5 template is retired. Drop it.

### 3. Budget, propose, and confirm

**(a) Ask for a budget.** Prefer AskQuestion over free text. Offer these five options with these exact labels, and name the current budget when the rule records one. With no rule, the budget is `xhigh`. In Claude Code, offer `low`, `medium`, `high`, and `xhigh`, and take `max` through the Other answer.

- `low`
- `medium`
- `high`
- `xhigh`
- `max`

The label is the effort token. `low` sets `low`, `medium` sets `medium`, `high` sets `high`, `xhigh` sets `xhigh`, and `max` sets `max`.

**(b) Propose.** From this skill's directory, run:

```bash
python3 propose.py --budget <label>
```

Add `--current ~/.cursor/rules/tjstack-models.mdc` when that file exists. Stdout is the working table. `NEEDS_CHOICE` means that role needs a choice. If the command fails, stop. Do not invent a slug, and do not ask the user to paste one. Do not re-pick slugs by hand. In Claude Code, skip `propose.py`; the model list is the values the Agent tool's `model` parameter accepts. In Antigravity, skip `propose.py`; the model list is `invoke_subagent`'s `Model` tiers (`inherit`, `flash_lite`, `flash`, `pro`). In OpenCode, skip `propose.py`; the model list is `tools.opencode.models`, run in an `execute` call, and each value is `provider/model`. In any of these harnesses, propose one value per role from that list, judged by the role's work, and one or several values for each list role. Keep a current rule value that is still in the list. The budget goes only on the `# budget` line.

**(c) Show the roles and confirm.** Show that table. Also list each retired role step 2 dropped. Ask whether to accept as-is or change specific roles. Prefer AskQuestion over free text. Do not paste the model catalog into that question. If the user changes a role, run `agent models` and offer those slugs plus `inherit-parent` and `auto`. The list roles (`arena runners`, `architect runners`, `challenge reviewers`, `track-your-work reviewer`, `arena cross-judge pool`) take one model or several. Ask which models to spread them over, one model only or several. **Model lists** in `spawn-subagent` says how each list runs. `swarm workers` is the default model for every worker unless a race or comparison assigns another model per arm.

### 4. Validate

Every real slug written must be a slug `agent models` printed. `inherit-parent` and `auto` always pass. In Claude Code, a value the Agent tool's `model` parameter accepts passes. In Antigravity, `inherit`, `flash_lite`, `flash`, and `pro` pass. In OpenCode, a `provider/model` that `tools.opencode.models` lists passes. If a chosen real slug is not in that list, stop and ask again.

### 5. Write the rule

Write `~/.cursor/rules/tjstack-models.mdc` with `alwaysApply: true`, a `# budget` line with the chosen label only, and one line per role. The values are the slugs `propose.py` printed, not the angle brackets below. Overwrite the whole file so re-runs stay idempotent. Create `~/.cursor/rules/` if it is missing. Shape:

```
---
description: tjstack per-role model choices (overrides skill defaults)
alwaysApply: true
---
# tjstack model configuration. One line per role. Delete a line to fall back to propose.py in setup-tjstack.
# `inherit-parent` or `auto` as a value: the role runs on the parent chat model (omit Task `model`).
# `arena runners`, `architect runners`, and `challenge reviewers` run one subagent per entry, and at least two. `track-your-work reviewer` and `arena cross-judge pool` pick the first entry whose model differs from the parent's. `swarm workers` is the default for every worker unless a race or comparison assigns another model per arm.
# budget: <chosen label>
bug-fix: <slug from step 3>
perf-issue: <slug from step 3>
feature, refactoring: <slug from step 3>
judgment and prose: <slug from step 3>
hardest tasks: <slug from step 3>
how explorer: <slug from step 3>
how explainer: <slug from step 3>
blast-radius reader: <slug from step 3>
catch-up miner: <slug from step 3>
why investigator: <slug from step 3>
why synthesizer: <slug from step 3>
track-your-work reviewer: <slugs from step 3>
clean-comments reviewer: <slug from step 3>
arena runners: <slugs from step 3>
arena cross-judge pool: <slugs from step 3>
architect runners: <slugs from step 3>
challenge reviewers: <slugs from step 3>
swarm workers: <slug from step 3>
retro judgment: <slug from step 3>
retro tooling: <slug from step 3>
```

### 6. Retire the home PR remote

If `~/.cursor/rules/tjstack-pr-remote.mdc` exists, delete it. Do not write a replacement. Opening a PR publishes to `origin` unless the project's configuration or the operator's prompt names another remote.

### 7. Subagent environment

This choice is the operator's explicit request for cloud agents. The Task tool starts a cloud agent only on that request.

If `~/.cursor/rules/tjstack-environment.mdc` exists, its `subagent environment:` value is the current choice. If the file or the line is missing, the choice is `local`.

Ask whether subagents run in `cloud` or `local`. Prefer AskQuestion. Offer both and name the current choice. `cloud` runs subagents as cloud agents, except those that need this machine, and falls back to local when a cloud spawn fails. `local` runs subagents on this machine, and each one that writes gets its own git worktree. Any other value is not a choice. Ask again.

Write `~/.cursor/rules/tjstack-environment.mdc` with `alwaysApply: true`. Overwrite the whole file. Create `~/.cursor/rules/` if it is missing. Shape:

```
---
description: where tjstack subagents run (cloud or local)
alwaysApply: true
---
# Environment for tjstack subagents. spawn-subagent reads this line.
# Default is local. A missing line means local. A failed cloud spawn falls back to local.
subagent environment: <cloud|local>
```

### 8. Harness rule

Skip this step in Cursor. tjstack skills are written in Cursor terms. In any other harness, copy `harness/<harness>.md` from this skill's directory to that harness's always-applied rule `tjstack-harness`, so every session translates the terms. In Claude Code, copy `harness/claude-code.md` to `~/.claude/rules/tjstack-harness.md`. In Antigravity, copy `harness/antigravity.md` to `~/.gemini/config/rules/tjstack-harness.md`. In OpenCode, the rules from steps 5 and 7 sit in `~/.config/opencode/tjstack/rules/`, so first make sure the global `~/.config/opencode/opencode.json` (or `opencode.jsonc`) loads that directory. Read the file. Add `~/.config/opencode/tjstack/rules/*.md` to its `instructions` array, create the array when it is missing, and leave every other setting and comment as it is. Then check the system prompt. When it already carries the table titled `tjstack harness: OpenCode`, the tjstack server plugin injects it, so do not copy the file and delete `~/.config/opencode/tjstack/rules/tjstack-harness.md` if it exists. Without the plugin, copy `harness/opencode.md` to `~/.config/opencode/tjstack/rules/tjstack-harness.md`. Overwrite the whole file. Create the directory if it is missing.

### 9. Confirm

Tell the user all rules were written, which slug each role got, which subagent environment was written, whether the harness rule was written, whether the home PR-remote file was deleted, and that all of them apply to new sessions. OpenCode reloads rules live, so run `/reload` there instead of opening a new chat. Re-running this skill updates them. Pull requests go to `origin` unless the project's configuration or the user's prompt names another remote.
