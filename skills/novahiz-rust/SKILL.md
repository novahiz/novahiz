---
name: novahiz-rust
description: |
  Rust : gestion d'erreur sans unwrap, propriété et emprunts au bon endroit,
  clippy comme barrière, concurrence bornée, dépendances auditées, profils de
  compilation.
  Déclenché sur un crate, une erreur d'emprunt, un test qui ne compile pas, une
  performance décevante en release, ou une dépendance à vérifier.
  Ne pas utiliser pour Go (novahiz-go) ni pour du code Python (novahiz-python).
license: Apache-2.0
compatibility: opencode
metadata:
  opencode/autoinvoke: false
  author: Novahiz
  organization: Novahiz
  version: "1.0.0"
---

# novahiz-rust

## Établir la réalité de la boîte à outils

```bash
cargo --version && rustc --version
cargo clippy --all-targets --all-features -- -D warnings
cargo fmt --check
```

`clippy -D warnings` transforme une suggestion en échec : c'est le seul réglage
qui empêche les avertissements de s'accumuler jusqu'à devenir invisibles.

## Ce que le compilateur ne te dira pas

- Un `unwrap()` sur un `Result` est une panique déguisée. Dans une bibliothèque,
  c'est un bug livré ; dans un `main`, c'est acceptable si l'entrée est déjà
  validée.
- `expect("...")` doit dire **pourquoi** c'est impossible, pas « failed ».
- Un `clone()` pour faire taire l'emprunteur est souvent le signe qu'une
  signature prend `T` là où `&T` suffirait.

```rust
fn render(items: &[Item]) -> String   // emprunte
fn render(items: Vec<Item>) -> String // consomme
```

- Un paramètre `&String` se remplace par `&str`, `&Vec<T>` par `&[T]` : plus
  large, gratuit, et ça évite les clones chez l'appelant.

## Erreurs

- `thiserror` pour une bibliothèque (enum d'erreurs typées), `anyhow` pour un
  binaire (contexte). Mélanger les deux dans la même API publique coûte cher.
- `?` convertit via `From` : écrire l'implémentation `From` plutôt que de
  `map_err` partout.
- Une erreur conserve le contexte : `anyhow::Context` ou une variante qui porte
  l'identifiant concerné.
- `panic!` pour un invariant violé, `Result` pour une condition attendue. Un
  serveur ne panique pas sur une entrée utilisateur.

## Asynchrone et concurrence

- Ne jamais bloquer dans un contexte async : `tokio::task::spawn_blocking` pour
  les appels bloquants (disque, CPU lourd, bibliothèque synchrone).
- Borner le parallélisme : `buffer_unordered(n)` ou un sémaphore. Un
  `join_all` sur 100 000 éléments ouvre 100 000 tâches.
- Un verrou tenu à travers un `.await` est un interblocage qui attend son heure.
- `tokio::select!` pour un timeout, avec nettoyage explicite de ce qui est
  abandonné.

## Dépendances

```bash
cargo tree -d          # versions dupliquées d'un même crate
cargo audit            # avis de sécurité
cargo update --dry-run
```

- Deux versions majeures d'un crate dans l'arbre : symptôme d'une dépendance
  transitive à isoler, pas un détail.
- Une dépendance pour trois lignes de code se remplace par trois lignes.

## Performance

- Mesurer en `--release` : un benchmark en debug mesure l'absence d'optimisation.
- `cargo flamegraph` ou `perf` avant toute micro-optimisation.
- LTO et `codegen-units = 1` dans `[profile.release]` quand le binaire est le
  livrable, pas pour une bibliothèque.

```bash
cargo build --release
cargo bench            # si criterion est en place
```

## Preuve avant de dire « c'est fait »

```bash
cargo fmt --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test --all-features
cargo audit
```

## Quand ne pas utiliser cette skill

- Go : `novahiz-go`.
- Python ou Django : `novahiz-python`, `novahiz-django`.
- Front-end (Angular, React, Svelte) : sa skill dédiée.
