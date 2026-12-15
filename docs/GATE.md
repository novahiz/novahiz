# Gate System

The gate is the enforcement mechanism. It inspects every file edit and decides whether to allow or block it based on loaded skills, file class, and content analysis.

## How it works

```
┌─────────────────────────────────────────────────────────────┐
│                    TOOL CALL (edit/write/patch)             │
│                    file: src/components/Hero.tsx            │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                 FILE CLASSIFICATION                         │
│                                                             │
│  src/components/Hero.tsx → "design"                         │
│                                                             │
│  Rules:                                                     │
│  • *.ts, *.js, *.py, *.go, *.sql, *.sh, ... → "code"       │
│  • *.css, *.scss, *.html, *.vue, *.svelte, *.tsx → "design" │
│  • *.md, *.txt, *.rst → "text"                             │
│  • *.json, *.yaml, *.toml, *.csv → "data"                  │
│  • *.env, *.ini, *.cfg, dotfiles → "config"                │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                 RULE MATCHING                               │
│                                                             │
│  For each rule in catalog/rules.json:                       │
│                                                             │
│  R13-design-craft:                                          │
│    match: any                                               │
│    promptCategories: ["design-ui"] OR pathGlobs: css/html   │
│    → Is this a frontend design task?                        │
│      If YES: require novahiz-humanizer                      │
│              + ui-slop-remover + ui-craft-rules             │
│    (Humanizer and ui-slop-remover are design-only.)         │
│                                                             │
│  R14-impeccable:                                            │
│    match: any                                               │
│    promptCategories: ["design-ui"] OR pathGlobs: css/html   │
│    → require impeccable (critique/audit/polish playbooks)   │
│                                                             │
│  R3-supabase:                                               │
│    promptCategories: ["database-supabase"]                  │
│    → Was the prompt classified as Supabase?                 │
│      require novahiz-supabase + novahiz-postgres  │
│                                                             │
│  R4-playwright:                                             │
│    promptCategories: ["browser"]                            │
│    → require novahiz-browser                           │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                 ROADMAP ENFORCEMENT                         │
│                                                             │
│  Primary category: database-supabase                        │
│  Roadmap: schema                                            │
│                                                             │
│  Every non-optional step that carries requireSkills:        │
│  • kind "skill", "edit", "verify" or "advisory"             │
│  • the pipeline steps (plan, clarify, implement, converge)  │
│    are enforced wherever the roadmap puts them              │
│                                                             │
│  Skipped: optional steps only                               │
│  • an optional step never adds a required skill             │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                 SKILL VERIFICATION                          │
│                                                             │
│  Check installed skills index (build/installed-skills.json):│
│  • Is the skill installed? If not → unmatchedRequired       │
│    (reported but does NOT block — the skill doesn't exist)  │
│                                                             │
│  Check loaded skills in session:                            │
│  • Is the skill loaded? If not → missingSkills              │
│    (BLOCKS the edit)                                        │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                 CONTENT ANALYSIS                            │
│                                                             │
│  Placeholder detection:                                     │
│  • TODO, FIXME, XXX, HACK markers                           │
│  • "not implemented", "coming soon"                         │
│  • <placeholder>, <your_code>                               │
│  • lorem ipsum, ... rest of, implement me                   │
│                                                             │
│  If placeholders found in code/design → BLOCK               │
└──────────────────────────┬──────────────────────────────────┘
                           │
                           ▼
┌─────────────────────────────────────────────────────────────┐
│                 VERDICT                                     │
│                                                             │
│  allow: false                                               │
│  missingSkills: ["novahiz-supabase", "novahiz-postgres"]    │
│  reasons: ["missing skill: novahiz-supabase"]               │
│                                                             │
│  Exit code: 2 → ADAPTER THROWS → MODEL SEES ERROR          │
└─────────────────────────────────────────────────────────────┘
```

## File classes

The gate classifies files by extension:

| Class | Extensions |
|-------|------------|
| `code` | `.ts`, `.js`, `.mjs`, `.cjs`, `.py`, `.go`, `.rs`, `.java`, `.kt`, `.swift`, `.php`, `.dart`, `.rb`, `.c`, `.cpp`, `.h`, `.sh`, `.ps1`, `.sql` |
| `design` | `.css`, `.scss`, `.sass`, `.less`, `.styl`, `.html`, `.htm`, `.vue`, `.svelte`, `.astro`, `.jsx`, `.tsx` |
| `text` | `.md`, `.mdx`, `.txt`, `.rst`, `.adoc` |
| `data` | `.json`, `.jsonc`, `.yaml`, `.yml`, `.toml`, `.csv`, `.tsv`, `.xml` |
| `config` | `.env`, `.ini`, `.cfg`, `.conf`, dotfiles (`.gitignore`, `.eslintrc.json`, …) |
| `other` | anything else (including `.db` and `.sqlite`, which have no mapping) |

Note the deliberate differences from intuition: `.tsx`/`.jsx` are `design` (component styling surfaces), `.json`/`.yaml` are `data`, and `.sql` is `code`.

## Rule selectors

Each rule has a `when` block with optional selectors:

| Selector | Meaning |
|----------|---------|
| `fileClasses` | Match the file's class |
| `pathGlobs` | Match the file path against glob patterns |
| `promptCategories` | Match the prompt's classified categories |
| `contentMatches` | Check if the diff content contains prose/style/regex |
| `contentExcludes` | Check if the diff content does NOT contain patterns |

Selectors are combined with `when.match`:
- `"all"` (default) — ALL selectors must match
- `"any"` — ANY selector can match

## Content scope (P1)

A content rule may not fire from a prompt category alone. The category describes
the session; the file decides whether a content skill has anything to act on.

Incident: translating labels in three `lang/*.json` files demanded
`novahiz-keyword-intent`, `novahiz-seo-technical`, `novahiz-seo-onpage` and
`novahiz-geo-aeo`. Four unrelated skills and several turns were lost because the
prompt was classified `seo-geo` and every roadmap step fired on every file.

Rules now enforced by `src/content-scope.ts` and `src/gate.ts`:

- A translation catalogue (`lang/`, `locales/`, `i18n/`, `messages/` with a data
  extension) is not a content surface. Content rules do not match it, and a
  content category (`seo-geo`, `content`, `research`, `performance`,
  `design-ui`, `docs-writing`, `browser`) applies no roadmap to it.
- A `.blade.php` view, or a PHP file under a views tree, is a UI source. The
  design rules R13 and R14 fire on it, as they do on `.tsx`.
- A rule whose `when.promptCategories` names a content category must also carry
  `fileClasses`, `pathGlobs` or `projectGlobs`. `loadSpec` prints a one-time
  warning for any rule that does not. `design-ui` rules are exempt because the
  gate already applies a UI-source guard to them.
- R12 (web extract) now scopes to `fileClasses: ["text"]` and R19 (web
  performance) to `["code", "design"]`, so neither can fire on a data file.

Proof lives in `tests/gate-file-context.test.ts` and `tests/p1-cli-proof.mjs`.

## Content analysis

- **`hasProse`** — detects natural language in code changes (comments, strings, documentation)
- **`hasStyle`** — detects CSS/styling patterns (className, styled-components, tailwind classes)
- **`isTrivial`** — detects very small changes (below `minChange` threshold)
- **`hasPlaceholder`** — detects TODO/FIXME markers and placeholder content

## Ignored files

The gate ignores these patterns by default:
```
**/node_modules/**, **/dist/**, **/build/**, **/coverage/**
**/vendor/**, **/*.min.*, **/*.map, **/package-lock.json
**/pnpm-lock.yaml, **/yarn.lock, **/bun.lockb
**/__snapshots__/**, **/*.snap, **/*.generated.*
```

## Gate modes

| Mode | Behavior |
|------|----------|
| `block` | Missing skills → edit is blocked (exit 2) |
| `warn` | Missing skills → warning logged, edit allowed |
| `audit` | Missing skills → logged for review, edit allowed |

## Session resolution (P2)

A skill commit is stored per `(session, fingerprint)`. When the writer and the
reader disagree on the session id, a valid commit is invisible and every
requirement stays in place.

Incident: `novahiz_skills_commit` accepted a commit under the literal session
`default` while the gate looked up `ses_dacfba…`. The commit was valid, the gate
never saw it.

`src/session-resolve.ts` is now the only resolver, shared by `novahiz gate`, the
`novahiz-gate` MCP server and the `novahiz-tools` MCP server. It resolves, in
order:

1. the explicit `--session` argument (or the tool's `session` argument);
2. `OPENCODE_SESSION_ID`;
3. the session the gate last attributed to this project, when exactly one is
   live in the last 15 minutes;
4. the literal `default`.

Step 3 never guesses between two live sessions: an ambiguous project resolves to
`default`. The literal `default` is never recorded as a project session, and
gate verdicts now expose `session` and `sessionSource` (`argument`, `env`,
`default-for-project`, `default`) so a mismatch is visible instead of silent.

## Advisory selection (P3)

A commit records which advisory skills the model keeps. Before P3, a commit had
to justify skipping every advisory skill of the declared categories — including
steps the roadmap never applies to the file being edited.

`novahiz_skills_commit` (and `novahiz_skills_status`) now accept the target
`file` and the `prompt`. When both are present, the server runs the gate itself
on that target and stores the **proposed set**: the non-mandatory skills the
gate would require. A drop reason is then required only for skills in that set.

- The set is computed by `evaluateGate`, never supplied by the agent, so it
  cannot be used to waive a rule.
- An id outside the category's advisory set is refused
  (`skill non proposée pour ces catégories`).
- Without a file, or for a commit written before this change (no `proposed`
  field), validation keeps its historical strictness: every advisory skill of
  the category must be selected or dropped with a reason.
- `readCommit` revalidates an entry against its own stored `proposed` set, so a
  hand-edited store cannot claim a narrower set than the catalogue allows.

## Commit lifetime (P4)

A commit lives 12 hours (`COMMIT_TTL_MS`). It is invalidated by a change of
prompt fingerprint or of categories, not by a timer that fires mid-task.

Incident: a 30-minute TTL expired during a long refactor and the gate fell back
to blocking without a word. The agent re-loaded skills it had already committed,
twice.

`lookupCommit` returns a state the gate now surfaces as `commitState` and, when
relevant, as a warning reason:

| State | Meaning |
|-------|---------|
| `valid` | Applied for this session, fingerprint and categories. |
| `expired` | Written for this session and fingerprint, past its expiry: `skill selection commit expired at <date>; call novahiz_skills_commit again`. |
| `categories-changed` | Written for other categories: `commit written for design-ui does not apply to security; nothing is waived this turn`. |
| `missing` | No commit for this session and fingerprint (normal first pass). |
| `invalid` | Present but self-contradictory or rejected by `validateSelection`. |

A commit is never applied outside the session that wrote it, and the ledger
checks (trace, claims) keep using the resolved session from P2.

## Reload messages (P7)

A denial caused by missing skills is rewritten into a directive the agent
executes immediately: load the named skills, retry the exact call, resume.
The directive is now restricted to what can actually change the verdict:

- a skill already loaded in the session is never asked for again; the message
  says the gate is not seeing it and points at `novahiz doctor` (resolved
  session, skill index);
- a skill the installed index does not know (`required skill absent from index,
  still enforced: …`) is named as unloadable and the message points at
  `novahiz sync` / `novahiz install --yes` instead of a retry that cannot pass;
- `novahiz-gate` is added only when it is not loaded yet;
- when nothing can be loaded, no retry is promised;
- the second identical failure escalates to a diagnosis, with the same facts.

`src/gate-repair.ts` is the source; the installed plugin carries an identical
inlined copy, and `tests/gate-repair.test.ts` compares the two outputs.

## Daemon resilience (P5)

The plugin talks to one warm gate process over newline-delimited JSON
(`src/gate-daemon.ts`). Three failure modes are now bounded:

| Failure | Before | Now |
|---|---|---|
| A client sends a line that never ends | the buffer grew without limit | past 8 MiB the request is answered `status 1, request exceeds …` once, and its remainder is dropped up to the next newline |
| The client disappears (stdout EPIPE) | unhandled `error` event, daemon crash with a stack | the daemon exits 0; the next gated call respawns it |
| Requests still buffered when the daemon decides to exit after 3 infrastructure failures | they were answered by a dying process | they get `status 1, restarting after an infrastructure failure` |

On the client side, a daemon that emits more than 8 MiB without a newline has
its pending requests failed closed and the child killed; the next call respawns.
A timeout still kills the child, and every failure path returns `spawnError`,
which the caller turns into a deny.

## Read-only diagnostics (P6)

A shell command is exempt from the gate only when it provably cannot write.
The check stays conservative: an unknown command, a chain, a redirect or a
substitution keeps the command gated. P6 extends the proven set to the
diagnostics an agent actually runs while investigating:

| Family | Read form | Still gated |
|---|---|---|
| `git` | `remote -v`, `tag -l`, `config --get/--list`, `stash list/show`, `worktree list`, `reflog [show]`, `shortlog`, `cat-file`, `count-objects` | `tag <name>`, `remote add`, `config key value`, bare `stash`, `stash pop/drop`, `worktree add` |
| `find` | any predicate except the writing ones | `-exec`, `-execdir`, `-ok`, `-delete`, `-fprint*`, `-fls` |
| `docker` | `ps`, `images`, `logs`, `inspect`, `version`, `info`, `history`, `top`, `port`, `diff`, `compose ps/logs/config/top/images` | `run`, `exec`, `compose up/down/restart` |
| `php` | `-v`, `--version`, `-l <file>` | running code, `artisan migrate` |
| `composer` | `--version`, `show`, `diagnose`, `validate`, `licenses`, `why`, `outdated`, `search` | `install`, `require`, `update` |
| `npm/pnpm/yarn` | `--version`, `ls`, `view`, `outdated`, `audit` (without `fix`), check scripts | `install`, `audit fix`, `ls --fix` |
| `pip` | `list`, `show`, `freeze`, `check` | `install` |
| readers | `netstat`, `ipconfig`, `ping`, `nslookup`, `printenv`, `uname`, `sha256sum`, `tree`, `which`, `Get-Command` | anything that writes |

A destructive command is still checked before this exemption, and a pipeline is
still exempt only when its source is read-only and every stage is a formatter.

## Gate availability (never stuck)

The gate may refuse a call for a policy reason, but it must never become
unable to recover. Four mechanisms, each with its test:

| Mechanism | What it prevents | Where |
|---|---|---|
| Repair commands are always exempt | the gate blocking `novahiz sync`/`repair`/`doctor`, the commands that fix it | `src/readonly.ts` (`NOVAHIZ_ALWAYS_ALLOWED`, closed list; `gate on|off`, `clean`, restores and credential removals stay gated) |
| Index-vs-disk check in repair | a skill on disk but absent from `installed-skills.json` being demanded forever | `src/repair.ts` (`skills-index`, repaired by `novahiz sync`) |
| Daemon circuit breaker | respawning a broken daemon on every tool call | `adapters/opencode/novahiz-plugin.ts` (3 failures open the circuit, one clean answer closes it) |
| One-shot fallback | a wedged daemon denying the session | same file: on a daemon `spawnError`, the CLI is invoked once; only its failure denies |

A `DB open failed` denial names the repair command and the `NOVAHIZ_GATE=off`
escape hatch instead of stopping at the error. Fail-closed still holds: when
both the daemon and the CLI fail, the call is denied.

## Escape hatch

Set `NOVAHIZ_GATE=off` (or `NOVAHIZ_GATE=0`) to disable the gate entirely for a session.

## Exit codes

| Code | Meaning |
|------|---------|
| `0` | Edit allowed |
| `1` | Gate error (install issue, bad config) |
| `2` | Edit blocked (missing skills or placeholder) |
