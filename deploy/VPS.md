# Installation sur le VPS

Pré-requis : Docker et Docker Compose, ports 80 et 443 libres, un nom de domaine (ou sous-domaine)
dont l'enregistrement DNS `A` pointe vers l'adresse IP du VPS.

```bash
git clone https://github.com/Calimentien/Application_Test.git placements
cd placements
cp .env.example .env
nano .env                       # mettre votre domaine
mkdir -p data && sudo chown 1000:1000 data && chmod 700 data
docker compose build
docker compose run --rm app node server/set-password.js
docker compose up -d
```

Ouvrez ensuite `https://votre-domaine`. Caddy obtient le certificat HTTPS tout seul.

## Vos données

    data/acces.json                     identifiant et empreinte du mot de passe
    data/organismes/<organisme>/donnees.json
    data/organismes/<organisme>/fichiers/   les exports que vous avez envoyés

- **Sauvegarde** : `sudo tar czf sauvegarde-placements.tar.gz data`, à copier ailleurs que sur le VPS.
- **Reprendre les données de la version GitHub Pages** : menu « Données » : sauvegarder là-bas, puis
  « Restaurer une sauvegarde » sur le VPS.
- « Tout effacer » et « Supprimer » ne suppriment pas les fichiers archivés.
- Les données ne sont pas chiffrées sur le disque : protégez l'accès SSH au VPS.

## Mise à jour et mot de passe

```bash
git pull && docker compose up -d --build
```

### Mise à jour automatique

À installer une fois, depuis le dossier de l'application, avec l'utilisateur qui gère Docker :

```bash
git pull && ./deploy/installer-maj-auto.sh
```

Toutes les 5 minutes, le VPS vérifie la branche `valide` et, si elle a changé, reconstruit et redémarre
l'application (les utilisateurs connectés doivent se reconnecter). Le journal est dans `maj.log`.

GitHub n'avance `valide` que si les tests et l'audit passent sur `main` (voir [QUALITE.md](../QUALITE.md)).
Ce qui y arrive est installé sans autre validation : protégez votre compte GitHub (double
authentification). Un `git pull` lancé à la main sur le VPS contourne ce contrôle.

Pour désactiver : `crontab -e`, puis supprimez la ligne contenant `maj.sh`.

## Utilisateurs

La page **Gestion utilisateurs** (menu Administration) du site permet d'ajouter, modifier et supprimer des comptes :

- **Lecture seule** : voit tous les placements, sans pouvoir les modifier.
- **Administrateur** : modifie les données et gère les comptes.

Chacun change son mot de passe avec « Mon mot de passe ». Mot de passe administrateur oublié :
relancez la commande `set-password.js` avec le même identifiant.
