# Novahiz

**Deterministic governance for AI coding agents.** Novahiz classifies each prompt, assigns an execution roadmap, and blocks unsafe edits until the right skills are loaded. Everything is local: no model call sits in the decision path.

Works with [OpenCode](https://opencode.ai) on Windows, Linux and macOS.

- **Deterministic** - same prompt, same catalog, same config: same decision, every time.
- **Enforced before writing** - every `edit`, `write`, `patch` and shell write is checked first.
- **Auditable by reading** - Node standard library only, no third-party runtime code.
- **Local** - no network call in the decision path. Skills are locks, prompts are keys.

## How it works

```
PROMPT ──▶ CLASSIFY ──▶ ROADMAP ──▶ work ──▶ GATE ──▶ allow ──▶ VERIFY
              │                              │
              └─ category, tier, skills      └─ block: load the named skills, retry once
```

1. **Classify**: weighted keywords match the prompt against the catalog and return a primary category, a tier (`trivial` / `lite` / `full`) and the skills the gate will expect.
2. **Roadmap**: the primary category selects an ordered checklist that the agent follows instead of improvising.
3. **Gate**: every write is checked against file class, active rules, roadmap skills and content. The verdict is `allow` or `block`, computed locally.
4. **Reload, not dead end**: a block names the exact missing skills. Load them and replay the call once.

## Architecture

Novahiz has one core and thin adapters. The core holds every decision; an adapter only translates between a harness and the core.

```mermaid
flowchart TB
  U["User prompt"] --> H["OpenCode harness"]

  subgraph Novahiz
    P["Plugin adapter"]
    C["Classifier"]
    G["Gate"]
    L["Ledger"]
    CAT["catalog/<br/>categories · rules · providers"]
  end

  H --> P
  P --> C
  C --> CAT
  C --> E["Enforcement block<br/>categories · tier · roadmap · required skills"]
  E --> H
  H --> M["Model"]
  M --> T["Tool call<br/>edit · write · patch · shell"]
  T --> G
  G --> CAT
  G --> S["Loaded skills<br/>of the session"]
  G --> V{"Verdict"}
  V -->|allow| T
  V -->|block| R["Reload protocol<br/>name the missing skills, retry once"]
  R --> M
  G --> L
  P --> L
```

The decision path is pure: the catalog files, the file path, the prompt categories and the loaded skills. No model, no network, no hidden state.

### One turn, step by step

```mermaid
sequenceDiagram
  participant U as User
  participant H as OpenCode
  participant P as Novahiz plugin
  participant Core as Novahiz core
  participant M as Model

  U->>H: prompt
  H->>P: prompt hook
  P->>Core: classify(text)
  Core-->>P: categories, tier, skills, roadmaps
  P-->>H: enforcement block (context hook)
  H->>M: prompt + enforcement block
  M->>H: tool call (edit / write / shell)
  H->>P: execute.before hook
  P->>Core: gate(file, categories, loaded skills)
  Core-->>P: allow or block
  alt allowed
    P-->>H: the call proceeds
  else blocked
    P-->>M: error naming the missing skills
    M->>M: load the skills, then retry once
  end
```

### The roadmap pipeline

The `general` category runs the full six-step pipeline; other categories carry their own shorter roadmap.

```mermaid
flowchart TB
  A["1 plan"] --> B["2 clarify"]
  B --> C["3 tasks"]
  C --> D["4 analyse"]
  D --> E["5 implement"]
  E --> F["6 converge"]
```

Each step is a skill (`novahiz-plan`, `novahiz-clarify`, `novahiz-task`, `novahiz-analyse`, `novahiz-implement`, `novahiz-converge`) and the orchestrator is `novahiz-planner`. The gate adds the primary roadmap's skill steps to its requirements.

### The gate

The gate maps a file path to a class (`code`, `text`, `design`, `data`, `config`), then applies every rule whose conditions match: file class, path glob, prompt category or content. A required skill that is not installed is reported separately and does not block; a required skill that is installed but not loaded in the session blocks the call.

| Mode | Effect |
|---|---|
| `block` | the call is refused (default) |
| `warn` | the call proceeds, the verdict is reported |
| `audit` | the call proceeds, the verdict is recorded in the ledger |

When the gate state is unreadable or the gate process fails, the call is refused (fail-closed). The emergency valve is `NOVAHIZ_GATE=off`, deliberately loud.

Audits of skills, plugins and MCP servers run through the `skillspector` MCP server (registered only when its binary is present) and the `novahiz-skill-inspector` skill. Completeness comes before the score: exit code 0 means the command finished, never that the target is safe, and a baseline supplied by the target is never proof.

## Repository layout

```
novahiz/
├── src/                 core in TypeScript: CLI, classifier, gate, ledger, memory, graph, compaction…
├── adapters/opencode/   the OpenCode plugin, shipped agents, slash commands, token economy
├── mcp/                 stdio MCP servers: core tools, gate, docs, crawl, scheduler, graph, git, desktop, studio
├── catalog/             the versioned spec: categories.json, rules.json, providers.json, overrides.json
├── skills/              the skill library (160 SKILL.md today)
├── install/             install.mjs / uninstall.mjs (backup, record, reverse)
├── scripts/             build and maintenance scripts
├── docs/                the 25 reference documents
├── tests/               node:test suites
├── bin/                 the launcher
└── dist/                compiled output
```

Counts move with the catalog: the JSON files under `catalog/` and `build/installed-skills.json` are the source of truth, not this README.

## Components

| Component | Where | Role |
|---|---|---|
| Core CLI | `src/cli.ts`, `src/` | classify, gate, ledger, memory, graph, compaction, credentials, backup, deploy checks |
| OpenCode adapter | `adapters/opencode/` | plugin hooks, shipped agents, slash commands, token economy |
| MCP surface | `mcp/` | stdio servers exposing the same core to the agent over JSON-RPC |
| Spec | `catalog/` | categories, rules, providers, manual curation - versioned and reviewed like code |
| Skill library | `skills/` | the domain knowledge a task loads before acting |
| Installer | `install/` | provision, update and reverse an installation |

## State and data

Everything that survives a session lives on disk, in known places:

| What | Where |
|---|---|
| Ledger, sessions, tasks, evidence | `novahiz.sqlite` (Novahiz home) |
| Installed skills index | `build/installed-skills.json` |
| Project memory | `<project>/project-memory/` |
| Credentials | `project-memory/.credentials.vault.json` + `~/.novahiz/credential-key` |
| Compaction handovers | `<project>/.novahiz/compactions/` |
| Studio video projects | `<project>/.novahiz/studio/<projectId>/` (content-addressed objects, versions, files, jobs, renders) |
| Ledger snapshots | `<home>/.snap/` |
| Code graph | `<home>/.graph/` |
| Scheduler tasks | `~/.novahiz/clepsydre/tasks.json` |
| Browser leases | `~/.opencode/playwright-leases/` |
| Global harness memory | `~/.config/opencode/memory/` |

Secrets never go anywhere else: `novahiz credentials` is the only destination, the vault is AES-256-GCM, and applications read environment variables from a gitignored `.env.local`.

## Install

Requires Node.js >= 22.18.

```bash
npm install -g novahiz
novahiz doctor
```

The first `novahiz` run finishes the setup and asks which harness to configure:

```
Which harness should Novahiz be installed on?
* 1) opencode
  2) antigravity
Choice [opencode]:
```

One installer, one harness at a time. The chosen harness gets its skills, rules,
agents and MCP servers; the other harness's configuration is never read or
written. Choose non-interactively with `--harness` or `NOVAHIZ_HARNESS`:

```bash
novahiz-install --harness antigravity --yes
NOVAHIZ_HARNESS=antigravity npm install -g novahiz
```

| Harness | Configuration directory | What is installed |
| --- | --- | --- |
| `opencode` | `~/.config/opencode/` | skills, plugin, agent, commands, `opencode.jsonc` |
| `antigravity` | `~/.gemini/config/` | skills, always-on rule, custom subagents, `mcp_config.json` |

The harness-neutral core (CLI, catalogs, MCP entry points, database) stays in
`~/.config/novahiz` for both. Antigravity App, CLI (`agy`) and IDE all read
`~/.gemini/config/`.

npm 11.16+ skips lifecycle scripts unless the package is allowed. That is expected: the CLI does the same work on first run. To run them during `npm install` instead:

```bash
npm install -g --allow-scripts=novahiz novahiz
```

Verify:

```bash
novahiz doctor
novahiz classify "fix the auth bug"
```

From a checkout:

```bash
git clone https://github.com/novahiz/novahiz ~/.config/novahiz
node ~/.config/novahiz/install/install.mjs
```

Restart OpenCode afterwards: the plugin is auto-discovered from the plugins folder.

## Everyday commands

| Command | Purpose |
|---|---|
| `novahiz doctor` | Health check of the installation |
| `novahiz init` | One-shot setup: core, catalog, skills |
| `novahiz classify <text>` | Classify a prompt |
| `novahiz gate` | Check whether an edit is allowed |
| `novahiz task new <title>` | Start a tracked task in the ledger |
| `novahiz resume --session <id>` | Reload the real state of a session after a restart |
| `novahiz verify <name>` | Run a declared check and record what actually happened |
| `novahiz memory status` | Inspect project memory |
| `novahiz credentials` | Inspect the encrypted vault (metadata only) |
| `novahiz graph find <name>` | Locate declarations in the code graph |
| `novahiz backup create` | Verified snapshot of the whole home |
| `novahiz update --all` | Update package, skills, MCP servers and tools |

`NOVAHIZ_GATE=off` disables the gate (emergency valve, intentionally loud). Full list: `novahiz --help`.

## Configuration

Two layers: versioned catalog files (`catalog/`, the spec) and a machine-local `novahiz.config.json` in the Novahiz home (gitignored). Every key has a default; `novahiz.config.example.json` lists them all. Environment variables cover the per-run overrides (`NOVAHIZ_HOME`, `NOVAHIZ_GATE`, `NOVAHIZ_COMPACTION*`, `NOVAHIZ_TOKEN_ECONOMY`, …).

## Documentation

- [docs/INSTALL.md](docs/INSTALL.md): install, platforms, troubleshooting
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): components and data flow
- [docs/GATE.md](docs/GATE.md) and [docs/RULES.md](docs/RULES.md): enforcement
- [docs/CLASSIFICATION.md](docs/CLASSIFICATION.md): classifier
- [docs/CLI.md](docs/CLI.md): command reference
- [docs/CATALOG.md](docs/CATALOG.md), [docs/ROADMAPS.md](docs/ROADMAPS.md), [docs/PROVIDERS.md](docs/PROVIDERS.md)
- [docs/SKILL-SCOPE.md](docs/SKILL-SCOPE.md): where skills live and what they may claim
- [docs/EXECUTION.md](docs/EXECUTION.md): ledger, work packets, review cadence
- [docs/HARNESSES.md](docs/HARNESSES.md) and [docs/PLUGIN.md](docs/PLUGIN.md): harness integration
- [docs/AGENTS.md](docs/AGENTS.md): shipped agents
- [docs/COMPACTION.md](docs/COMPACTION.md) and [docs/TOKENS.md](docs/TOKENS.md): long sessions and token economy
- [docs/BROWSER.md](docs/BROWSER.md), [docs/AGENT-DESKTOP.md](docs/AGENT-DESKTOP.md), [docs/CLEPSYDRE.md](docs/CLEPSYDRE.md), [docs/GRAPH.md](docs/GRAPH.md): shared browser, desktop control, scheduler, code graph
- [docs/CONFIGURATION.md](docs/CONFIGURATION.md): every setting and environment variable
- [docs/CONSTITUTION.md](docs/CONSTITUTION.md): project principles

## Philosophy

Skills are locks, prompts are keys. The classifier decides which locks exist; the gate checks you hold the right keys. Same prompt and same config produce the same result, every time.

## License

Apache-2.0. Third-party derived material keeps its attribution: see [NOTICE.md](NOTICE.md).
