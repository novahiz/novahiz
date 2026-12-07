# Delivered agents

Novahiz ships two opencode agents. Their sources live in `adapters/opencode/agent/` and the installer copies them, with the other adapter files, to `~/.config/opencode/agent/`. The `novahiz doctor` `agent` check compares the installed `novahiz.md` with its source and reports a drift when they differ; it also checks that the agent still grants `question`.

## `novahiz` — the single primary agent

`novahiz-orchestrator` was merged into `novahiz` and no longer ships. `novahiz` classifies the request, loads the required skills, works under the gate, and delegates work too large for one pass to exactly five sanctioned workers: `novahiz-executor`, `novahiz-researcher`, `novahiz-reviewer`, `novahiz-verifier` and `novahiz-docs-auditor`. Worker briefs are self-contained; the primary agent replays every check itself before reporting. It is the only agent that may use `question` and `plan_enter`.

opencode V2 custom agents use ordered `permissions` rules: the last matching rule wins. The agent grants `question` and `plan_enter`, denies `subagent` by default, then re-allows only the five workers above. The legacy V1 `permission` map and `temperature` field do not apply. Removing the `question` grant prevents the pipeline from asking clarifying questions or validating a plan, and the `agent` check reports the drift.

`novahiz-install --clean` removes the retired orchestrator file only when its on-disk sha256 still matches the published value in `install/retired.json` (line endings normalised to LF). A hand-edited file no longer matches and is kept.

## `lea` - e-commerce and dropshipping (subagent)

Source: `adapters/opencode/agent/lea.md`, copied alongside the other agents. Lea is a **subagent** called by the `novahiz` primary agent, not a standalone primary agent. She answers in French and treats the browser as mandatory: Playwright MCP on Edge, with WebKit as the non-Windows fallback. She records state before leaving a page.

She cannot ask the user questions: when a decision needs human validation (unknown target country, purchase, publication, a choice between options), she stops, finishes everything computable, and closes with a "Validations requises" section listing the exact questions the primary agent must ask, each with her recommended option.

Product research follows fixed criteria: mainstream demand, a real problem, and a visible "wow" effect. Margins are calculated after every cost, and a local benchmark comes before pricing; SEO is complete. Products rejected per region are recorded in `lea-blacklist.md`. External e-commerce skills are installed with the commands named in the agent; a missing skill is reported, never invented.

## Related documents

- `docs/HARNESSES.md` — adapter files, slash commands, MCP registration and gate wiring.
- `docs/SKILLS.md` — skill catalogue and lifecycle.
- `docs/CLI.md` — installer flags, including `--clean`.
