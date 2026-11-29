// Source unique des dates des deux tours de l'élection présidentielle, lue par le pied de page, l'accueil et l'image de
// partage. Ce fichier n'a aucun import : la chaîne de déploiement local le suit (tests/repo/deploiement-local.test.ts).
export const TOURS = [
  { numero: 1, date: '2027-04-18' },
  { numero: 2, date: '2027-05-02' },
] as const;

// Source officielle des dates (service-public.fr, site de l'administration), relevée à la date indiquée.
export const SOURCE_DATES: { titre: string; url: string; consulte_le: string } | null = {
  titre: 'Service-Public.fr : Quelles sont les dates des prochaines élections ?',
  url: 'https://www.service-public.fr/particuliers/vosdroits/F1939',
  consulte_le: '2026-11-03',
};

// Même règle que formatDate de src/lib/corpus/vue.ts (non importé : ce fichier reste sans import), sans l'année.
const JOUR_MOIS = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long' });

/** « 2027-05-01 » donne « 1er mai », « 2027-04-18 » donne « 18 avril ». */
export function formatJourMois(d: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (m === null) throw new Error(`date de tour invalide : ${JSON.stringify(d)}`);
  return JOUR_MOIS.format(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))).replace(/^1 /, '1er ');
}

/** Textes affichables des tours, calculés depuis les dates : l'ordinal vient du numéro, jamais de la position. */
export function libellesTours(tours: readonly { numero: number; date: string }[] = TOURS): {
  annee: string;
  surtitre: string;
  bloc: string;
  repere: string;
} {
  const t1 = tours.find((t) => t.numero === 1);
  const t2 = tours.find((t) => t.numero === 2);
  if (t1 === undefined || t2 === undefined || tours.length !== 2) {
    throw new Error('les tours doivent être exactement le numéro 1 et le numéro 2');
  }
  const annee = t1.date.slice(0, 4);
  if (t2.date.slice(0, 4) !== annee) throw new Error('les deux tours doivent tomber la même année');
  const j1 = formatJourMois(t1.date);
  const j2 = formatJourMois(t2.date);
  return {
    annee,
    surtitre: `Élection présidentielle des ${j1} et ${j2} ${annee}`,
    bloc: `1er tour le ${j1}, 2d tour le ${j2}`,
    repere: `Élection présidentielle, ${j1} et ${j2} ${annee}`,
  };
}

// Année de l'élection, tirée des dates des tours : seule source de l'année dans les textes du site (sous-titre, phrase de
// partage, titre, h1 et présentation de l'accueil), jamais écrite à la main.
export const ANNEE_ELECTION = libellesTours().annee;

// ---------------------------------------------------------------------------------------------------------------------
// Fenêtres de blocage légal des sondages (loi 77-808, art. 11) : de la veille du scrutin à 00h00 au jour du scrutin à
// 20h00, heure de Paris, début inclus, fin exclue. Calculées depuis les dates des tours : changer la date d'un tour
// déplace sa fenêtre. Instants UTC indépendants du fuseau du processus (décalage de Paris lu par Intl).
// ---------------------------------------------------------------------------------------------------------------------

const PARIS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const JOUR_SEMAINE = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'long' });

function lireDate(d: string): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (m === null) throw new Error(`date de tour invalide : ${JSON.stringify(d)}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** « 2027-04-18 » décalé de -1 jour donne « 2027-04-17 » (calendrier civil, sans fuseau). */
function decalerJour(d: string, jours: number): string {
  const [a, m, j] = lireDate(d);
  return new Date(Date.UTC(a, m - 1, j + jours)).toISOString().slice(0, 10);
}

/** Décalage de Paris sur UTC, en millisecondes, à l'instant donné. */
function decalageParis(instant: number): number {
  const p = Object.fromEntries(PARIS.formatToParts(new Date(instant)).map((x) => [x.type, x.value]));
  return Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute)) - instant;
}

/** Instant UTC (ms) de l'heure civile de Paris donnée, le jour donné. */
function instantParis(d: string, heure: number, minute: number): number {
  const [a, m, j] = lireDate(d);
  const mur = Date.UTC(a, m - 1, j, heure, minute);
  let t = mur - decalageParis(mur);
  t = mur - decalageParis(t);
  return t;
}

/** « 2027-04-17 » donne « samedi ». */
function jourSemaine(d: string): string {
  const [a, m, j] = lireDate(d);
  return JOUR_SEMAINE.format(new Date(Date.UTC(a, m - 1, j)));
}

/** Une fenêtre par tour, dans l'ordre des numéros. */
export function fenetresBlocage(
  tours: readonly { numero: number; date: string }[] = TOURS,
): { debut: number; fin: number; libelle: string }[] {
  return [...tours]
    .sort((x, y) => x.numero - y.numero)
    .map((t) => {
      const veille = decalerJour(t.date, -1);
      return {
        debut: instantParis(veille, 0, 0),
        fin: instantParis(t.date, 20, 0),
        libelle: `du ${jourSemaine(veille)} ${formatJourMois(veille)} ${veille.slice(0, 4)} 00h00 au ${jourSemaine(t.date)} ${formatJourMois(t.date)} 20h00 (heure de Paris)`,
      };
    });
}
