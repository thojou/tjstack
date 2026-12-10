# tjstack harness: Antigravity

tjstack skills are written in Cursor terms. In Antigravity, translate each term with this table.

| Cursor | Antigravity |
| --- | --- |
| `Task` tool | `invoke_subagent` (pass one or more entries in `Subagents`; use `send_message` to resume or steer an existing subagent by its `conversationID`) |
| `subagent_type: generalPurpose` | `TypeName: "self"` |
| `readonly: true` (strips MCP) | `TypeName: "research"` (read-only sandbox with no network access). If the subagent needs MCP or network access, use `TypeName: "self"` and forbid writes in the prompt. |
| `readonly: false` | `TypeName: "self"` |
| `subagent_type: tj-agent`, `comment-cleaner` | Register once per session via `define_subagent` with the body of `agents/<name>.md` from the plugin root as `system_prompt` (`enable_write_tools: true`), then invoke by name. Alternatively, use `TypeName: "self"` and start the prompt with the body of `agents/<name>.md`. |
| `model` is a slug from `agent models` | `Model` tier in `invoke_subagent`: `inherit`, `flash_lite`, `flash`, or `pro`. |
| `inherit-parent` or `auto` omits `model` | `Model: "inherit"` (or omit `Model`). |
| effort is the slug's effort token | No separate effort parameter on `invoke_subagent`. Drop it; keep `# budget` in the models rule as metadata only. |
| `environment: "cloud"` | Not supported as a separate mode. Use default `Workspace: "inherit"` and follow **Local isolation** with git worktrees via `run_command`. |
| `cloud_base_branch` | None. Push the branch and name it in the brief. |
| `agent models` lists the models | The `invoke_subagent` `Model` tiers (`inherit`, `flash_lite`, `flash`, `pro`). Skip `propose.py`. |
| Always-applied rule `~/.cursor/rules/<name>.mdc` with `alwaysApply: true` frontmatter | `~/.gemini/config/rules/<name>.md`, no frontmatter |
| Project rule `.cursor/rules/<name>.mdc` with `alwaysApply: true` frontmatter | `.agents/rules/<name>.md` (or `AGENTS.md` / `GEMINI.md`) in the project, no frontmatter |
| On-demand rule `~/.cursor/rules/source-playbooks.mdc` | `~/.gemini/config/tjstack/source-playbooks.md`, no frontmatter |
| Personal skills `~/.cursor/skills/<name>/SKILL.md` | `~/.gemini/config/skills/<name>/SKILL.md` |
| Project skills `.cursor/skills/` | `.agents/skills/` (or register category directories in `.agents/skills.json`) |
| Plugin skills under `~/.cursor/plugins/` | `~/.gemini/config/plugins/` (or `.agents/plugins/`) |
| A bundled skill loads by name | Use `lookup_skill` / `lookup_skills`, or load in bulk with `node <tj-mode-dir>/scripts/load.mjs ...` via `run_command`, or read `skills/*/<name>/SKILL.md` with `view_file`. |
| `Bash`, `Read`, `Write`, `Edit` | `run_command`, `view_file`, `write_to_file`, `replace_file_content` |
| `AskQuestion` | `ask_question` (`is_multi_select` for multi-select; omit any "Other" option since the UI provides one automatically) |
| Transcripts `~/.cursor/projects/<slug>/agent-transcripts/` | `<appDataDir>/brain/<conversation-id>/.system_generated/logs/transcript.jsonl` (and `transcript_full.jsonl` when `truncated_fields` is present) |
| The system prompt names the active `agent-transcripts/` directory | The system prompt provides `<appDataDir>` and the active `conversation-id`. Subagent invocations can be found by grepping `invoke_subagent` in `transcript.jsonl`. |
| Built-in `create-skill` skill | This plugin's **create-skill** skill. Read `skills/setup/create-skill/SKILL.md`. |
| `/loop` dynamic mode | `create_trigger` (`schedule_type: "cron"` or `"one_off"`, `resume_current_conversation: true`), or recommend `/schedule` / `/goal` to the user. |
| MCP discovery with `GetDynamicTools` or the `mcps/` directory | Connected MCP tools appear directly in the tool list; MCP servers are configured in `mcp_config.json`. |
| Browser verification | Delegate visual/interactive browser verification to the `browser` subagent (`TypeName: "browser"`). |
