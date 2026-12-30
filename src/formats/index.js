// Registre des formats reconnus sans question. Ajouter un organisme : un fichier dans ce dossier, puis une ligne ici.
import { afranga } from './afranga.js';
import { bienPreter } from './bienpreter.js';
import { bondora } from './bondora.js';
import { debitum } from './debitum.js';
import { hive5 } from './hive5.js';
import { lendermarket } from './lendermarket.js';
import { livret } from './livret.js';
import { loanch } from './loanch.js';
import { maclear } from './maclear.js';
import { mintos } from './mintos.js';
import { modena } from './modena.js';
import { monefit } from './monefit.js';
import { nectaro } from './nectaro.js';
import { peerBerry } from './peerberry.js';
import { lifeOperations, lifePositions, perOperations, perPositions } from './per.js';
import { premiereBrique } from './premierebrique.js';
import { swaper } from './swaper.js';
import { tradeRepublic } from './traderepublic.js';
import { twino } from './twino.js';

/**
 * Un relevé d'une ligne par opération se décrit avec releve() (releve.js). Ce que lit le reste de l'application :
 * organisme, category, matches(lignes) et read(lignes, opérations déjà connues, nom du fichier) ;
 * taxes : « net » si les impôts sont déjà déduits dans le fichier, « brut » sinon ; ou une fonction du nom du compte,
 * qui renvoie « » pour laisser l'utilisateur le préciser ;
 * workbook : le format se lit sur tout le classeur et non sur une seule feuille ;
 * name : nom du compte quand un organisme peut en avoir plusieurs ;
 * pair : les formats d'un même « pair » s'importent ensemble ; part nomme le fichier attendu ;
 * excelOnly : un CSV de ce format est refusé ;
 * needsDate : vrai quand la date ne peut pas être lue ; elle est alors demandée et passée à read ;
 * refusal(lignes) : le message pour un autre export de cet organisme, qu'on ne peut pas utiliser, sinon null.
 */
export const FORMATS = [
  bienPreter, swaper, peerBerry, hive5, afranga, bondora, debitum, nectaro, lendermarket, loanch, maclear, mintos, modena,
  monefit, twino, tradeRepublic, premiereBrique, livret, perOperations, perPositions, lifeOperations, lifePositions,
];

export const formatOf = (organisme) => FORMATS.find((f) => f.organisme === organisme);

/** Message pour un fichier d'un organisme connu qui n'est pas le bon export, sinon null. */
export const refusal = (rows) => FORMATS.map((f) => f.refusal?.(rows)).find(Boolean) ?? null;
