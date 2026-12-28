# Sécurité

Référence : [OWASP Top 10:2025](https://owasp.org/Top10/). Les contrôles automatiques sont dans
`tests/securite.test.js` et `tests/server.test.js` (`npm test`) ; GitHub lance aussi `npm audit`.
S'ils échouent sur `main`, la version n'est ni publiée ni installée sur le VPS.

| Risque | Protection en place |
|---|---|
| A01 Contrôle d’accès | Tout exige une connexion ; seul un administrateur écrit ; jeton anti-CSRF. |
| A02 Configuration | En-têtes de sécurité, HTTPS (Caddy), conteneur en lecture seule et sans privilège. |
| A03 Chaîne d’approvisionnement | Versions figées : `package-lock.json`, actions GitHub et images Docker par empreinte ; mises à jour proposées chaque mois par Dependabot ; `npm audit`, aucun export dans git. |
| A04 Cryptographie | Mots de passe hachés (scrypt), cookie `Secure`, `HttpOnly`, `SameSite=Strict`. |
| A05 Injection | Saisies échappées à l’affichage, politique CSP sans script en ligne. |
| A06 Conception | Dix essais de mot de passe, puis cinq minutes d’attente, par adresse (par réseau /64 en IPv6). Deux vérifications à la fois, pour ne pas bloquer l’application. |
| A07 Authentification | 12 caractères minimum, session de 12 h au plus, fermée après 15 minutes d’inactivité ou si le compte change. |
| A08 Intégrité | Sauvegardes et envois vérifiés champ par champ ; le VPS n’installe que `valide`. |
| A09 Journalisation | Connexions et changements de comptes, journaux de taille limitée : `docker compose logs app \| grep securite`. |
| A10 Erreurs | Une erreur ne renvoie aucun détail ; un fichier abîmé n’est jamais écrasé par du vide. |

## Ce qui dépend de vous

- Relire et fusionner les demandes de Dependabot : sans cela, Node, Caddy et les outils ne reçoivent plus de correctifs.
- Activer la double authentification sur GitHub : qui peut écrire dans le dépôt peut modifier le VPS.
- Sur le VPS : mises à jour automatiques du système, connexion SSH par clé seulement, pare-feu
  limité aux ports 22, 80 et 443.
- Sauvegarder le dossier `data/` ailleurs que sur le VPS. Il n’est pas chiffré.

## Limites connues

- Les sessions et les compteurs d’essais sont en mémoire : un redémarrage les remet à zéro.
- La limite d’essais est par adresse ou réseau : une attaque depuis de nombreux réseaux la contourne.
- Personne n’est alerté automatiquement ; le journal doit être consulté.

Page « Activités » (administrateur) : les 1 000 derniers événements sont conservés dans `data/journal.json` et, à part, les 500 derniers essais refusés ou bloqués dans `data/essais.json`, avec les adresses IP. Des essais en masse ne peuvent donc pas effacer le reste ; jamais de mot de passe ni d’identifiant inconnu.
