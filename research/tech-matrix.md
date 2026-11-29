# Matrice des technologies back-end et front-end populaires

Recherche du 2026-11-29. Deux questions distinctes, deux colonnes distinctes :
le **vendor** publie-t-il des skills, et le **registre** skills.sh en référence-t-il.
Confondre les deux fait passer une skill de consultant pour une source officielle.

## Tableau

| Technologie | Skills officielles du vendor | Preuve | Entrée skills.sh | Force de la preuve |
|---|---|---|---|---|
| Rust | non trouvé | pas d'org `rust-lang` dans la recherche | `apollographql/skills` → `rust-best-practices` | fichier téléchargé et lu |
| Python | non trouvé | pas d'org PSF/`python` dans la recherche | `wshobson/agents` → `python-code-style` | registre seul, chemin de fichier inconnu |
| Django | non | `vintasoftware/…` est un cabinet, pas la DSF | `vintasoftware/django-ai-plugins` → `django-expert` | fichier téléchargé et lu |
| FastAPI | probablement oui (skill dans le dépôt du framework) | entrée de registre `fastapi/fastapi` | `fastapi/fastapi` | registre seul, chemin non confirmé |
| Go | non trouvé | pas d'org `golang` dans la recherche | `samber/cc-skills-golang` → `golang-error-handling` | fichier téléchargé et lu |
| Ruby on Rails | non | `sergiodxa` est un développeur isolé | `sergiodxa/agent-skills` → `ruby-on-rails-best-practices` | fichier téléchargé et lu |
| .NET / C# | **oui**, org `dotnet` | arbre GitHub `dotnet/skills` : `plugins/dotnet-aspnetcore/skills/dotnet-webapi/SKILL.md` | `dotnet/skills` → `csharp-expert` | arbre GitHub + fichier téléchargé |
| Angular | **oui**, dépôt du framework | entrée de registre `angular/angular` | `angular/angular` → `angular-developer` | registre seul, chemin non confirmé |
| Vite | partiel : `vitejs` publie une skill limitée aux devtools | entrée `vitejs/devtools` | `antfu/skills` → `vite` (tiers) | fichier téléchargé et lu |
| React | non confirmé | pas de skill Meta identifiée | `vercel-labs/agent-skills` → `vercel-react-best-practices` (Vercel, tiers) | registre seul, chemin non confirmé |
| Next.js | oui en substance : `vercel-labs/next-skills` | page `skills.sh/topic/nextjs` | `vercel-labs/next-skills` → `next-best-practices` | registre seul, chemin non confirmé |
| Svelte / SvelteKit | **oui**, org `sveltejs` | arbre GitHub `sveltejs/ai-tools` : `tools/skills/svelte-code-writer/SKILL.md` | `sveltejs/ai-tools` → `svelte-code-writer` | arbre GitHub + fichier téléchargé |

## Ce que la matrice change pour nous

1. **Deux vrais programmes first-party seulement** sur douze : .NET et Svelte.
   FastAPI et Angular ont une skill dans le dépôt du framework, sans page dédiée.
   Tout le reste est communautaire, y compris Rust, Python, Django, Go et Rails.
2. Pour Python, Rust, Django, Go et Rails, **il n'y a donc rien à copier qui fasse
   autorité**. Nos skills sont les premières sur ce terrain : l'exactitude repose
   entièrement sur notre vérification, pas sur un upstream.
3. Les skills communautaires observées partagent un défaut déjà mesuré ailleurs :
   aucune ne contient de test déterministe. La plus forte affordance vue est un
   `allowed-tools` qui autorise `cargo`/`clippy` (Rust) — une permission d'agir,
   pas une preuve de résultat.

## Corpus téléchargé puis supprimé

Le corpus (7 fichiers de cette vague, 8 de la précédente) a été téléchargé, lu,
puis **supprimé** après rédaction des skills propriétaires. La provenance reste
consignée dans `skills-architecture.md` ; les fichiers eux-mêmes ne sont ni
publiés, ni versionnés.

## Points non vérifiés

- Les chemins bruts de Python, FastAPI, Angular, React et Next.js n'ont pas été
  confirmés : quatre essais à `skills/<nom>/SKILL.md` ont renvoyé 404.
- La question « Meta publie-t-il des skills React » reste **non confirmée**, pas
  niée : la page consultée n'était pas citable.
- Les sites vendor (rust-lang.org, docs.python.org, docs.djangoproject.com,
  go.dev, angular.dev, react.dev, nextjs.org, svelte.dev) n'ont pas été ouverts
  un par un. L'absence est établie par la recherche de registre et l'org GitHub,
  pas par une page « skills » absente sur le site officiel.
- Les compteurs d'installation du registre ne sont pas rapportés : illisibles
  proprement dans les réponses archivées.
