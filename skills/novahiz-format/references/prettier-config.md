# Configuration Prettier de Novahiz

```json
{
  "printWidth": 100,
  "singleQuote": true,
  "trailingComma": "all",
  "semi": true,
  "tabWidth": 2,
  "useTabs": false,
  "endOfLine": "lf",
  "arrowParens": "always",
  "bracketSameLine": false
}
```

## Pourquoi ces choix

- `printWidth: 100` réduit fortement les lignes longues relevées par Herald sans produire des lignes trop courtes et fragmentées.
- `singleQuote` correspond au style dominant des projets JavaScript/TypeScript modernes et évite un diff massif lors de la migration depuis un code déjà en guillemets simples.
- `trailingComma: "all"` rend les diffs de tableaux et d'objets stables.
- `endOfLine: "lf"` supprime les faux diffs entre Windows et Linux.
- `arrowParens: "always"` évite les ambiguïtés avec les génériques TypeScript.

## Version épinglée

Prettier `3.10.2` est une dépendance de Novahiz et est installée dans le projet avec `--save-exact`. Ainsi, un membre de la communauté qui installe Novahiz obtient le même formateur, sans recherche de version.

## Éviter les conflits

1. `eslint-config-prettier` doit être la dernière configuration de la chaîne ESLint.
2. Ne pas activer `prettier/prettier` comme règle ESLint si `format:check` tourne déjà en CI : cela double le travail et peut faire échouer la pipeline pour la même cause.
3. Les fichiers générés sont exclus via `.prettierignore`, jamais via des commentaires `prettier-ignore` dispersés dans le code.

## Vérification

```bash
novahiz format:check
npx prettier --check .      # équivalent brut, utile pour diagnostiquer
```
