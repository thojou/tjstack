# tjstack harness: OpenCode

tjstack skills are written in Cursor terms. In OpenCode, translate each term with this table.

| Cursor | OpenCode |
| --- | --- |
| `Task` tool | `subagent` tool (`agent`, `description`, `prompt`, optional `model`). Pass `sessionID` to resume a child. |
| Waiting for a subagent, `run_in_background` | Every subagent runs in the background. A fan-out skill (`swarm`, `arena`, `challenge`, `architect`) launches all its workers in one turn, ends the turn, and waits. Each child's report arrives as a result message when it goes idle, and again after each later round of work. Never sleep, poll, or loop on a child's status. |
| `subagent_type: generalPurpose` | `agent: "general"`. It cannot launch subagents. |
| `readonly: true` (strips MCP) | `agent: "explore"` (reads code and web sources, never edits). If the subagent needs MCP or a shell, use `general` and forbid writes in the prompt. |
| `readonly: false` | Omit. `general` and the tjstack agents can write. |
| `subagent_type: tj-agent`, `comment-cleaner` | `tj-agent`, `comment-cleaner`. The tjstack server plugin registers both. Without it, use `general` and start the prompt with the body of `agents/<name>.md` from the plugin root. |
| `model` is a slug from `agent models` | `provider/model#variant` from the models list (see below), passed as the `subagent` tool's `model`. |
| `inherit-parent` or `auto` omits `model` | Omit `model`. The child inherits the parent's model. |
| effort is the slug's effort token | The `#variant` suffix, as in `anthropic/claude-sonnet-5-5#high`. Drop the suffix when the model lists no such variant. |
| `environment: "cloud"` | Not available. Always run local and follow **Local isolation**. |
| `cloud_base_branch` | None. Push the branch and name it in the brief. |
| A subagent can spawn subagents | `general` cannot, and the plugin denies `subagent` to `tj-agent`. The chat runs every fan-out. A delegate that needs one reports back and the chat runs it. |
| `agent models` lists the models | Run `tools.opencode.models` in an `execute` (Code Mode) call. Find its signature with `search`. Skip `propose.py`. |
| `/tj-mode` | Select the agent `tj` (or set `default_agent: "tj"`). While it is selected, the plugin adds tj-mode to every request. Without the plugin, mention `@tj-mode` once per task. |
| `/<skill>`, `/tjstack:<skill>` | `@<skill>` in the prompt. Skill IDs are leaf directory names. There is no `tjstack:` namespace. |
| Always-applied rule `~/.cursor/rules/<name>.mdc` with `alwaysApply: true` frontmatter | `~/.config/opencode/tjstack/rules/<name>.md`, no frontmatter. The global `opencode.json(c)` loads it through `"instructions": ["~/.config/opencode/tjstack/rules/*.md"]`. |
| Project rule `.cursor/rules/<name>.mdc` with `alwaysApply: true` frontmatter | A section in the project's `AGENTS.md`, or a file listed in the project's `instructions`. No frontmatter. |
| On-demand rule `~/.cursor/rules/source-playbooks.mdc` | `~/.config/opencode/tjstack/source-playbooks.md`, no frontmatter. Keep it out of the `rules/` directory, because the `instructions` glob loads that directory in every session. |
| Personal skills `~/.cursor/skills/<name>/SKILL.md` | `~/.config/opencode/skills/<name>/SKILL.md` |
| Project skills `.cursor/skills/` | `.opencode/skills/` (`.agents/skills/` and `.claude/skills/` also load) |
| Plugin skills under `~/.cursor/plugins/` | Registered by the tjstack server plugin, or listed in `skills` in `opencode.json(c)`. `tjstack/skills` as one entry covers every category. |
| A bundled skill loads by name | The `skill` tool with the exact skill ID. It works for skills that set `disable-model-invocation`, which only hides them from the model's list. |
| `Bash`, `Read`, `Write`, `Edit` | `shell`, `read`, `write`, `edit`. Searches use `grep` and `glob`. |
| `AskQuestion` | `question` (`options`, `multiple`). It adds a free-text answer on its own and has no four-option limit, so list every option. |
| Transcripts `~/.cursor/projects/<slug>/agent-transcripts/` | No transcript files. Sessions live in a database. `opencode session list --format json` lists them, `opencode session export <id>` dumps one, and `opencode api GET /api/session/<id>/message` reads its messages. Only read the current project's sessions. |
| The system prompt names the active `agent-transcripts/` directory | Nothing names it. The active session is the newest entry of `opencode session list` for the working directory. |
| Chat transcript `<uuid>/<uuid>.jsonl`, subagent `<uuid>/subagents/<id>.jsonl` | Chat is the session. Each subagent is a child session, linked by `parentID`. |
| Every JSONL line is one chat message | Every message from the API is one object. Keep `type` `user` (`text`) and `assistant` (`content` blocks of text, reasoning, and tool). |
| Cloud-agent URL | None. Pick up from the pushed branch. |
| Built-in `create-skill` skill | This plugin's **create-skill** skill. Read `skills/setup/create-skill/SKILL.md`. |
| `/loop` dynamic mode | The `automation` tools in Code Mode. Schedule a prompt on an interval, a cron time, or an event. Find them with `search`. |
| MCP discovery with `GetDynamicTools` or the `mcps/` directory | Find MCP tools with `search(...)` in Code Mode and call them as `tools.<server>.<tool>`. `opencode mcp list` lists the servers. |
| Browser verification | The `browser` namespace in Code Mode. Load the skill `browser` before the first call. |
| Cursor restart | Not needed. Changes to config, skills, and plugins reload live. Run `/reload` (or `opencode reload`) to force it. |
