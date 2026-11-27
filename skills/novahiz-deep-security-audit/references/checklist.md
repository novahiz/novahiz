# Checklist d'audit — référence opérationnelle

Chaque ligne porte la commande à exécuter et le résultat attendu. Un audit ne coche une ligne que si la commande a réellement tourné et si son résultat est consigné dans le rapport daté.

## JWT et signature

- JWKS public : `curl -s https://<project>.supabase.co/auth/v1/.well-known/jwks.json`. Attendu : `alg` = ES256 ou RS256 (asymétrique). HS256 seul = ÉCART.
- Secret hors code : vérifier que `jwt_secret` n'apparaît pas en littéral dans `supabase/config.toml`. Attendu : `env(...)` ou absent (géré au Dashboard).
- Variables exposées au navigateur : chercher `NEXT_PUBLIC_`, `VITE_`, `PUBLIC_` associées à un secret. Attendu : aucune.

## Droits

- Rôle : chercher où le rôle est lu. Attendu : `public.profiles` ou `app_metadata` ; jamais `user_metadata` (modifiable par l'utilisateur).
- RLS : vérifier `USING` et `WITH CHECK` sur UPDATE, et l'absence de `GRANT ALL ... TO anon`.
- Audit : table d'audit des actions admin présente et alimentée.

## Secrets

- Code : `python scripts/audit_secrets.py .`
- Historique : `python scripts/audit_git_history.py .` — couvre le add-then-remove, les branches et les tags.
- Toute trouvaille : rotation chez le fournisseur d'abord. La réécriture d'historique ne supprime pas l'exposition (clones, forks, caches CI).

## Logs (OWASP ASVS V16)

- Centralisation : les logs sont-ils agrégés hors de l'application (SIEM, observability, table d'audit) ?
- Métadonnées : horodatage UTC, `who/what/when/where`, format structuré.
- Protection : stockage séparé, non modifiable par les identifiants de l'application, transport TLS.
- Exclusion : mots de passe, tokens, cookies de session, clés, PII — jamais journalisés en clair.
- Alertes : échecs d'authentification, échecs d'autorisation, tentatives de contournement.

## Après exposition d'un secret

1. Révoquer/rotater chez le fournisseur.
2. Déployer la nouvelle valeur partout (Vercel, Netlify, Supabase, etc.).
3. Vérifier les journaux d'usage du fournisseur sur la période d'exposition.
4. Réécrire l'historique seulement si le dépôt est public ou très forké, en connaissance des coûts (re-clone de tous les collaborateurs).
