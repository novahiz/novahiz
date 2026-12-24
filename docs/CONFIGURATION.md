# Configuration

Novahiz uses two layers of configuration: versioned catalog files and machine-specific settings.

## Catalog files (versioned)

These files live in `catalog/` and are part of the git repository:

| File | Purpose |
|------|---------|
| `categories.json` | Category definitions, keywords, roadmaps |
| `rules.json` | Pre-edit rules (file class, content, skills) |
| `providers.json` | External MCP servers and skill packs |
| `overrides.json` | Manual skill curation |

## User config

`novahiz.config.json` in the Novahiz home directory. Machine-specific, gitignored.

```json
{
  "dbPath": "novahiz.sqlite",
  "skillRoots": ["./skills"],
  "gate": {
    "enabled": true,
    "mode": "block",
    "envEscape": "NOVAHIZ_GATE",
    "tools": ["edit", "write", "patch", "apply_patch", "bash", "shell", "snap_restore", "clepsydre_add_task", "clepsydre_add_shell_task", "clepsydre_add_http_task", "clepsydre_add_prompt_task", "clepsydre_update_task", "clepsydre_remove_task", "clepsydre_run_task_now", "clepsydre_enable_task"],
    "ignoreFiles": ["**/node_modules/**", "**/dist/**", ...],
    "placeholders": true,
    "trace": {
      "enabled": false,
      "categories": ["code", "debug", "audit", "review", "database-supabase"]
    }
  },
  "classify": {
    "minScore": 1,
    "maxCategories": 3,
    "fallbackCategory": "general"
  },
  "providers": {
    "autoRegister": true,
    "autoInstall": false,
    "disabled": []
  },
  "ledger": {
    "enabled": true,
    "review": {
      "edits": 3,
      "todos": 2
    }
  }
}
```

### Config reference

| Key | Default | Purpose |
|-----|---------|---------|
| `dbPath` | `novahiz.sqlite` | SQLite database path |
| `skillRoots` | `["./skills"]` | Directories to scan for skills |
| `gate.enabled` | `true` | Enable/disable the gate |
| `gate.mode` | `block` | `block`, `warn`, or `audit` |
| `gate.envEscape` | `NOVAHIZ_GATE` | Schema field only. The kill-switch name is hardcoded to `NOVAHIZ_GATE` in the CLI, MCP gate, and plugin; a config value cannot redirect it. |
| `gate.tools` | `[edit, write, patch, apply_patch, bash, shell, snap_restore, clepsydre_add_task, clepsydre_add_shell_task, clepsydre_add_http_task, clepsydre_add_prompt_task, clepsydre_update_task, clepsydre_remove_task, clepsydre_run_task_now, clepsydre_enable_task]` | Tools to intercept |
| `gate.placeholders` | `true` | Block edits with placeholder markers |
| `classify.minScore` | `1` | Minimum score to match a category |
| `classify.maxCategories` | `3` | Maximum categories per prompt |
| `classify.fallbackCategory` | `general` | Fallback when no category matches |
| `providers.autoRegister` | `true` | Auto-register MCP providers |
| `providers.autoInstall` | `false` | Auto-install provider dependencies |
| `providers.disabled` | `[]` | Providers to skip (empty by default: every bundled server runs locally) |
| `ledger.enabled` | `true` | Enable the task ledger |
| `ledger.review.edits` | `3` | Force review after N edits |
| `ledger.review.todos` | `2` | Force review after N completed todos |

## Environment variables

| Variable | Purpose |
|----------|---------|
| `NOVAHIZ_HOME` | Override Novahiz home directory |
| `NOVAHIZ_GATE` | Set to `off` to disable the gate (hardcoded name; not configurable) |
| `NOVAHIZ_NODE` | Override node executable path |
| `NOVAHIZ_DB` | Override database path |
| `OPENCODE_CONFIG_DIR` | Override opencode config directory |
| `NOVAHIZ_TOKEN_ECONOMY` | Set to `1` to enable the token-economy plugin (off by default; see [TOKENS.md](TOKENS.md)) |
| `NOVAHIZ_TE_MAX_LINES` | Lines kept per trimmed tool output (default `120`) |
| `NOVAHIZ_TE_MAX_BYTES` | Bytes kept per trimmed tool output (default `16384`) |
| `NOVAHIZ_TE_TOOLS` | Comma-separated tools eligible for trimming (default `shell,execute,bash,webfetch,grep,glob`) |
| `NOVAHIZ_HARNESS` | `opencode` or `antigravity`: the harness this installation configures. Equivalent to `novahiz-install --harness`. |
| `ANTIGRAVITY_CONFIG_DIR` | Override the Antigravity personal config folder (default `~/.gemini/config`). Paths outside the home are refused. |
| `NOVAHIZ_TE_DUMP_DIR` | Where full outputs are written (default `<NOVAHIZ_HOME>/tmp/tool-output`) |

## opencode config

The installer generates `opencode.jsonc` for the OpenCode harness, or
`~/.gemini/config/mcp_config.json` for Antigravity. It never writes both.

### Harness selection

`--harness opencode|antigravity` (or `NOVAHIZ_HARNESS`) fixes the target. Without
it, an interactive terminal asks the question; a non-interactive run uses the
detected harness, falling back to `opencode`. The choice is recorded in
`~/.config/novahiz/.novahiz-install.json` (`harness`, `harnesses`, `configDir`)
so a later `--extras` pass or an npm postinstall never switches harness silently.

- On Windows, `~` in Antigravity paths is `%USERPROFILE%`, so the global folder
  is `%USERPROFILE%\.gemini\config\`.
- `ANTIGRAVITY_CONFIG_DIR` overrides that folder; a path outside the home is
  refused, like `OPENCODE_CONFIG_DIR`.
- `--scope=project` is OpenCode-only. Antigravity customizations are personal and
  global; a project-level `.agents/` folder is never written by the installer.

The installer generates `opencode.jsonc` with:

- MCP server registrations (novahiz-docs, novahiz-search, git, novahiz-scheduler, playwright, novahiz-core, novahiz-gate, novahiz-scan, novahiz-studio, agent-desktop, skillspector)
- Skill paths
- Plugin list
- Compaction settings
- Shell preference

### MCP demand (`mcp-demand`)

Every connected MCP server costs its whole tool surface on every request. Instead of keeping occasion-only servers on, each MCP provider declares a `demand` block in `catalog/providers.json` (`scope: "always"` for core tooling, `"project"` plus skills, categories, keywords and path globs for the rest).

- `novahiz_mcp_demand` classifies the task (prompt + files) and returns the required servers and an enable/disable/keep plan against the project's config, read-only.
- `novahiz_mcp_enable` / `novahiz_mcp_disable` write `mcp.<server>.enabled` into the **project** `opencode.json(c)` (never the global one) under a cross-process lock, and append a hold record (session, reason, optional TTL) to `<project>/.novahiz/mcp-demand.jsonl`.
- Several sessions can run at once: a disable is refused while another session holds the server (`MCP_HELD_BY_SESSION`) unless `force` is passed, and an expired hold stops counting.
- A config file that carries comments is never rewritten; the call fails with `CONFIG_HAS_COMMENTS` instead.
- Gate rule `R54-mcp-demand` requires the gate doctrine when a studio/motion/browser task runs while its server is disabled in the project.
- **All MCP servers are enabled by default again (2026-12-22).** The light profile that disabled playwright / agent-desktop / novahiz-studio is lifted in `opencode.jsonc`; the tools `novahiz_mcp_demand` / `novahiz_mcp_enable` / `novahiz_mcp_disable` stay available for manual use, and the automatic loop in the OpenCode plugin is removed (the plugin no longer toggles servers on its own).

Do not edit `opencode.jsonc` by hand for Novahiz — the plugin handles registration automatically.
