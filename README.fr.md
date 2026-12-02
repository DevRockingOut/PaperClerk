# PaperClerk

[English](README.md)

PaperClerk transforme des documents d'affaires (factures PDF, bons de commande, courriels) en données structurées et vérifiées. Claude lit le document, du code vérifie chaque valeur, et une personne ne regarde que les documents qui échouent aux vérifications.

> **L'IA lit, le code vérifie, les humains gèrent les exceptions.**

## Le problème

Beaucoup d'équipes ressaisissent encore à la main leurs factures et leurs commandes. Faire lire un document par un LLM, c'est la partie facile. La partie difficile, c'est de savoir quand faire confiance à ce qu'il a lu. Une extraction qui a l'air correcte mais contient un mauvais chiffre dans le total fait plus de dégâts qu'une extraction qui échoue clairement.

PaperClerk ne croit donc jamais le modèle sur parole :

- Chaque valeur doit citer la ligne du document d'où elle vient, et le code vérifie que la valeur se trouve bien sur cette ligne.
- Les règles d'affaires (les totaux s'additionnent, les taux de taxe sont bons, les dates sont plausibles) s'exécutent en code.
- Un score de confiance est calculé par le code à partir de ces vérifications, pas annoncé par le modèle. C'est lui qui décide si un document est approuvé automatiquement ou envoyé à une personne.
- Un jeu d'évaluation de documents annotés mesure la précision, le coût et la vitesse, pour juger un changement de prompt ou de modèle sur des chiffres.

## Démarrage rapide

Il faut Docker.

```bash
docker compose up --build
```

Ouvrez http://localhost:8080. La commande démarre Postgres, l'API et l'application web. L'API applique les migrations au démarrage. La page Quality se remplit une fois que vous lancez `pnpm eval`.

**Aucune clé d'API nécessaire.** Sans `ANTHROPIC_API_KEY`, l'API utilise `FakeProvider`, qui renvoie des réponses enregistrées au lieu d'appeler Claude. Vous pouvez téléverser ces fichiers (ils sont dans le dépôt) :

| Fichier                             | Résultat                                                          |
| ----------------------------------- | ----------------------------------------------------------------- |
| `samples/invoice-sample.pdf`        | Approuvé automatiquement                                          |
| `samples/invoice-sample-review.pdf` | À réviser (facture ancienne, pas de numéro de commande)           |
| `evals/invoice/001.pdf` … `020.pdf` | Factures synthétiques, en français et en anglais, 3 mises en page |
| `evals/invoice/007.pdf`, `014.pdf`  | En échec : le total dépasse de 100 $ la somme des lignes          |

Les résultats issus de réponses enregistrées portent un badge « Demo data ». Tout autre fichier est marqué `failed`, faute de réponse enregistrée.

**Avec Claude :** copiez `.env.example` vers `.env`, renseignez `ANTHROPIC_API_KEY` (et au besoin `ANTHROPIC_MODEL`, par défaut `claude-sonnet-5-5`), puis relancez `docker compose up`. N'importe quel PDF, `.txt` ou `.eml` fonctionne alors.

L'API est aussi accessible par le serveur web, par exemple `curl http://localhost:8080/api/documents`. Définissez `WEB_PORT` pour utiliser un autre port que 8080.

## Fonctionnement

```mermaid
flowchart LR
    A[Téléversement<br/>PDF · .txt · .eml] --> B[Lignes numérotées]
    B --> C[Extraction<br/>Claude remplit le schéma<br/>et cite les numéros de ligne]
    C -->|la sortie ne respecte pas le schéma| C2[Un nouvel essai<br/>avec l'erreur]
    C2 --> D
    C --> D[Vérification<br/>citations + règles d'affaires]
    D --> E[Score<br/>calculé par le code]
    E -->|score ≥ seuil,<br/>aucun problème de citation| F[Approuvé automatiquement]
    E -->|avertissements ou<br/>problèmes de citation| G[À réviser]
    E -->|une règle de niveau erreur échoue| H[En échec]
    G --> R[Page de révision<br/>une personne corrige ou rejette]
    H --> R
    R -->|les valeurs corrigées<br/>sont revérifiées| I[Approuvé]
    F --> X[Export CSV]
    I --> X
```

1. **Réception :** le fichier devient des lignes de texte numérotées. Ces mêmes lignes sont envoyées au modèle et affichées sur la page de révision, donc les numéros correspondent toujours.
2. **Extraction :** Claude renvoie chaque champ sous la forme `{ value, lines }` grâce aux sorties structurées. Si la sortie ne respecte pas le schéma, un second essai est fait avec l'erreur de validation dans le prompt.
3. **Vérification :** le code vérifie chaque citation (texte, nombres au format français ou anglais, dates dans plusieurs formats) et exécute les règles du type de document.
4. **Aiguillage :** le score part de 1,00 et perd 0,10 par avertissement, 0,25 par citation fausse ou manquante et 0,10 pour un second essai. Une règle de niveau erreur qui échoue donne `failed`. Un score égal ou supérieur au seuil (0,90 par défaut) sans problème de citation donne `auto_approved`. Tout le reste donne `needs_review`.
5. **Révision :** la page de révision affiche les lignes numérotées à côté du formulaire. Cliquer sur un champ surligne sa ligne source, les champs signalés sont en ambre, et « View original » ouvre le fichier téléversé.
6. **Export :** les documents approuvés s'exportent en CSV.

L'application web a quatre pages : **Inbox** (téléversement et statuts), **Review** (révision), **Document types** (les règles de chaque type de document, en lecture seule) et **Quality** (résultats des évaluations). L'interface est en anglais.

## Pourquoi je l'ai construit ainsi

- **Le code calcule le score de confiance, pas le modèle.** La confiance qu'un modèle s'attribue n'est pas fiable. Des points perdus pour des vérifications échouées et des citations fausses s'expliquent à un utilisateur et s'ajustent avec les résultats d'évaluation.
- **Des lignes numérotées plutôt qu'un lecteur PDF.** Citer des numéros de ligne permet au code de vérifier chaque valeur par une simple comparaison de texte et de nombres, et la page de révision affiche les mêmes lignes. Le compromis : la mise en page est perdue, d'où le lien vers le fichier original sur la page de révision. Des zones dans la page seraient plus précises, mais demandent des coordonnées d'OCR et un lecteur PDF.
- **Des sorties structurées plutôt que l'appel d'outil.** Le schéma Zod est converti en JSON Schema et passé comme format de sortie, donc la réponse est toujours du JSON bien formé. Zod la valide quand même, car certaines contraintes (`minimum`, `maxItems`) ne sont pas appliquées par l'API. Un second essai avec le message d'erreur corrige la plupart des échecs, et coûte 0,10 de confiance pour rester visible.
- **Avertissements et erreurs.** Un total faux est une erreur et mène à `failed`. Une date de facture ancienne est seulement suspecte : c'est un avertissement qui baisse le score. La file de révision reste ainsi réservée aux vrais doutes.
- **Un faux fournisseur d'IA.** Les tests et la démo fonctionnent sans clé d'API ni réseau, et une réponse enregistrée donne toujours le même résultat.
- **Des factures d'évaluation synthétiques.** Les générer à partir de JSON donne des réponses exactes gratuitement. Leur faiblesse : elles sont plus propres que de vrais documents. Ajouter de vrais exemples annotés à la main fait partie de la suite.
- **Toute la logique dans `packages/core`.** C'est du TypeScript pur, testé sans NestJS ni React. L'API valide l'entrée, appelle core et enregistre dans Postgres ; l'application web ne fait qu'appeler l'API.
- **La simplicité avant la montée en charge pour la v1.** Les documents sont traités en arrière-plan dans le processus de l'API, suivis par un champ de statut, et les fichiers sont stockés dans Postgres. Pas de file de tâches, pas de stockage de fichiers, pas d'authentification : chacun s'ajoute facilement le jour où il devient nécessaire.

## Comment j'ai utilisé l'IA pour le construire

J'ai construit PaperClerk avec Claude Code, dans le rôle de celui qui relit et qui décide, plutôt qu'en tapant la majorité du code.

- **D'abord une spécification écrite.** `PLAN.md` décrit le produit, les règles fixes (pénalités, seuils, vérification des citations, formes de l'API), la structure des fichiers et sept phases, chacune avec un critère « terminé quand ». C'était la référence de chaque session.
- **Des règles de travail dans `CLAUDE.md`.** Une phase à la fois ; lint, vérification des types et tests à la fin de chaque phase ; aucun commit par l'IA ; poser la question plutôt que deviner ; pas de changement de spécification ni de dépendance supplémentaire sans demander ; les tests n'appellent jamais la vraie API.
- **Une phase, une relecture, un commit.** À la fin d'une phase, Claude Code rapportait ce qu'il avait construit et ce qu'il avait supposé. Je lisais le diff, je lançais l'application, je demandais des changements et je faisais le commit moi-même.
- **Les décisions sont écrites.** Chaque petit choix fait par l'IA, ou par moi quand elle posait la question, est noté avec sa raison dans le journal des décisions à la fin de `PLAN.md`. C'est un historique des compromis, et il a gardé les sessions suivantes cohérentes avec les précédentes.
- **Les tests comme filet de sécurité.** Chaque module de core a ses tests unitaires, et l'API a des tests de bout en bout sur une vraie base Postgres, tous avec le faux fournisseur.

L'IA écrivait le code vite. Mon travail, c'était la spécification, les décisions et la relecture, et c'est de là qu'est venue la qualité.

## Résultats d'évaluation

> **À venir.** Les évaluations réelles sur Claude n'ont pas encore été faites. Cette section sera remplie avec les résultats de `pnpm eval` sur les trois modèles ci-dessous.

Le jeu d'évaluation compte 20 factures synthétiques (français et anglais, 3 mises en page, 1 à 6 lignes, dont 2 avec un total volontairement faux) générées à partir de JSON, donc les bonnes réponses sont connues exactement. Les champs sont comparés après la même normalisation que les citations.

| Modèle              | Précision par champ | Tous les champs justes | Approuvés automatiquement | Précision de l'approbation automatique (cible ≥ 98 %) | Coût / doc | Temps p50 / p95 |
| ------------------- | ------------------- | ---------------------- | ------------------------- | ----------------------------------------------------- | ---------- | --------------- |
| `claude-sonnet-5-5` | —                   | —                      | —                         | —                                                     | —          | —               |
| `claude-opus-5-5`   | —                   | —                      | —                         | —                                                     | —          | —               |
| `claude-haiku-5-5`  | —                   | —                      | —                         | —                                                     | —          | —               |

**La précision de l'approbation automatique** est le chiffre le plus important : parmi les documents que PaperClerk approuverait sans humain, la part où tous les champs sont justes. Les coûts viennent de `config/pricing.json`.

Pour reproduire :

```bash
pnpm eval --usecase invoice --model claude-sonnet-5-5
pnpm eval --usecase invoice --model claude-opus-5-5
pnpm eval --usecase invoice --model claude-haiku-5-5
```

## Ajouter un type de document

Un type de document (un « use case » dans le code) est un seul fichier dans `usecases/` : un schéma Zod, une liste de règles et un seuil d'approbation automatique. L'API, l'application web et la commande d'évaluation le prennent en compte sans aucun changement de code.

```ts
const rules: Rule<PurchaseOrder>[] = [
  required("poNumber"),
  sumEquals("total", (d) => [d.subtotal, d.gst ?? 0, d.qst ?? 0], "subtotal + GST + QST"),
  taxRate("gst", "subtotal", 0.05),
  validDate("orderDate"),
  // Une règle sur mesure est un objet avec id, severity, describe et check.
];

export const purchaseOrder = defineUseCase({
  name: "purchase-order",
  schema,
  autoApproveAbove: 0.9,
  rules,
});
```

Deux types sont inclus : `invoice` (factures) et `purchase-order` (bons de commande), chacun en français et en anglais, avec les taxes du Québec (TPS 5 %, TVQ 9,975 %).

## Structure du projet

```
apps/api        API NestJS (couche mince au-dessus de core), Prisma, tests de bout en bout
apps/web        React + Vite + TanStack Query + Tailwind
packages/core   Règles, citations, score, extraction, fournisseurs d'IA, métriques d'évaluation
usecases/       Un fichier par type de document
evals/          Documents annotés et résultats enregistrés
scripts/        extract, eval, generate-invoices, seed-evals
config/         Prix des modèles
```

<details>
<summary><strong>Développement local</strong></summary>

Il faut Node 24 et pnpm.

```bash
pnpm install
cp .env.example .env
docker compose up -d db        # Postgres sur le port 5433
pnpm --filter @paperclerk/api exec prisma migrate deploy
pnpm api                       # API sur http://localhost:3000 (définissez PORT s'il est pris)
pnpm web                       # application web sur http://localhost:5173
```

| Commande                                     | Rôle                                                                        |
| -------------------------------------------- | --------------------------------------------------------------------------- |
| `pnpm test` / `pnpm lint` / `pnpm typecheck` | Vérifications (les tests de l'API utilisent une base `paperclerk_test`)     |
| `pnpm extract <fichier> --usecase invoice`   | Extrait un fichier et affiche les champs, citations, vérifications et score |
| `pnpm eval --usecase invoice [--model <id>]` | Lance l'évaluation et enregistre le résultat dans `evals/results/`          |
| `pnpm generate-invoices`                     | Régénère les 20 factures synthétiques (graine fixe)                         |
| `pnpm seed-evals`                            | Charge `evals/results/` dans une table `eval_runs` vide                     |

Les tests n'appellent jamais l'API d'Anthropic : ils utilisent `FakeProvider`.

</details>

## Suite

- Évaluations réelles sur les trois modèles, et vraies factures annotées à la main dans `evals/real/`
- OCR pour les PDF numérisés et les images
- Une file de tâches, puis des webhooks pour envoyer les données approuvées vers d'autres systèmes
- Un avertissement quand un total dépasse de beaucoup ce qu'un fournisseur facture d'habitude (demande l'historique des fournisseurs)
- Les taxes des autres provinces que le Québec
- Authentification, et pagination de la liste des documents
