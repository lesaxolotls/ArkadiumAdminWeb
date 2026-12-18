# ArkadiumAdminWeb

Site web d'administration du serveur Unturned Arkadium. Déploiement prévu sur Render avec Docker.

## Fonctions

- Connexion administrateur par mot de passe et cookie signé HttpOnly/Secure.
- Tableau de bord et test de disponibilité du panel.
- Catalogue d'objets (recherche par nom, ID et catégorie).
- Commandes day, night, give, tp, kick et ban via ArkadiumAdminPanel.
- Le jeton du plugin reste côté serveur, jamais dans le navigateur.

## Déploiement sur Render

1. Dans Render, crée un **New Web Service** et connecte le dépôt `lesaxolotls/ArkadiumAdminWeb`.
2. Choisis l'environnement **Docker** (Render détecte le Dockerfile à la racine).
3. Configure les variables :
   - `SESSION_SECRET` : chaîne aléatoire longue d'au moins 32 caractères.
   - `ADMIN_PASSWORD` : mot de passe fort, au moins 12 caractères.
   - `GAME_PANEL_URL` : URL du panel, par exemple `http://91.197.55.180:26710`.
   - `GAME_PANEL_TOKEN` : contenu local de `panel-token.txt`, à saisir uniquement dans les variables secrètes Render.
4. Déploie. Le contrôle de santé est `/health`.

Le serveur écoute sur le port défini par Render, avec 10000 par défaut en local.

## Catalogue Unturned

`data/items.json` est volontairement vide. Il doit être rempli avec des données exactes de la version utilisée sur le serveur :

```json
{
  "items": [
    { "id": "123", "name": "Nom exact en jeu", "category": "Construction" }
  ]
}
```

Ne pas inventer d'ID. Il faudra importer un catalogue fiable correspondant à la version du jeu.

## Sécurité et limites à connaître

Le panel OpenMod existant écoute actuellement en HTTP avec un jeton Bearer. Le trafic Render -> PluxByte n'est donc **pas chiffré** avec cette configuration. Ne déploie pas l'accès au panel sur Internet avant d'avoir mis en place un tunnel privé ou un reverse proxy HTTPS correctement sécurisé. Ne commit jamais le jeton dans GitHub et ne le place jamais dans le frontend.

Le code actuel utilise les routes existantes du panel : `GET /` et `POST /api/command`. Il ne peut pas encore afficher les joueurs connectés ni confirmer l'exécution effective d'une commande : l'API du plugin devra être enrichie.

## Test local

```powershell
npm install
$env:SESSION_SECRET = "une-cle-aleatoire-de-32-caracteres-minimum"
$env:ADMIN_PASSWORD = "un-mot-de-passe-long-et-unique"
npm start
```

Ouvre ensuite http://localhost:10000.
