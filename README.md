# Bot Discord - Effectif NOtSoBad

Bot Discord pour la gestion des effectifs et des pseudos de NOtSoBad.

## ✨ Fonctionnalités

### Commande `/effectif`
Système de gestion des effectifs :
- `setup roles:@role1,@role2,...` : Configurer les rôles à afficher ⚙️
- `show` : Afficher les effectifs des rôles configurés 📊 (mise à jour en direct)

### Commande `/pseudo`
Système de gestion des pseudos pour les membres :
- `set` : Définir son pseudo (une seule fois) ✅
- `annonce` : Annoncer les membres sans pseudo avec mentions @ 📢
- `list_all` : Lister tous les membres avec leurs pseudos 📋
- `list_by_role` : Lister les membres d'un rôle avec leurs pseudos 🎭
- `list_by_user` : Vérifier le pseudo d'un utilisateur spécifique 👤

## 📋 Prérequis

- Node.js (version 16 ou supérieure)
- Un bot Discord (créé via le Discord Developer Portal)
- Le token de votre bot Discord
- Les IDs des serveurs (guildes) où le bot doit enregistrer ses commandes slash

## 🚀 Installation

1. Clonez ce repository ou téléchargez les fichiers

2. Installez les dépendances :
```bash
npm install
```

3. Configurez votre fichier `.env` :
   - Copiez le fichier `env.example` en `.env`
   - Remplissez votre token Discord et la liste des guildes cibles :
```env
DISCORD_TOKEN=votre_token_ici
GUILD_IDS=123456789012345678,987654321098765432
```

## 🔧 Configuration

1. **Créer un bot Discord** :
   - Allez sur https://discord.com/developers/applications
   - Créez une nouvelle application
   - Allez dans l'onglet "Bot"
   - Créez un bot et copiez le token

2. **Configurer les Privileged Gateway Intents** :
   - Dans l'onglet "Bot", descendez jusqu'à "Privileged Gateway Intents"
   - Activez **"Server Members Intent"** (obligatoire pour afficher les effectifs)
   - Enregistrez les modifications

3. **Inviter le bot sur votre serveur** :
   - Dans l'onglet "OAuth2" > "URL Generator"
   - Sélectionnez les scopes : `bot` et `applications.commands`
   - Sélectionnez les permissions : `Read Messages/View Channels`, `Send Messages`, `Mention Everyone`, `Manage Nicknames`
   - Copiez l'URL générée et ouvrez-la dans votre navigateur pour inviter le bot

## ▶️ Utilisation

1. Créez votre fichier `.env` à partir du template :
```bash
copy env.example .env
```

2. Éditez le fichier `.env`, ajoutez votre token Discord et vos IDs de guildes

3. Installez les dépendances :
```bash
npm install
```

4. Lancez le bot :
```bash
npm start
```

5. Les commandes slash sont enregistrées automatiquement pour les guildes définies dans `GUILD_IDS`

**⚠️ Note importante** : Pour que le bot fonctionne correctement, vous devez absolument activer **"Server Members Intent"** dans le Developer Portal, sans cela le bot ne pourra pas voir les membres !

## 📚 Guide d'utilisation des commandes

### `/effectif setup roles:@role1,@role2,...`
Configure les rôles à afficher dans l'embed des effectifs. Vous pouvez mentionner plusieurs rôles séparés par des virgules. ⚙️ Message privé

### `/effectif show`
Affiche les effectifs avec tous les membres des rôles configurés. Les rôles sont affichés en mentions @role. 📊 Message public

### `/pseudo set nom:VotrePseudo`
Permet à un membre de définir son pseudo **une seule fois**. Une fois défini, il ne peut plus être modifié. ✅ Message privé

### `/pseudo annonce`
Annonce dans le salon tous les membres qui n'ont pas encore défini leur pseudo, avec des mentions @ pour les prévenir. Contient aussi les instructions. 📢 Message public

### `/pseudo list_all`
Affiche la liste complète de tous les membres qui ont défini leur pseudo. 📋 Message public

### `/pseudo list_by_role rôle:@Role`
Affiche tous les membres d'un rôle spécifique avec leur pseudo (ou ❌ si pas encore défini). 🎭 Message public

### `/pseudo list_by_user utilisateur:@User`
Vérifie l'état du pseudo d'un utilisateur spécifique (défini ou non, avec date si défini). 👤 Message privé

## 🗂️ Structure du projet

```
effectif/
├── commands/              # Dossier des commandes
│   ├── effectif.js       # Commande /effectif (setup + show)
│   └── pseudo.js         # Commande /pseudo avec toutes les sous-commandes
├── utils/                 # Utilitaires
│   └── dataManager.js    # Gestion du fichier data.json
├── index.js              # Point d'entrée du bot
├── package.json          # Dépendances
├── env.example           # Template de configuration .env
├── data.json.example     # Exemple de structure data.json
├── data.json             # Base de données JSON (créé automatiquement, ignoré par git)
└── README.md            # Documentation
```

## ⚙️ Permissions requises

Le bot nécessite les permissions suivantes :
- Lire les messages
- Voir les canaux
- Lire l'historique des messages
- Afficher les membres
- Envoyer des messages
- Utiliser les commandes slash
- Mentionner @everyone / @here (pour notifier correctement)
- Gérer les surnoms (pour s'aligner avec le pseudo défini)

## 🛠️ Technologies utilisées

- **discord.js** v14 : Bibliothèque pour Discord.js
- **dotenv** : Gestion des variables d'environnement
- **Node.js** : Runtime JavaScript
- **JSON** : Base de données simple pour stocker les pseudos par serveur

## 📊 Stockage des données

Le bot utilise un fichier `data.json` pour stocker les pseudos définis par les membres. Les données sont organisées par guilde :

```json
{
  "GUILD_ID_1": {
    "members": {
      "USER_ID_1": {
        "pseudo": "MonPseudo",
        "setAt": "2025-01-21T18:00:00.000Z",
        "username": "nom_utilisateur",
        "displayName": "Nom d'affichage"
      }
    },
    "configuredRoles": ["ROLE_ID_1", "ROLE_ID_2", "ROLE_ID_3"]
  }
}
```

**Important** : 
- Les données sont automatiquement supprimées lorsque le bot quitte un serveur
- `configuredRoles` : Liste des IDs des rôles configurés pour `/effectif show`

## 📄 License

ISC

