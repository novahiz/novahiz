---
name: novahiz-deep-security-audit
description: |
  Audit de sécurité approfondi et vérifiable d'un dépôt : secret de signature JWT et algorithmes (HS256 vs ES256), droits utilisateur et source du rôle (app_metadata vs profiles/RLS), secrets en dur dans le code, secrets dans tout l'historique git (add-then-remove, branches, tags), journalisation centralisée et exposition de données sensibles dans les logs (OWASP ASVS V16). Produit un rapport daté avec statut PASS / RISQUE OUVERT / ÉCART par critère, chaque affirmation appuyée sur une commande exécutée. Utiliser quand l'utilisateur dit « audit de sécurité », « vérifie les JWT », « vérifie les droits », « cherche des secrets dans l'historique git », « vérifie les logs », ou demande un audit OWASP/CWE complet. À ne pas confondre avec novahiz-security qui fait le scan de patterns OWASP/CWE du code courant, ni avec novahiz-audit qui vérifie la conformité de la session Novahiz : celle-ci couvre en plus l'historique git, l'infrastructure Auth et la journalisation. Ne pas utiliser pour un simple lint ou un audit de performance.
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  version: "1.0.0"
---

# Audit de sécurité approfondi

Audit de sécurité complet et prouvable. Chaque critère est vérifié par une commande réellement exécutée, pas déduit de la lecture du code. Le rapport distingue ce qui est prouvé, ce qui reste ouvert, et ce qui n'a pas pu être vérifié.

## Quand l'utiliser

- « Fais un audit de sécurité du projet. »
- « Vérifie que la clé JWT n'est pas dans le code et que l'algorithme est sûr. »
- « Vérifie les droits des utilisateurs et les politiques RLS. »
- « Cherche s'il y a des secrets dans l'historique git. »
- « Vérifie les logs, et s'il n'y en a pas, mets en place une journalisation centralisée. »

## Contrat

Garantit : un rapport daté avec un statut par critère, des commandes exécutées et leurs résultats, un scan de l'historique git complet (tous les commits, tous les refs), et une vérification de la configuration Auth/JWT via les API du fournisseur.

Ne garantit pas : l'absence de secrets dans les systèmes externes (journaux d'outils, CI, issue trackers, objets stockés, appareils des développeurs), la validité d'une clé révoquée qui réapparaîtrait, ni une remise effective des e-mails. Un scan de secrets ne prouve jamais qu'un secret n'existe pas ailleurs. La rotation d'un secret exposé est une action séparée, à faire en priorité sur le fournisseur avant toute réécriture de l'historique.

## Étapes

1. **Cadrer** : identifier le dépôt, la branche, le fournisseur Auth, la période et ce qui est hors périmètre. Écrire ces informations en tête du rapport.
2. **JWT et signature** : récupérer le JWKS public (`/.well-known/jwks.json`) et lire `alg`/`kty`. Vérifier que le secret de signature n'est pas dans le dépôt ni dans une variable exposée au navigateur (`NEXT_PUBLIC_`, `VITE_`, `PUBLIC_`). Un alg symétrique (HS256) est un ÉCART ; ES256/RS256 est un PASS.
3. **Droits utilisateur** : vérifier que le rôle vient de la base (`profiles`) ou de `app_metadata`, jamais de `user_metadata` modifiable par l'utilisateur. Vérifier les politiques RLS (SELECT/UPDATE avec `USING` et `WITH CHECK`), l'absence de `GRANT` dangereux à `anon`, et la table d'audit des actions admin.
4. **Secrets dans le code** : lancer `scripts/audit_secrets.py` sur le dépôt. examiner chaque correspondance : nom de variable manquante dans un `console.error` et `JSON.stringify` d'un script JSON-LD sont des faux positifs ; une valeur littérale est un RISQUE OUVERT.
5. **Secrets dans l'historique git** : lancer `scripts/audit_git_history.py`. Scanner tout `git log --all -p`, pas seulement le diff du HEAD : un secret ajouté puis retiré reste dans l'historique. Vérifier aussi qu'aucun fichier `.env` n'a jamais été commité. Toute trouvaille est un RISQUE OUVERT : rotation chez le fournisseur d'abord, réécriture d'historique ensuite seulement si nécessaire.
6. **Logs** : vérifier qu'un système centralisé existe (SIEM, plateforme d'observability, table d'audit applicative). Vérifier qu'aucune donnée sensible n'est journalisée. En l'absence de journalisation centralisée, créer un ÉCART avec des recommandations conformes OWASP ASVS V16 (horodatage UTC, format structuré, stockage séparé et non modifiable, exclusion des secrets/PII, alertes).
7. **Rapporter** : écrire le rapport daté dans `.novahiz/SECURITY-AUDIT-YYYY-MM-DD.md`, puis énoncer les trois listes : prouvé, ouvert, non vérifiable. Ne jamais présenter un « scan non exécuté » comme réussi.

## Vérification

```
python scripts/audit_secrets.py --help
python scripts/audit_secrets.py .
python scripts/audit_git_history.py --help
python scripts/audit_git_history.py .
```

Les deux scripts produisent une sortie structurée et ne modifient aucun fichier. Codes de sortie : 0 = scan terminé sans finding, 1 = findings à examiner, 2 = erreur d'utilisation.

## Limites

- Aucun scan ne couvre les journaux d'outils agents, les CI, les dépôts externes ou lesClone locaux : autrement dit, l'absence de résultat ne prouve pas l'absence de secret.
- La vérification des droits par API Auth exige des identifiants d'administration ; sans eux, le critère reste « non vérifiable ».
- La rotation d'un secret exposé et la réécriture de l'historique git sont des actions externes et destructives : elles nécessitent l'accord explicite de l'utilisateur.
- Un « delivered » d'un fournisseur d'e-mails prouve l'acceptation, pas la remise dans la boîte du destinataire.
