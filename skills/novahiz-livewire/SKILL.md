---
name: novahiz-livewire
description: Construit, corrige et teste des composants Livewire dans une application Laravel + Blade : classe de composant, propriétés publiques, actions, validation, pagination, événements et tests Livewire::test. Déclenché sur un composant Livewire, une vue livewire Blade, un formulaire réactif Blade, un état qui ne se rafraîchit pas, ou un test de composant. Se distingue de novahiz-laravel (conventions Laravel générales, Eloquent, migrations) et de ui-craft-rules (design pur).
license: Apache-2.0
compatibility: opencode
metadata:
  author: Novahiz
  version: "1.0.0"
---

# novahiz-livewire

Le composant Livewire est une frontière : une classe PHP côté serveur, une vue Blade côté rendu, et un protocole qui renvoie l'état entre les deux. La plupart des bugs viennent d'un état public trop large, d'une requête refaite à chaque frappe, ou d'une validation oubliée côté action.

## Le contrat de version

Aucune API Livewire ne s'écrit de mémoire. La source qui fait foi est le paquet installé :

```bash
composer show livewire/livewire
php artisan about --only=environment
```

Puis le code réel dans `vendor/livewire/livewire/src`. Exemple vérifié dans ce projet : le trait de pagination est `Livewire\WithPagination` (`vendor/livewire/livewire/src/WithPagination.php`), et `wire:model.live.debounce.300ms` et `Livewire::test()` fonctionnent tels quels.

## Créer un composant

```bash
php artisan make:livewire ProductGrid
```

Produit `app/Livewire/ProductGrid.php` et `resources/views/livewire/product-grid.blade.php`. L'enregistrement est automatique dans les versions récentes ; vérifier avec `php artisan livewire:list` si la commande existe dans la version installée.

Rendu dans une page Blade :

```blade
<livewire:product-grid />
```

## État public : le minimum

Une propriété publique est sérialisée à chaque requête et exposée au navigateur. Elle doit contenir ce que l'utilisateur voit, jamais un secret, une instance de modèle complète ou une connexion.

- Types scalaires, tableaux bornés, identifiants.
- Modèle Eloquent acceptable si nécessaire, mais préférer un identifiant ou un DTO aux champs explicites.
- Les propriétés calculées passent par `#[Computed]` plutôt que d'être recalculées dans chaque rendu.
- Rien de sensible : mot de passe, token, clé d'API.

## Actions et validation

Chaque action qui écrit valide à la frontière puis autorise sur la ressource :

```php
public function save(): void
{
    $validated = $this->validate([
        'title' => ['required', 'string', 'max:255'],
    ]);

    $guide = Guide::findOrFail($this->guideId);
    $this->authorize('update', $guide);

    $guide->update($validated);
    session()->flash('status', 'Guide enregistré.');
}
```

- `$this->validate()` retourne les données validées ; ne jamais lire `$this->all()` pour reconstruire une entité.
- `authorize` sur la ressource, pas seulement l'affichage : un composant peut être appelé par le protocole sans passer par la page.
- Les attributs mass-assignables restent bornés (`$fillable` explicite) même quand la validation est faite.

## Recherche, filtres, pagination

Pattern vérifié dans ce projet :

```php
use Livewire\WithPagination;

public string $q = '';

public function updatingQ(): void
{
    $this->resetPage();
}

public function render()
{
    $products = Product::query()
        ->published()
        ->when($this->q !== '', fn ($query) => $query->where('model', 'like', '%'.$this->q.'%'))
        ->paginate(12);

    return view('livewire.product-grid', ['products' => $products]);
}
```

- `wire:model.live.debounce.300ms` pour une frappe : sans `debounce`, une requête par caractère.
- `wire:model` simple (en différé) quand le formulaire n'a pas besoin de réagir à chaque frappe.
- Toujours borner une liste client (`paginate`, `limit`) : Livewire ne protège pas d'une requête qui rend 10 000 lignes.
- `resetPage()` dès qu'un filtre change, sinon la page 3 d'un résultat qui n'en a plus affiche du vide.

## Événements et communication

- `$this->dispatch('event-name', payload: ...)` côté émetteur ; `#[On('event-name')]` côté récepteur.
- Un événement porte une donnée sérialisable ; jamais un objet de service.
- Préférer un événement ciblé à un re-render global.

## Performance

- Une requête par rendu, pas par propriété : charger une fois, réutiliser.
- `with()` pour éviter les N+1 dès qu'une boucle lit des relations.
- `select()` quand la vue n'utilise que quelques colonnes, surtout sur les tables à colonnes JSON lourdes.
- `wire:key` sur chaque élément d'une liste pour un DOM stable.
- `wire:loading` pour un retour immédiat ; un rendu lent sans indicateur est un bug d'expérience.

## Tests (Livewire::test)

Le test se fait sans navigateur et vaut mieux qu'un test de méthode privée :

```php
use App\Livewire\ProductGrid;
use Livewire\Livewire;

Livewire::test(ProductGrid::class)
    ->set('q', 'HIK')
    ->assertSee('Modèle hik-1')
    ->assertDontSee('Modèle par-1');
```

Assertions utiles : `assertSet`, `assertSee`, `assertDontSee`, `assertHasErrors`, `assertDispatched`, `assertRedirect`, `assertForbidden`.
Les tests HTTP classiques (`$this->get('/')`) restent la preuve d'intégration de la page complète.

```bash
php artisan test --filter=ProductGrid
php artisan test --parallel
```

## Sécurité

- Une action publique est joignable par protocole : autoriser dedans, pas seulement dans la vue.
- `{{ }}` échappe ; `{!! !!}` seulement sur du contenu déjà filtré (JSON-LD, markdown assaini).
- Valider les uploads (`wire:model` sur un fichier) : type MIME, taille, extension, et stockage hors du web root public.
- Un identifiant public peut être deviné : ne jamais le traiter comme une preuve d'appartenance.

## Anti-patterns

- Tout garder dans une seule propriété `public array $state` non validée.
- Appeler la base dans une boucle Blade au lieu d'un `with()`.
- `wire:model.live` partout : chaque frappe devient une requête.
- Un composant géant qui mélange formulaire, liste et navigation ; découper par responsabilité.
- Journaliser l'état Livewire complet : il peut contenir des données personnelles.
- Tester seulement le rendu HTML et jamais les actions.

## Preuve avant de dire « c'est fait »

```bash
php artisan test --filter=<Composant>
npm run build   # si des assets Blade/Tailwind sont touchés
php artisan route:list --json
```

Une réponse qui n'a exécuté aucun de ces contrôles n'a rien prouvé.

## Quand ne pas l'utiliser

- Un simple formulaire HTML sans état réactif : Blade + controller classique suffit.
- Du design pur (hiérarchie, palette, motion) : `ui-craft-rules` et `impeccable`.
- Des conventions Laravel générales (Eloquent, migrations, queues) : `novahiz-laravel`.
