// Registre des formats reconnus sans question. Ajouter un organisme : un moteur dans ce dossier, puis une ligne ici.
import { isAfranga, readAfranga } from './afranga.js';
import { isBienPreter, readBienPreter } from './bienpreter.js';
import { isBondora, readBondora } from './bondora.js';
import { isDebitum, readDebitum } from './debitum.js';
import { isLendermarket, readLendermarket } from './lendermarket.js';
import { isLivret, livretName, readLivret } from './livret.js';
import { isLoanch, readLoanch } from './loanch.js';
import { isMaclear, isMaclearSummary, readMaclear } from './maclear.js';
import { isMintos, readMintos } from './mintos.js';
import { isModena, readModena } from './modena.js';
import { isMonefit, readMonefit } from './monefit.js';
import { isNectaro, readNectaro } from './nectaro.js';
import { dateInName, isPerOperations, isPerPositions, readPerOperations, readPerPositions } from './per.js';
import { isPremiereBrique, readPremiereBrique } from './premierebrique.js';
import { isTradeRepublic, readTradeRepublic } from './traderepublic.js';
import { isTwino, readTwino } from './twino.js';
import { isHive5, isPeerBerry, isSwaper, isSwaperLoanList, readHive5, readPeerBerry, readSwaper } from './releve.js';

// Plusieurs exports du même organisme partagent cette règle : livrets réglementés exonérés, PER imposé à la
// sortie, et pour les autres comptes on ne présume rien.
const boursoTaxes = (name) => {
  if (name === 'PER') return 'brut';
  return /livret a\b|livret jeune|\bldds?\b|\blep\b/i.test(name) ? 'net' : '';
};
const PER = { organisme: 'BoursoBank', category: 'Assurance-vie / PER', taxes: boursoTaxes, pair: 'PER', excelOnly: true };

/**
 * taxes : « net » si les impôts sont déjà déduits dans le fichier, « brut » sinon.
 * taxes peut dépendre du nom du compte : « » laisse l’utilisateur le préciser.
 * pair : les formats d’un même « pair » s’importent ensemble ; part nomme le fichier attendu.
 * name : nom du compte quand un organisme peut en avoir plusieurs.
 * excelOnly : un CSV de ce format est refusé.
 * needsDate : vrai quand la date ne peut pas être lue ; elle est alors demandée et passée à read.
 * workbook : le format se lit sur tout le classeur et non sur une seule feuille.
 */
export const FORMATS = [
  { organisme: 'Bienprêter', category: 'Crowdlending', taxes: 'net', matches: isBienPreter, read: readBienPreter },
  { organisme: 'Swaper', category: 'Crowdlending', taxes: 'brut', matches: isSwaper, read: readSwaper },
  { organisme: 'PeerBerry', category: 'Crowdlending', taxes: 'brut', matches: isPeerBerry, read: readPeerBerry },
  { organisme: 'Hive5', category: 'Crowdlending', taxes: 'brut', matches: isHive5, read: readHive5 },
  { organisme: 'Afranga', category: 'Crowdlending', taxes: 'net', matches: isAfranga, read: readAfranga },
  { organisme: 'Bondora', category: 'Crowdlending', taxes: 'brut', workbook: true, matches: isBondora, read: readBondora },
  { organisme: 'Debitum', category: 'Crowdlending', taxes: 'net', workbook: true, matches: isDebitum, read: readDebitum },
  { organisme: 'Nectaro', category: 'Crowdlending', taxes: 'net', workbook: true, matches: isNectaro, read: readNectaro },
  { organisme: 'Lendermarket', category: 'Crowdlending', taxes: 'brut', matches: isLendermarket, read: readLendermarket },
  { organisme: 'Loanch', category: 'Crowdlending', taxes: 'brut', matches: isLoanch, read: readLoanch },
  { organisme: 'Maclear', category: 'Crowdlending', taxes: 'brut', matches: isMaclear, read: readMaclear },
  { organisme: 'Mintos', category: 'Crowdlending', taxes: 'net', matches: isMintos, read: readMintos },
  { organisme: 'Modena', category: 'Crowdlending', taxes: 'brut', matches: isModena, read: readModena },
  { organisme: 'Monefit', category: 'Crowdlending', taxes: 'brut', matches: isMonefit, read: readMonefit },
  { organisme: 'Twino', category: 'Crowdlending', taxes: 'net', workbook: true, matches: isTwino, read: readTwino },
  { organisme: 'Trade Republic', category: 'Livrets', taxes: 'net', matches: isTradeRepublic, read: readTradeRepublic },
  { organisme: 'La Première Brique', category: 'Crowdfunding', taxes: 'brut', workbook: true, matches: isPremiereBrique, read: readPremiereBrique },
  { organisme: 'BoursoBank', category: 'Livrets', taxes: boursoTaxes, name: livretName, matches: isLivret, read: readLivret },
  { ...PER, part: 'le fichier des opérations (Excel)', matches: isPerOperations, read: readPerOperations },
  { ...PER, part: 'l’export des positions (Excel)', matches: isPerPositions, read: readPerPositions, needsDate: (file) => !dateInName(file) },
];

export const formatOf = (organisme) => FORMATS.find((f) => f.organisme === organisme);

/** Message pour un fichier d’un organisme connu qui n’est pas le bon export, sinon null. */
export const refusal = (rows) => {
  if (isSwaperLoanList(rows)) return 'liste des prêts en cours Swaper : importez plutôt le relevé de compte (« Account statement »).';
  return isMaclearSummary(rows) ? 'résumé Maclear : ses totaux ne sont pas datés, exportez plutôt la liste des transactions.' : null;
};
