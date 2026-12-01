# Catalog System

The catalog is the knowledge base of Novahiz. It defines what categories exist, what keywords trigger them, what skills are required, and what execution roadmaps the agent should follow.

## Files

```
catalog/
├── categories.json    # 20 categories with keywords, skills, roadmaps
├── rules.json         # 15 pre-edit rules (file class + content triggers)
├── providers.json     # 14 external providers (8 MCP + 5 skill packs + 1 commands)
└── overrides.json     # Manual skill curation (power, stars, tags)
```

## categories.json

Each category is a JSON object:

```json
{
  "id": "database-supabase",
  "label": "Database / Supabase",
  "priority": 57,
  "keywords": ["supabase", "postgres", "sql", "rls", "supabase migration", ...],
  "negativeKeywords": ["mockup", "landing"],
  "defaultSkills": ["novahiz-supabase", "novahiz-postgres"],
  "roadmap": {
    "id": "schema",
    "steps": [
      { "id": "plan", "label": "Set the change direction", "kind": "skill", "requireSkills": ["novahiz-plan"] },
      { "id": "clarify", "label": "Remove ambiguities", "kind": "skill", "requireSkills": ["novahiz-clarify"] },
      ...
    ]
  }
}
```

### Fields

| Field | Type | Purpose |
|-------|------|---------|
| `id` | string | Unique identifier |
| `label` | string | Human-readable name |
| `priority` | number | Higher = wins ties in classification |
| `keywords` | string[] | Words that increase the score |
| `negativeKeywords` | string[] | Words that decrease the score |
| `defaultSkills` | string[] | Skills always required for this category |
| `roadmap` | object | Ordered execution steps |

### Roadmap step kinds

| Kind | Blocks? | Purpose |
|------|---------|---------|
| `skill` | Yes (if not loaded) | Load a skill before proceeding |
| `edit` | No | Make code changes |
| `verify` | No | Check that the work is correct |
| `advisory` | No | Informational step |

### Optional steps

A step with `"optional": true` is suggested but not enforced by the gate.

### Laravel project-local skills

The `laravel` category targets PHP/Blade work. It is selected by prompt
keywords (`laravel`, `blade`, `eloquent`, `artisan`, `pest`, ...) and by path
signals (`.blade.php`, `app/Http/**`, `routes/**`, `database/migrations/**`,
`*.php`).

Laravel Boost installs its skills in `<project>/.agents/skills`, and the set
depends on the packages declared in `boost.json`. Those skills are read from
the project root, never copied into the global index:

- `R21-laravel` requires `laravel-best-practices` on a PHP/Blade edit, and only
  when the project root carries an `artisan` file.
- The `laravel-boost` provider declares its ids in `provides`, so the doctor
  counts them as deliverable without running a global install.
- Boost keeps ownership of the MCP server (`php artisan boost:mcp`) and of
  `php artisan boost:install`; Novahiz only recognises what Boost wrote.

Laravel migrations (`database/migrations/*.php`) are not Supabase migrations.
`R3-supabase` selects `**/supabase/**` only, and the `database-supabase` path
signal accepts `supabase/**` and `*.sql`. The generic `migration` keyword was
removed, so a Laravel migration no longer demands the Supabase skills.

## rules.json

Each rule triggers skill requirements based on file class, path, prompt category, or content:

```json
{
  "id": "R13-design-craft",
  "description": "Load novahiz-humanizer, ui-slop-remover and ui-craft-rules on frontend design tasks only.",
  "when": {
    "match": "any",
    "promptCategories": ["design-ui"],
    "pathGlobs": ["**/*.css", "**/*.scss", "**/*.html"]
  },
  "require": ["novahiz-humanizer", "ui-slop-remover", "ui-craft-rules"]
}
```

### Rule selectors

| Selector | Matches |
|----------|---------|
| `fileClasses` | File extension class (code, design, text, config, data) |
| `pathGlobs` | Glob patterns against the file path |
| `promptCategories` | Classified prompt categories |
| `contentMatches` | Content patterns (prose, style, or regex) |
| `contentExcludes` | Negative content patterns |

### Rule combination

- `when.match: "all"` (default) — ALL selectors must match
- `when.match: "any"` — ANY selector can match

## providers.json

Lists external tools that Novahiz can register as MCP servers:

```json
{
  "id": "novahiz-search",
  "label": "Novahiz Search",
  "kind": "mcp",
  "transport": "local",
  "command": ["node", "~/.config/novahiz/mcp/lodestone/index.mjs"],
  "purpose": "House clean-room server: full-text search, symbols, call graph, repo map, git.",
  "categories": ["code", "review"]
}
```

### Provider kinds

| Kind | Registration |
|------|-------------|
| `mcp` | Registered as MCP server in opencode config |
| `skill` | Installed as a skill pack via npm |

A `skill` provider may also carry `provides`: the skill ids it supplies
outside a global install command. `laravel-boost` uses it for the skills Boost
writes into a project's `.agents/skills`, so the doctor counts them as
deliverable while no global install runs.

## overrides.json

Manual curation for skills. Used to adjust scores, add tags, or assign categories that the automatic parser misses.

## Syncing

Run `Novahiz sync` to rebuild the installed-skills index:

```bash
Novahiz sync
```

This walks all skill roots, parses `SKILL.md` frontmatter, and writes `build/installed-skills.json`.
