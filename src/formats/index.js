// Registre des formats reconnus sans question. Ajouter un organisme : un moteur dans ce dossier, puis une ligne ici.
import { isBienPreter, readBienPreter } from './bienpreter.js';
import { isLivret, livretName, readLivret } from './livret.js';
import { isPremiereBrique, readPremiereBrique } from './premierebrique.js';
import { isHive5, isPeerBerry, isSwaper, isSwaperLoanList, readHive5, readPeerBerry, readSwaper } from './releve.js';

/**
 * taxes : « net » si les impôts sont déjà déduits dans le fichier, « brut » sinon.
 * taxes peut dépendre du nom du compte : « » laisse l’utilisateur le préciser.
 * name : nom du compte quand un organisme peut en avoir plusieurs.
 * workbook : le format se lit sur tout le classeur et non sur une seule feuille.
 */
export const FORMATS = [
  { organisme: 'Bienprêter', category: 'Crowdlending', taxes: 'net', matches: isBienPreter, read: readBienPreter },
  { organisme: 'Swaper', category: 'Crowdlending', taxes: 'brut', matches: isSwaper, read: readSwaper },
  { organisme: 'PeerBerry', category: 'Crowdlending', taxes: 'brut', matches: isPeerBerry, read: readPeerBerry },
  { organisme: 'Hive5', category: 'Crowdlending', taxes: 'brut', matches: isHive5, read: readHive5 },
  { organisme: 'La Première Brique', category: 'Crowdfunding', taxes: 'brut', workbook: true, matches: isPremiereBrique, read: readPremiereBrique },
  // Les livrets réglementés sont exonérés d’impôt ; pour les autres, on ne présume rien.
  { organisme: 'BoursoBank', category: 'Livrets', taxes: (name) => (/livret a\b|livret jeune|\bldds?\b|\blep\b/i.test(name) ? 'net' : ''),
    name: livretName, matches: isLivret, read: readLivret },
];

export const formatOf = (organisme) => FORMATS.find((f) => f.organisme === organisme);

/** Message pour un fichier d’un organisme connu qui n’est pas le bon export, sinon null. */
export const refusal = (rows) => (isSwaperLoanList(rows)
  ? 'liste des prêts en cours Swaper : importez plutôt le relevé de compte (« Account statement »).' : null);
