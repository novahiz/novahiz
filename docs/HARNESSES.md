# Harnesses

Novahiz keeps its decisions in the CLI. A harness integration is a thin adapter that calls it. opencode is the only supported harness; the MCP server stays usable from any other client.

## opencode

- Skill and plugin: `~/.config/opencode/skills/` and `~/.config/opencode/plugins/`.
- Slash commands: `~/.config/opencode/commands/` (`novahiz-plan`, `novahiz-clean`, `novahiz-doctor`, `novahiz-status`).
- MCP: the plugin registers the Novahiz server through the plugin `config` hook, so `opencode.jsonc` is not edited.
- Gate: the plugin calls `novahiz gate` on `edit`, `write`, `patch`, `apply_patch`, `bash`, and `shell`.

The plugin exists twice. `adapters/opencode/novahiz-plugin.ts` in the repository is the source; `~/.config/opencode/plugins/novahiz-plugin.ts` is what opencode runs. Editing the source changes nothing until the installer recopies it, and a stale copy keeps the old behaviour without an error. After an update, run the installer and restart opencode. `novahiz doctor` reports this as the `adapter` check.

The agent exists twice as well: `adapters/opencode/agent/novahiz.md` is the source and `~/.config/opencode/agent/novahiz.md` is what opencode loads. Both are compared by the `agent` check.

opencode denies the `question` tool to every agent by default. Only the built-in `build` and `plan` agents re-allow it, so a custom primary agent inherits the denial unless it asks. The `novahiz` agent uses the V2 ordered `permissions` rules: it grants `question` and `plan_enter`, denies `subagent` by default, then re-allows only `novahiz-executor`, `novahiz-researcher`, `novahiz-reviewer`, `novahiz-verifier` and `novahiz-docs-auditor`. The legacy V1 `permission` map and `temperature` field no longer apply. Drop those grants and the pipeline can no longer ask a clarifying question or validate a plan, and the `agent` check reports the drift. See `docs/AGENTS.md` for the full agent configuration.

Source: opencode plugin docs (`~/.config/opencode/plugins/`).

### Third-party opencode plugins

Besides the Novahiz adapter, no third-party plugin is installed. The bootstrap and installer no longer pin any package under `plugin[]` — these were removed on 2026-09-26 and must not come back:

| Package | Repository | License | Status |
| --- | --- | --- | --- |
| `@mohak34/opencode-notifier` | https://github.com/mohak34/opencode-notifier | MIT | removed 2026-09-26 |
| `@tarquinen/opencode-dcp` | https://github.com/Opencode-DCP/opencode-dynamic-context-pruning | AGPL-3.0-or-later | removed 2026-09-26 |

Full provider MCP provenance lives in [PROVIDERS.md](PROVIDERS.md) and `catalog/providers.json`.

### Official Flutter / Dart skill packs

With `--flutter-skills`, the installer installs the official skill packs into `~/.agents/skills` (merged into `skills.paths`). Nothing is vendored here; commands and licences are in [PROVIDERS.md](PROVIDERS.md) and [NOTICE.md](../NOTICE.md). No Dart MCP server is registered: the Dart SDK's `dart mcp-server` was removed from the system (single-instance limitation, and it is not needed by the skill packs).

## Other clients

Any harness with a stdio MCP client can use the same server, `mcp/novahiz-tools/index.mjs`, for `classify`, `catalog`, `roadmap`, `providers`, `deps`, `step`, `list_skills`, `task`, and `dispatch`, plus the dedicated gate server `mcp/novahiz-gate/index.mjs` for `novahiz_gate`. Register each with that client's own MCP command. Novahiz writes no configuration outside opencode.

## What the installer does

`node install/install.mjs` configures opencode:

- Interactive runs show the detected paths and ask before installing the core (skills, plugin, agent, slash commands).
- Skills go into `~/.config/opencode/skills/`, the plugin into `~/.config/opencode/plugins/`, the agent into `~/.config/opencode/agent/`, the four slash commands into `~/.config/opencode/commands/`, and `opencode.jsonc` is written when missing.
- A harness entirely absent from the machine (no config directory and no binary) gets its CLI installed with `npm install -g opencode-ai`, non-blocking.
- The Novahiz MCP server on opencode is registered by the plugin at startup rather than written into `opencode.jsonc`.
- A skill that already exists in `~/.agents/skills` or another scanned root is skipped rather than copied twice, because two copies make it describe one version while the harness loads the other. `--force-skills` overrides.

Run it non-interactively:

```
node install/install.mjs --yes
```

Every file the installer writes is backed up first as `<file>.novahiz-bak` and tracked in `.novahiz-install.json`. `node install/uninstall.mjs` restores the backups and removes what it created. `--only <dir>` scopes that to one directory, and `--purge` also removes the Novahiz home.
