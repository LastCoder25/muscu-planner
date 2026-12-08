// 🎙️ COMPTER SES RÉPÉTITIONS À VOIX HAUTE (demandé : « si je compte mes répétitions, ça les mettra
// à jour automatiquement, et je validerai à la fin »). Pur, testé.
//
// ⚠️ Un compte AVANCE, il ne saute pas : un nombre n'est retenu que s'il suit le compte courant de
// près (au plus `MAX_JUMP` de plus). C'est ce qui écarte un « 20 kilos » entendu à côté, et ce
// qui répare le travers des reconnaissances vocales qui COLLENT les chiffres (« un, deux, trois »
// rendu « 123 »).

const MAX_JUMP = 5;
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

/** Les nombres d'une transcription, dans l'ordre : chiffres tels quels, mots traduits. */
function numbersIn(text: string): string[] {
  const tokens = text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (/^\d+$/.test(tokens[i]!)) {
      out.push(tokens[i]!);
      continue;
    }
    for (let len = Math.min(LONGEST, tokens.length - i); len >= 1; len--) {
      const n = SPOKEN.get(tokens.slice(i, i + len).join(' '));
      if (n === undefined) continue;
      out.push(String(n));
      i += len - 1;
      break;
    }
  }
  return out;
}

/** Le compte après avoir entendu `text`. Il ne recule jamais ; entendre deux fois la même phrase
 *  ne change rien. */
export function advanceCount(count: number, text: string): number {
  let c = count;
  for (const token of numbersIn(text)) {
    const n = Number(token);
    if (n > c && n <= c + MAX_JUMP && n <= MAX_REPS) {
      c = n;
      continue;
    }
    // Chiffres collés (« 456 ») : on les relit un par un tant qu'ils se suivent.
    let rest = token;
    while (c < MAX_REPS && rest.startsWith(String(c + 1))) {
      rest = rest.slice(String(c + 1).length);
      c += 1;
    }
  }
  return c;
}
