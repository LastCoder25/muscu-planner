// 🎙️ DIRE SON NOMBRE DE RÉPÉTITIONS (demandé : « il faudrait juste pouvoir donner le nombre à la
// fin de la série ; si je lui dis 14, qu'il me mette 14 »). Pur, testé.
//
// Le DERNIER nombre dit l'emporte, qu'il soit plus grand ou plus petit : on peut annoncer son total
// d'un mot, se reprendre, ou compter (le dernier du compte est le total). La première version
// n'acceptait qu'un nombre suivant le précédent : téléphone loin, seul « 1 » passait, et « 14 »
// était ensuite refusé.

//
// 🏋️ LE POIDS (choix de l'utilisateur : « avec le mot kilos ») : un nombre n'est une charge que s'il
// est désigné — « 20 kilos », « poids 20 », « lest 10 » — jamais deviné par son rang dans la phrase.
// Sinon un nombre mal entendu ferait passer le poids dans les répétitions.

const MAX_REPS = 200;
const MAX_KG = 500;

const UNITS = [
  '',
  'un',
  'deux',
  'trois',
  'quatre',
  'cinq',
  'six',
  'sept',
  'huit',
  'neuf',
  'dix',
  'onze',
  'douze',
  'treize',
  'quatorze',
  'quinze',
  'seize',
  'dix sept',
  'dix huit',
  'dix neuf',
];
const TENS: Record<number, string> = {
  2: 'vingt',
  3: 'trente',
  4: 'quarante',
  5: 'cinquante',
  6: 'soixante',
};

/** L'écriture en mots (sans traits d'union) de 1 à 100. */
function words(n: number): string[] {
  if (n === 100) return ['cent'];
  if (n < 20) return n === 1 ? ['un', 'une'] : [UNITS[n]!];
  const t = Math.floor(n / 10);
  const u = n % 10;
  if (t <= 6) {
    const head = TENS[t]!;
    if (!u) return [head];
    return u === 1 ? [`${head} et un`, `${head} un`] : [`${head} ${UNITS[u]}`];
  }
  if (t === 7)
    return n === 71 ? ['soixante et onze', 'soixante onze'] : [`soixante ${UNITS[n - 60]}`];
  const rest = n - 80;
  if (!rest) return ['quatre vingt', 'quatre vingts'];
  return [`quatre vingt ${UNITS[rest]}`];
}

const SPOKEN = new Map<string, number>();
for (let n = 1; n <= 100; n++) for (const w of words(n)) SPOKEN.set(w, n);
// Ce que la reconnaissance écrit souvent à la place d'un chiffre dit seul.
SPOKEN.set('cette', 7);
SPOKEN.set('sis', 6);
const LONGEST = Math.max(...[...SPOKEN.keys()].map((k) => k.split(' ').length));

/** « 123 », « 1213 » : la reconnaissance COLLE parfois les chiffres d'un compte. On rend alors le
 *  dernier de la suite ; `null` si ce n'en est pas une. */
function lastOfRun(token: string): number | null {
  if (token.length < 3) return null; // « 12 » est douze, pas « un, deux »
  for (let first = 1; first < 100; first++) {
    let rest = token;
    let n = first;
    while (rest.startsWith(String(n))) {
      rest = rest.slice(String(n).length);
      n++;
    }
    if (!rest && n - first > 1) return n - 1;
  }
  return null;
}

export interface SpokenSet {
  /** Répétitions annoncées (la dernière dite) ; `null` = la phrase n'en donne pas. */
  reps: number | null;
  /** Charge en kg ; `null` = « sans poids » ; absent = la phrase n'en parle pas. */
  weight?: number | null;
}

const KILO = /^(kg|kgs|kilos?|kilogrammes?)$/;

/** Ce que la phrase annonce d'une série. « un » au milieu d'une phrase (« encore un effort ») n'est
 *  qu'un article, pas une répétition. */
export function spokenSet(text: string): SpokenSet {
  const tokens = text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/(\d)([a-z])/g, '$1 $2') // « 20kg »
    .split(/[^a-z0-9.,]+/)
    .map((t) => t.replace(/^[.,]+|[.,]+$/g, ''))
    .filter(Boolean);

  /** Le nombre qui commence au mot `i` (chiffres, décimales ou lettres) et sa longueur en mots. */
  const numberAt = (i: number): { value: number; used: number } | null => {
    const t = tokens[i];
    if (!t) return null;
    if (/^\d+$/.test(t)) return { value: lastOfRun(t) ?? Number(t), used: 1 };
    if (/^\d+[.,]\d+$/.test(t)) return { value: Number(t.replace(',', '.')), used: 1 };
    for (let len = Math.min(LONGEST, tokens.length - i); len >= 1; len--) {
      const n = SPOKEN.get(tokens.slice(i, i + len).join(' '));
      if (n !== undefined) return { value: n, used: len };
    }
    return null;
  };
  const half = (i: number) => tokens[i] === 'et' && /^demie?$/.test(tokens[i + 1] ?? '');

  const out: SpokenSet = { reps: null };
  if (/\bsans (poids|lest|charge)\b|\bpoids du corps\b/.test(tokens.join(' '))) out.weight = null;

  let article: number | null = null;
  let chatter = false;
  for (let i = 0; i < tokens.length; i++) {
    const found = numberAt(i);
    if (!found) {
      chatter = true;
      continue;
    }
    let { value } = found;
    const isArticle = found.used === 1 && (tokens[i] === 'un' || tokens[i] === 'une');
    // « poids 20 », « lest de 10 »
    const before = tokens[i - 1] === 'de' || tokens[i - 1] === 'a' ? tokens[i - 2] : tokens[i - 1];
    let isWeight = before === 'poids' || before === 'lest' || before === 'charge';
    let end = i + found.used;
    // « 22 virgule 5 », « 22 et demi », « 22 kilos et demi »
    const dec = tokens[end] === 'virgule' ? numberAt(end + 1) : null;
    if (dec) {
      value += dec.value / 10 ** String(dec.value).length;
      end += 1 + dec.used;
    }
    if (half(end)) {
      value += 0.5;
      end += 2;
    }
    if (KILO.test(tokens[end] ?? '')) {
      isWeight = true;
      end += 1;
      if (half(end)) {
        value += 0.5;
        end += 2;
      }
    }
    i = end - 1;
    if (isWeight) {
      if (value >= 0 && value <= MAX_KG) out.weight = value > 0 ? value : null;
      continue;
    }
    if (!Number.isInteger(value) || value < 1 || value > MAX_REPS) continue;
    if (isArticle) article = value;
    else out.reps = value;
  }
  if (out.reps === null && !chatter && out.weight === undefined) out.reps = article;
  return out;
}
