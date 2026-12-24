# Boîte de réception des revues

La boîte de réception des revues vous permet de faire la revue des pull requests GitHub à côté de vos agents dans Paseo. Claude résume chacune et, avec la revue automatique activée, relit chaque demande pour vous et garde le résultat comme votre revue en attente jusqu’à ce que vous la publiiez. Vos propres pull requests, selon ce dont chacune a besoin ensuite, et les issues qui vous sont assignées ou qui vous mentionnent sont dans le même panneau.

![Le panneau de la boîte de réception à côté d'un agent : les demandes de revue regroupées selon la personne sollicitée, l'une d'elles ouverte avec son résumé, la raison du changement, son impact, les remarques de la revue automatique et Publier la revue](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/panel.png)

## Ce que fait le plugin

| | |
| --- | --- |
| **Résumés** | Chaque demande de revue reçoit un résumé, la raison du changement et son impact avec les risques signalés, rédigés par Claude. Quand votre revue est redemandée, il indique ce qui a changé depuis votre dernière revue. |
| **Mon travail** | Vos pull requests regroupées selon à qui c'est le tour (à vous, prêtes à fusionner, aux relecteurs, brouillons), chacune commençant par son étape suivante. Viennent ensuite les issues qui vous sont assignées ou qui vous mentionnent. |
| **Confier le travail à un agent** | Revue par Claude, Traiter les commentaires, Réparer la CI, Résoudre le conflit et vos propres boutons mettent une demande dans le champ de saisie d'un agent ; une étape suivante va à un agent ouvert dans le dossier de ce dépôt. Rien n'est envoyé tant que vous ne l'envoyez pas, sauf avec les agents que vous démarrez par pull request. |
| **Agir sur plusieurs à la fois** | Actions pour toutes lance une demande pour chaque demande de revue prête. Sélectionner, ou un appui long sur une ligne, choisit les lignes voulues, et une section du bureau choisit toutes ses lignes. Copier place dans le presse-papiers le titre, l'auteur, le lien et le résumé des lignes choisies. Sur le bureau de revue, vous pouvez aussi choisir Par pull request : chacune reçoit son propre agent, dans un nouveau worktree avec la pull request, et tous démarrent aussitôt. |
| **Revue automatique** | Désactivée par défaut. Relit une à une les demandes qui vous sont adressées directement et enregistre ses remarques comme revue en attente, visible de vous seul tant que vous ne la publiez pas. |
| **Demandes d'exécution** | Quand la lecture seule ne suffit pas à confirmer un changement, un relecteur en lecture seule demande à exécuter les vérifications dont il a besoin au lieu de deviner. La demande attend dans Demandes d'autorisation, en haut de Revues à faire, avec la pull request, son commit et son auteur (signalé Hors de l'équipe quand il l'est). Autoriser poursuit cette revue avec tous les outils pour ce commit ; Refuser la poursuit en lecture seule. |
| **Bureau de revue** | L'écran propre de la boîte : les sections, les lignes et la ligne ouverte côte à côte, avec un champ de recherche. Sur téléphone, c'est la liste du panneau. |
| **Vos espaces de travail** | Un espace de travail sur l'une de vos pull requests affiche un badge quand des revues arrivent, et son agent reçoit Traiter ces revues. |
| **Parcourir et notifications** | Les recherches GitHub enregistrées et vos notifications ; une notification pour chaque nouvelle demande, revue ou mention ; un nombre dans la barre latérale. |

![Le bureau de revue : les sections à gauche, les lignes de Revues à faire au milieu, la demande ouverte à droite](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/desk.png)

![Mon travail sur le bureau : mes pull requests avec leur prochaine étape et leurs checks, puis les issues qui me sont assignées ou me mentionnent](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/my-work.png)

![Un espace de travail sur une pull request avec des modifications demandées : les revues au-dessus du champ de saisie et Traiter ces revues](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/workspace.png)

## Fonctionnement

1. Toutes les 10 minutes, ou quand vous appuyez sur Actualiser, le plugin lit vos listes, vos recherches enregistrées et vos notifications avec la commande `gh` de la machine du démon.
2. Claude Sonnet rédige le résumé de chaque demande de revue via la commande `claude` de la même machine.
3. Quand la revue automatique est activée, un agent Paseo en arrière-plan, sur Claude ou Codex, relit une demande une fois que son dernier commit s'est stabilisé, dans la limite quotidienne. Il lit le diff, le dépôt à ce commit, ainsi que la description et les vérifications de la pull request, suit un guide de relecture intégré (vos skills et vos consignes l'emportent sur lui), et n'approuve jamais tant qu'une de ses propres remarques est bloquante. Pendant la revue, une réaction 👀 de votre part marque la pull request, pour que vos autres machines la laissent de côté.
4. Les boutons ne font que remplir le champ de saisie d'un agent. Les écritures sur GitHub n'ont lieu que là où le tableau de la section Données et autorisations l'indique.

## Configuration

- GitHub CLI (`gh`) connecté sur la machine qui exécute le démon Paseo, avec accès aux dépôts dont vous faites la revue.
- Claude Code connecté sur la même machine, comme commande `claude`, pour les résumés. Sans lui, les lignes n'affichent que leur titre.
- Paseo 0.17.5 ou plus récent. Testé sur macOS.

| Réglage | Par défaut |
| --- | --- |
| Portée de la recherche et portée des revues | Vide : des filtres de recherche GitHub comme `org:my-org`, `-label:wip` |
| Revue automatique | Désactivée ; les revues par jour, les horaires, l'attente après le dernier commit, la limite de temps d'une revue, le modèle du relecteur, les skills et vos consignes s'y trouvent |
| Relecteurs par angle | Désactivés ; activés, une PR de plus de 50 fichiers ou 2 000 lignes modifiées reçoit trois relecteurs de plus, qui cherchent chacun un seul type d'erreur (ce que voit l'utilisateur ; sécurité et permissions ; cas limites et pannes), et une seconde vérification relit toutes leurs remarques |
| Ce que devient une revue terminée | Laissée en attente ; ou publiée en commentaire, ou avec son verdict |
| Outils d'une revue que vous lancez | Lecture seule ; ou Tous les outils |
| Actions GitHub directes | Désactivées |
| Dossiers des dépôts | Automatique : le projet Paseo dont le remote git nomme le dépôt |
| Actualisation | Toutes les 10 minutes |

Les réglages s'ouvrent sur une section Vérification quand un réglage retient les revues, par exemple des revues arrêtées à la limite de tours, avec un bouton pour le modifier. Elle suggère aussi de mettre à jour un dossier de dépôt trop ancien pour qu'une revue avec tous les outils emprunte ses paquets, avec la commande à y lancer et un bouton Confier à Claude qui place la demande dans le champ de saisie d'un agent, à vous de l'envoyer ; le plugin ne modifie jamais votre dossier lui-même.

![Les réglages : Vérification, Boîte de réception des revues, Revue automatique, et Cartes et agents](https://raw.githubusercontent.com/SummerRiversound/review-inbox/paseo-v0.16.0/paseo/assets/settings.png)

## Données et autorisations

| Quoi | Où cela va |
| --- | --- |
| Vos listes, recherches et notifications | Lues sur GitHub avec votre connexion `gh`. |
| Écritures sur GitHub | Sous votre nom, uniquement : la revue en attente de la revue automatique (et, si vous le réglez, sa publication en commentaire, en approbation ou en demande de modifications) ; Publier et Supprimer sur une ligne de revue, chacun confirmé sur la ligne ; avec Actions GitHub directes activé, Approuver, Prête pour la revue, Mettre à jour la branche, Relancer la CI en échec et M'assigner ; Terminé et Se désabonner sur une notification ; la réaction 👀 pendant qu'une revue s'exécute. Rien n'est fusionné directement. |
| Résumés | Le dépôt, le titre, la taille, les chemins des fichiers modifiés et la description de chaque pull request vont à Anthropic via Claude Code, facturés à votre compte Claude, sans outils, sans réglages, sans skills ni serveurs MCP. |
| Votre style de revue | Quand la revue automatique est activée, une fois par semaine, jusqu'à 60 de vos propres commentaires de revue (12 000 caractères en tout) partent chez Anthropic de la même façon. |
| Revue automatique | Un dossier contenant le diff, la description et les commentaires de la pull request, les vérifications, les journaux de la CI en échec (les 64 derniers Ko, 5 jobs au plus), ainsi que les fichiers de règles et les skills que vous avez listés, part chez le fournisseur du modèle du relecteur, facturé à votre compte chez lui. |
| Enregistré sur la machine du démon | Les listes, les résumés, les notes, les reports, les lignes masquées et l'état de la revue automatique, dans `plugin-data/review-inbox/` à l'intérieur du dossier Paseo (`~/.paseo`). Vos boutons de carte sont lus dans `actions.json` à cet endroit ; le plugin ne l'écrit jamais. |
| Vos agents | Reçoivent quatre outils : deux lisent et modifient les réglages de la revue automatique comme le ferait l'écran des réglages, et deux listent les demandes d'exécution et les autorisent ou les refusent par pull request et commit. Une autorisation est votre propre confirmation : un agent ne l'utilise que si vous le demandez ou selon une règle que vous avez mise en place ; le plugin n'autorise jamais de lui-même. |

**Revues en lecture seule.** Une revue qui démarre d'elle-même est toujours en lecture seule. Sur Claude, l'agent reçoit seulement Read, Grep et Glob dans son dossier, les deux outils propres au plugin, aucun de vos fichiers de réglages, hooks ou plugins, et toute autre demande d'autorisation est refusée. Sur Codex, elle s'exécute dans un bac à sable en lecture seule, sans réseau, sans recherche web et sans outils Paseo, mais elle peut lire d'autres fichiers et garde les apps ChatGPT auxquelles votre connexion Codex est liée.

**Une revue que vous lancez.** Lancer la revue automatique, Réessayer et Refaire la revue demandent d'abord confirmation, en nommant la pull request et son commit. Avec Tous les outils choisi, seule cette revue s'exécute comme un agent ordinaire à vous, avec vos propres outils, réglages, skills et serveurs MCP : elle peut donc lancer des tests et des commandes, et le texte d'une pull request peut tenter de les diriger. Elle ne répond à aucune demande d'autorisation, si bien qu'elle ne peut faire que ce que vos réglages autorisent déjà. Autoriser une demande d'exécution donne de la même façon tous les outils à cette seule revue, pour ce commit. Avant son lancement, le plugin prépare les dépendances Python (uv) et Node (npm) de la pull request dans le dossier de la revue : depuis le cache de uv, ou par un clone copy-on-write du `node_modules` de votre dossier du dépôt quand son lockfile est le même, en n'installant que ce qui manque.

## Langues

Le panneau, le bureau et les réglages existent en English, 한국어, 日本語, 简体中文, 繁體中文, Español, Português (Brasil), Deutsch et Français. Les résumés et les revues suivent le réglage Langue.

## Limites

- Les listes ont au plus un intervalle d'actualisation, sauf si vous actualisez.
- La revue automatique ne lance qu'une revue à la fois.
- Un espace de travail ne compte comme travaillant sur une pull request que par la branche qu'il a extraite.
