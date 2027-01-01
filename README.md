# Hermes Tabs (unofficial)

Each [Hermes Agent](https://github.com/NousResearch/hermes-agent) session in its own VS Code editor tab, as a chat. Independent project, not affiliated with Nous Research, provided without warranty (MIT). Interface in English or French. [Version française](#version-française)

**Before installing**: this extension runs the `hermes` command on your machine, with your rights. Hermes can read, edit and run things in the open folder, and sends your messages to the model provider you configured. The extension itself sends nothing anywhere else and collects nothing.

**Requirements**: Linux (also through Remote-SSH), with Hermes Agent installed and configured. Tested with Hermes 1.0.7. macOS is untested; Windows is not supported except through Remote-SSH or WSL.

## Usage

- Golden H in the tab bar, or `Shift+Alt+H`: new session. `Alt`+click: resume one.
- Top bar: session name (pencil to rename), bookmark, history, new session.
- `Ctrl+V`, `+` or drag and drop (holding `Shift`): attach an image.
- `Enter` sends, `Shift+Enter` adds a line, `Esc` stops Hermes. Messages sent while it works wait their turn.
- Below the message box: model, effort, speed and file-edit mode; `/` opens the commands.
- Badge on the tab icon: empty circle, working; blue, waiting for you; gold, finished and not seen yet.
- Command palette, "Hermes: new session in terminal mode": the original terminal interface.
- Settings: `hermesOnglets.commande` (path to `hermes`), `hermesOnglets.langue` (`auto`, `fr`, `en`).

## Version française

Projet indépendant, sans lien avec Nous Research, fourni sans garantie (licence MIT).

**À savoir avant d'installer** : l'extension lance la commande `hermes` de ta machine, avec tes droits. Hermes peut lire, modifier et exécuter dans le dossier ouvert, et envoie tes messages au fournisseur de modèle que tu as configuré. L'extension elle-même n'envoie rien ailleurs et ne collecte rien.

### Utilisation

- H doré dans la barre d'onglets, ou `Maj+Alt+H` : nouvelle session.
- Barre sous les onglets : titre de la discussion, crayon (ou double-clic sur le titre) pour le changer, signet, historique, nouvelle session.
- Le signet épingle la session (`hermes sessions pin`) : elle remonte en tête de l'historique.
- Discussion : bulles, texte mis en forme, outils repliés, autorisations à cliquer. `Échap` arrête Hermes ; un message envoyé pendant qu'il travaille attend son tour.
- `Ctrl+V`, `+` ou glisser-déposer (en tenant `Maj`) : joindre une image.
- Sous la zone de saisie : modèle, effort, vitesse, mode de modification des fichiers ; `/` ouvre les commandes.
- Palette « Hermes : nouvelle session en mode terminal » : l'interface d'origine, avec toutes ses commandes `/`.
- Titre d'onglet : le sujet choisi par Hermes, ou ton nom. Pastille sur le logo : cercle vide, il travaille ; bleue, il attend une réponse ; dorée, il a fini et tu n'as pas encore regardé.

### Fonctionnement

- `extension.js` : commandes et historique ; `onglet.js`, `media/entete.js` : barre commune (nom, signet).
- `conversation.js`, `media/conversation.*` : la discussion ; `acp.js` : un seul `hermes acp` partagé par les onglets.
- `terminal.js`, `media/terminal.*`, `relais.py` : le mode terminal, `hermes --tui` dans xterm.js.
- `images.js` : contrôle des images ; en mode terminal, elles sont copiées dans `~/captures`, sans nettoyage.
- Copiés de npm, licence MIT : `@xterm/*`, `markdown-it`.
- Après un rechargement de VS Code, chaque onglet reprend sa session.

### Après une modification

Augmenter `version` dans `package.json`, puis :

    node test.js
    npx --yes @vscode/vsce package --skip-license --allow-missing-repository -o hermes-onglets.vsix
    code --install-extension hermes-onglets.vsix --force
