# Novahiz

**Deterministic governance for AI coding agents.** Novahiz classifies each prompt, assigns an execution roadmap, and blocks unsafe edits until the right skills are loaded. Everything is local: no model call sits in the decision path.

Works with [OpenCode](https://opencode.ai) on Windows, Linux and macOS.

## How it works

```
PROMPT ──▶ CLASSIFY ──▶ ROADMAP ──▶ work ──▶ GATE ──▶ allow ──▶ VERIFY
              │                              │
              └─ category, tier, skills      └─ block: load the named skills, retry once
```

1. **Classify**: weighted keywords match the prompt against the catalog and return a primary category, a tier and the skills the gate will expect.
2. **Roadmap**: the primary category selects an ordered checklist (plan, clarify, tasks, analyse, implement, converge) that the agent follows instead of improvising.
3. **Gate**: every `edit`, `write`, `patch`, `bash` or `shell` call is checked against file class, active rules, roadmap skills and content. The verdict is `allow` or `block`, computed locally.
4. **Reload, not dead end**: a block names the exact missing skills. Load them and replay the call once.

## Install

Requires Node.js >= 22.18.

```bash
npm install -g novahiz
novahiz doctor
```

The first `novahiz` run finishes the setup (skills, plugin, agents, config, then providers and toolchain). Nothing else is manual.

npm 11.16+ skips lifecycle scripts unless the package is allowed. That is expected: the CLI does the same work on first run. To run them during `npm install` instead:

```bash
npm install -g --allow-scripts=novahiz novahiz
```

Verify:

```bash
novahiz doctor
novahiz classify "fix the auth bug"
```

## Everyday commands

| Command | Purpose |
|---------|---------|
| `novahiz doctor` | Health check of the installation |
| `novahiz classify <text>` | Classify a prompt |
| `novahiz gate` | Check whether an edit is allowed |
| `novahiz update --all` | Update package, skills, MCP servers and tools |
| `novahiz task new <title>` | Start a tracked task in the ledger |

`NOVAHIZ_GATE=off` disables the gate (emergency valve, intentionally loud). Full list: `novahiz --help`.

## Documentation

- [docs/INSTALL.md](docs/INSTALL.md): install, platforms, troubleshooting
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): components and data flow
- [docs/GATE.md](docs/GATE.md) and [docs/RULES.md](docs/RULES.md): enforcement
- [docs/CLASSIFICATION.md](docs/CLASSIFICATION.md): classifier
- [docs/CLI.md](docs/CLI.md): command reference
- [docs/CATALOG.md](docs/CATALOG.md), [docs/ROADMAPS.md](docs/ROADMAPS.md), [docs/PROVIDERS.md](docs/PROVIDERS.md)
- [docs/AGENTS.md](docs/AGENTS.md): shipped agents
- [docs/CONSTITUTION.md](docs/CONSTITUTION.md): project principles

## Philosophy

Skills are locks, prompts are keys. The classifier decides which locks exist; the gate checks you hold the right keys. Same prompt and same config produce the same result, every time.

## License

Apache-2.0
