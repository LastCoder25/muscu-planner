// 🎙️ DIRE SON NOMBRE DE RÉPÉTITIONS (demandé : « il faudrait juste pouvoir donner le nombre à la
// fin de la série ; si je lui dis 14, qu'il me mette 14 »). Pur, testé.
//
// Le DERNIER nombre dit l'emporte, qu'il soit plus grand ou plus petit : on peut annoncer son total
// d'un mot, se reprendre, ou compter (le dernier du compte est le total). La première version
// n'acceptait qu'un nombre suivant le précédent : téléphone loin, seul « 1 » passait, et « 14 »
// était ensuite refusé.

const MAX_REPS = 200;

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

/** Le nombre de répétitions annoncé par `text` — le dernier dit — ou `null` si la phrase n'en
 *  donne aucun. Un nombre suivi de « kilos » est une charge, pas un compte ; « un » au milieu
 *  d'une phrase (« encore un effort ») n'est qu'un article. */
export function spokenReps(text: string): number | null {
  const tokens = text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  let found: number | null = null;
  let article: number | null = null;
  let chatter = false;
  for (let i = 0; i < tokens.length; i++) {
    let value: number | null = null;
    let used = 1;
    if (/^\d+$/.test(tokens[i]!)) {
      value = lastOfRun(tokens[i]!) ?? Number(tokens[i]);
    } else {
      for (let len = Math.min(LONGEST, tokens.length - i); len >= 1; len--) {
        const n = SPOKEN.get(tokens.slice(i, i + len).join(' '));
        if (n === undefined) continue;
        value = n;
        used = len;
        break;
      }
    }
    if (value === null) {
      chatter = true;
      continue;
    }
    const isArticle = used === 1 && (tokens[i] === 'un' || tokens[i] === 'une');
    i += used - 1;
    if (/^(kg|kilos?)$/.test(tokens[i + 1] ?? '')) continue;
    if (value < 1 || value > MAX_REPS) continue;
    if (isArticle) article = value;
    else found = value;
  }
  return found ?? (chatter ? null : article);
}
