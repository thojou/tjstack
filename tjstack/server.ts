// tjstack for OpenCode (V2 server plugin). One "plugins" entry pointing at this directory loads it.
// It registers every skill and agent, adds the `tj` agent, injects tj-mode and the harness table into
// model requests, and feeds hooks/metrics.js. The only import from @opencode/plugin is a type, so the
// plugin loads without installing that package.
import { createRequire } from "node:module"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { basename, dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import type { Plugin, Skill } from "@opencode/plugin"

const root = dirname(fileURLToPath(import.meta.url))
const skillsDir = join(root, "skills")
const agentsDir = join(root, "agents")
const tjModeFile = join(skillsDir, "mode/tj-mode/SKILL.md")
const harnessFile = join(skillsDir, "setup/setup-tjstack/harness/opencode.md")

const metrics = createRequire(import.meta.url)("./hooks/metrics.js") as {
  record(host: string, session: string, event: Record<string, unknown>): void
}

interface Doc {
  meta: Record<string, string>
  body: string
}

// Reads the subset of YAML the tjstack frontmatter uses: plain, quoted, and folded scalars.
function readDoc(file: string): Doc {
  const text = readFileSync(file, "utf8").replace(/\r\n/g, "\n")
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(text)
  const meta: Record<string, string> = {}
  const lines = (match?.[1] ?? "").split("\n")
  for (let i = 0; i < lines.length; i++) {
    const pair = /^([\w-]+):[ \t]*(.*)$/.exec(lines[i] ?? "")
    if (!pair) continue
    let value = pair[2] ?? ""
    if (/^[>|][+-]?$/.test(value)) {
      const block: string[] = []
      while (/^\s/.test(lines[i + 1] ?? "")) block.push((lines[++i] ?? "").trim())
      value = block.join(" ")
    } else if (/^".*"$/.test(value)) {
      value = JSON.parse(value)
    } else if (/^'.*'$/.test(value)) {
      value = value.slice(1, -1).replace(/''/g, "'")
    }
    meta[pair[1] ?? ""] = value
  }
  return { meta, body: match ? text.slice(match[0].length) : text }
}

const subdirs = (dir: string) =>
  readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => join(dir, e.name))

function loadSkills(): Skill.Info[] {
  return subdirs(skillsDir)
    .flatMap(subdirs)
    .map(dir => join(dir, "SKILL.md"))
    .filter(existsSync)
    .map(file => {
      const { meta, body } = readDoc(file)
      const id = basename(dirname(file))
      return {
        id,
        name: meta.name ?? id,
        description: meta.description,
        autoinvoke: meta["disable-model-invocation"] !== "true",
        path: file,
        content: body,
      } as unknown as Skill.Info
    })
}

function loadAgents() {
  return readdirSync(agentsDir)
    .filter(name => name.endsWith(".md"))
    .map(name => {
      const { meta, body } = readDoc(join(agentsDir, name))
      return { id: basename(name, ".md"), description: meta.description ?? "", system: body.trim() }
    })
}

function tjModeText(): string {
  const { meta, body } = readDoc(tjModeFile)
  return [
    `tj-mode is active. Handle this request by the tj-mode skill below, as if the user had run /tj-mode. The skill's file is ${tjModeFile}.`,
    meta.reminder ? `Reminder: ${meta.reminder}` : "",
    body.trim(),
  ]
    .filter(Boolean)
    .join("\n\n")
}

const harnessText = () => readFileSync(harnessFile, "utf8").trim()

const textOf = (result: { content?: string | readonly { type: string; text?: string }[] }) =>
  typeof result.content === "string"
    ? result.content
    : (result.content ?? []).flatMap(part => (part.type === "text" && part.text ? [part.text] : [])).join("\n")

const safe = (work: () => Promise<void> | void) =>
  Promise.resolve()
    .then(work)
    .catch(err => console.error(`tjstack metrics: ${err instanceof Error ? err.message : String(err)}`))

function wireMetrics(ctx: Plugin.Context): () => void {
  const cwd = ctx.location.directory
  const parents = new Map<string, string | undefined>()

  // A subagent's tool calls count toward its top-level session, and only that session has turns.
  async function rootOf(sessionID: string): Promise<string> {
    let id = sessionID
    for (;;) {
      if (!parents.has(id)) parents.set(id, (await ctx.session.get({ sessionID: id })).parentID)
      const parent = parents.get(id)
      if (!parent) return id
      id = parent
    }
  }

  void ctx.session.hook("prompt", event =>
    safe(async () => {
      if ((await rootOf(event.sessionID)) !== event.sessionID) return
      metrics.record("opencode", event.sessionID, { hook_event_name: "UserPromptSubmit", prompt: event.prompt.text, cwd })
    }),
  )

  void ctx.tool.hook("execute.after", event =>
    safe(async () => {
      if (!["shell", "edit", "write"].includes(event.tool)) return
      const failed = event.status === "error"
      metrics.record("opencode", await rootOf(event.sessionID), {
        hook_event_name: "PostToolUse",
        tool_name: event.tool,
        tool_input: event.input,
        tool_output: failed ? event.error.message : textOf(event.result),
        error: failed,
        cwd,
      })
    }),
  )

  const controller = new AbortController()
  void (async () => {
    for await (const event of ctx.event.subscribe({ types: ["session.idle"], signal: controller.signal })) {
      await safe(async () => {
        const sessionID = event.data.sessionID
        if ((await rootOf(sessionID)) !== sessionID) return
        const info = await ctx.session.get({ sessionID })
        metrics.record("opencode", sessionID, {
          hook_event_name: "Stop",
          model: info.model?.id,
          cost: info.cost,
          tokens: info.tokens,
          cwd,
        })
      })
    }
  })().catch(err => {
    if (!controller.signal.aborted) console.error(`tjstack metrics: ${String(err)}`)
  })
  return () => controller.abort()
}

const plugin: Plugin.Plugin = {
  id: "tjstack",
  async setup(ctx) {
    const skills = loadSkills()
    const agents = loadAgents()

    await ctx.skill.transform(editor => {
      for (const skill of skills) if (!editor.get(skill.id)) editor.add(skill)
    })

    // tj-agent and comment-cleaner never launch subagents. The chat that runs the playbook runs every fan-out.
    await ctx.agent.transform(editor => {
      for (const { id, description, system } of agents) {
        editor.update(id, agent => {
          agent.mode = "subagent"
          agent.description = description
          agent.system = system
          agent.permissions = [...agent.permissions, { action: "subagent", resource: "*", effect: "deny" }]
        })
      }
      const build = editor.get("build")
      editor.update("tj", agent => {
        agent.mode = "primary"
        agent.description = "tj-mode as an agent: tjstack's playbooks, subagent rules, and verification habits."
        agent.permissions = [...(build?.permissions ?? []), { action: "subagent", resource: "*", effect: "allow" }]
      })
    })

    // `tj` has no system prompt of its own, because one would replace OpenCode's base prompt. tj-mode rides along as system text.
    await ctx.session.hook("context", event => {
      const texts = ["tj", "tj-agent"].includes(event.agent) ? [tjModeText(), harnessText()] : [harnessText()]
      for (const text of texts) event.system.push({ type: "text", text })
    })

    return wireMetrics(ctx)
  },
}

export default plugin
