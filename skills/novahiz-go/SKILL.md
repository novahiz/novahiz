---
name: novahiz-go
description: |
  Go : erreurs enveloppées et inspectables, context propagé, goroutines bornées,
  interfaces au point de consommation, vet et race detector, audit de
  vulnérabilités.
  Déclenché sur un service ou une commande Go, une fuite de goroutine, une erreur
  avalée, un test instable sous -race, ou une dépendance à vérifier.
  Ne pas utiliser pour Rust (novahiz-rust) ni pour Node (novahiz-node).
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-go

## La barrière de base

```bash
go version
gofmt -l .                 # doit ne rien lister
go vet ./...
go test ./... -race
```

`gofmt -l .` qui renvoie un fichier est un échec, pas une remarque. Le race
detector trouve des bugs qu'aucun test fonctionnel ne voit : il fait partie de la
suite, pas d'une campagne ponctuelle.

## Erreurs

- Envelopper avec `%w`, pas `%v` : `fmt.Errorf("charger commande %d: %w", id, err)`.
  Sans `%w`, `errors.Is` et `errors.As` ne répondent plus.
- `errors.Is` pour une sentinelle, `errors.As` pour un type porteur de détails.
- Une comparaison `err == ErrX` se casse dès qu'un intermédiaire enveloppe. Utiliser
  `errors.Is`.
- Pas de `panic` sur une entrée utilisateur ; `panic` pour un invariant de
  programmation.
- Une erreur journalisée **et** retournée produit des doublons dans les logs :
  choisir l'un des deux.

## Context

- `ctx` est le premier paramètre, jamais stocké dans une struct.
- Propager jusqu'aux appels sortants : un `context.Background()` au milieu d'une
  chaîne casse l'annulation et les délais.
- Toujours `defer cancel()` sur un `context.WithTimeout`, sinon fuite de timer.
- Une fonction qui ignore `ctx.Err()` continue de travailler pour rien après
  l'annulation.

## Goroutines

- Toute goroutine a une condition de sortie connue. Sans elle, c'est une fuite.
- Borner le parallélisme : `errgroup.Group` avec `SetLimit(n)`, ou un canal
  tamponné comme sémaphore.
- Écrire dans un canal sans lecteur garanti bloque pour toujours. Fermer un canal
  du côté émetteur, jamais du côté récepteur.
- `sync.WaitGroup` pour attendre, `errgroup` pour attendre **et** remonter la
  première erreur.

## Interfaces et structure

- Accepter une interface, retourner une struct concrète.
- Déclarer l'interface là où elle est consommée, pas dans le paquet qui
  l'implémente : c'est ce qui garde les paquets découplés.
- Une interface d'une méthode est souvent suffisante. `interface{}` en paramètre
  cache un contrat.
- `internal/` pour ce qui ne doit pas être importé de l'extérieur.

## Dépendances

```bash
go mod tidy
go mod verify
govulncheck ./...
```

- `go mod tidy` avant chaque commit : un `go.sum` qui dérive est un build qui
  casse chez le voisin.
- `govulncheck` remonte les vulnérabilités **atteignables**, pas seulement
  présentes : c'est plus utile qu'un simple audit de versions.

## Preuve avant de dire « c'est fait »

```bash
gofmt -l .
go vet ./...
go test ./... -race
govulncheck ./...
```

## Quand ne pas utiliser cette skill

- Rust : `novahiz-rust`.
- Node ou Express : `novahiz-node`.
- Une base Postgres et ses plans : `novahiz-data`.
