// smoke-ui.mjs — la SEULE porte qui regarde l'écran.
//
// ⚠️ Pourquoi ce script existe : typecheck, lint, tests et build valident du CODE et sont
// AVEUGLES au rendu. Trois défauts déjà livrés le prouvent — un `fill: none` SVG non
// cliquable en son centre (impossible de bâtir une tourelle), des ornements du rempart
// décrochés parce qu'ils étaient en coordonnées dures, un panneau rendu deux fois. Aucun
// n'aurait pu être vu sans ouvrir un navigateur.
//
// Il sert le build de `dist/spa`, l'ouvre dans Chromium et vérifie : le boot, l'absence
// d'erreur, et le garde-fou mobile-first du projet (aucun débordement horizontal).
//
// ⚠️ ET IL PASSE LA CONNEXION, quand un compte de test est configuré (`SMOKE_EMAIL` /
// `SMOKE_PASSWORD` dans `.env`, qui est gitignoré — JAMAIS d'identifiants dans le dépôt).
// C'était le point aveugle documenté : sans compte, il s'arrêtait à l'écran de connexion
// et ne voyait donc AUCUN des écrans où les trois défauts ci-dessus sont nés. Sans ces
// variables il garde exactement son ancien comportement : aucune régression sur un poste
// ou une CI qui ne les a pas.
//
// ⚠️ IL NE VA JAMAIS SUR `/leaderboard` : cette page PUBLIE les niveaux du compte courant
// dans un classement que tous les joueurs voient. Un compte de test n'a rien à y faire.
//
// Pré-requis, UNE fois (npx est bloqué par AppLocker, on passe par node) :
//   node node_modules/playwright-core/cli.js install chromium
// Le compte de test se (re)pose avec `node scripts/seed-smoke-account.mjs`.
// Usage : npm run build && npm run smoke
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SPA = path.join(ROOT, 'dist', 'spa');
const OUT = path.join(ROOT, 'dist', 'smoke');
const PORT = Number(process.env.SMOKE_PORT) || 4599; // SMOKE_PORT : plusieurs instances en parallèle
// Le projet est mobile-first et documente ses seuils : Z Fold plié, téléphone, et le
// basculement « cockpit » à 600. On vérifie qu'aucun ne déborde horizontalement.
const WIDTHS = [344, 390, 600];
// Le parcours connecté ne tourne QUE sur les deux téléphones : c'est là que le débordement
// mord, et tripler la durée pour un cockpit qui a plus de place n'apprendrait rien.
const TOUR_WIDTHS = [344, 390];
const MIME = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

/** Les écrans parcourus une fois connecté. `onglets` = onglets internes à cliquer ensuite. */
const ECRANS = [
  { route: '/', nom: 'accueil' },
  // 🏋️ Démarrer une séance du programme jusqu'à la séance live (v1.211.2) : steppers de 44 px
  // et charge reprise du dernier bilan. Rien n'est enregistré : la séance ne vit que dans le
  // localStorage du navigateur de test.
  {
    route: '/program',
    nom: 'programme',
    gestes: [
      { nom: 'forme', clic: '[aria-label="Démarrer"]', attendu: '.ready-page' },
      { nom: 'live', clic: '.ready-page .skip', attendu: '.live-page' },
    ],
  },
  // 🏋️ Le sélecteur d'exercices de la séance libre (v1.212.4) : favoris et récents devant,
  // matériel en français. Rien n'est enregistré tant qu'on n'ajoute rien.
  {
    route: '/free',
    nom: 'libre',
    gestes: [{ nom: 'choix', clic: '.cta:has-text("Choisir un exercice")', attendu: '.sheet' }],
  },
  { route: '/history', nom: 'historique' },
  {
    route: '/stats',
    nom: 'stats',
    // 🏅 Niveau par muscle : une ligne de l'équilibre se déplie sur sa tuile de niveau.
    gestes: [{ nom: 'niveau-muscle', clic: '.bb-row', attendu: '.bb-lvl' }],
  },
  { route: '/trophies', nom: 'trophees' },
  { route: '/agenda', nom: 'agenda' },
  { route: '/season', nom: 'saison' },
  { route: '/settings', nom: 'parametres' },
  { route: '/privacy', nom: 'confidentialite' },
  {
    route: '/challenges',
    nom: 'defis',
    // ⚖️ L'équilibre du corps a son propre onglet (v1.128.0).
    gestes: [{ nom: 'equilibre', clic: '.seg2-b:has-text("Équilibre")', attendu: '.bb' }],
  },
  // ➕ Création d'un Défi 360 (v1.340.0) : « Choisir mes exercices » ouvre le choix, des tuiles
  // d'exos s'affichent et se touchent (aucun nombre d'exos à fixer). Rien n'est créé : le défi ne
  // part qu'au bouton final.
  {
    route: '/combo/new',
    nom: 'defi360-creation',
    gestes: [
      { nom: 'choisir-exos', clic: 'button:has-text("Choisir mes exercices")', attendu: '.dtile' },
      { nom: 'ajouter-exo', clic: '.dtile:not(.on) >> nth=0', attendu: '.dtile.on' },
      // 🍰 Jusqu'au récap (un « Suivant » par groupe) : la répartition entre exos s'affiche.
      { nom: 'suivant-1', clic: '.draft-foot .q-btn >> nth=0', attendu: '.draft-foot, .slot-card' },
      { nom: 'suivant-2', clic: '.draft-foot .q-btn >> nth=0', attendu: '.draft-foot, .slot-card' },
      { nom: 'suivant-3', clic: '.draft-foot .q-btn >> nth=0', attendu: '.draft-foot, .slot-card' },
      { nom: 'suivant-4', clic: '.draft-foot .q-btn >> nth=0', attendu: '.draft-foot, .slot-card' },
      { nom: 'suivant-5', clic: '.draft-foot .q-btn >> nth=0', attendu: '.draft-foot, .slot-card' },
      { nom: 'suivant-6', clic: '.draft-foot .q-btn >> nth=0', attendu: '.draft-foot, .slot-card' },
      { nom: 'suivant-7', clic: '.draft-foot .q-btn >> nth=0', attendu: '.draft-foot, .slot-card' },
      { nom: 'suivant-8', clic: '.draft-foot .q-btn >> nth=0', attendu: '.draft-foot, .slot-card' },
    ],
  },
  // 🧩 Création d'un Défi 360 « par groupe » (v1.358.0) : la tuile de mode se touche, les exos se
  // choisissent, le récap montre le volume du groupe (pas de répartition par exo). Rien n'est créé.
  {
    route: '/combo/new',
    nom: 'defi360-creation-groupe',
    gestes: [
      {
        nom: 'mode-groupe',
        clic: '[data-test="mode-group"]',
        attendu: '[data-test="mode-group"][aria-pressed="true"]',
      },
      { nom: 'choisir-exos', clic: 'button:has-text("Choisir mes exercices")', attendu: '.dtile' },
      { nom: 'suivant-1', clic: '.draft-foot .q-btn >> nth=0', attendu: '.draft-foot, .slot-card' },
      { nom: 'suivant-2', clic: '.draft-foot .q-btn >> nth=0', attendu: '.draft-foot, .slot-card' },
      { nom: 'suivant-3', clic: '.draft-foot .q-btn >> nth=0', attendu: '.draft-foot, .slot-card' },
      { nom: 'suivant-4', clic: '.draft-foot .q-btn >> nth=0', attendu: '.draft-foot, .slot-card' },
      { nom: 'suivant-5', clic: '.draft-foot .q-btn >> nth=0', attendu: '.draft-foot, .slot-card' },
      { nom: 'suivant-6', clic: '.draft-foot .q-btn >> nth=0', attendu: '.draft-foot, .slot-card' },
      { nom: 'suivant-7', clic: '.draft-foot .q-btn >> nth=0', attendu: '.draft-foot, .slot-card' },
      { nom: 'suivant-8', clic: '.draft-foot .q-btn >> nth=0', attendu: '.draft-foot, .slot-card' },
    ],
  },
  { route: '/muscu', nom: 'muscu' },
  { route: '/cardio', nom: 'cardio' },
  { route: '/tennis', nom: 'tennis' },
  { route: '/body', nom: 'corps' },
  { route: '/mobilite', nom: 'mobilite' },
  { route: '/friends', nom: 'amis' },
  { route: '/profile', nom: 'profil' },
  // ⚠️ L'Aventure est l'écran le plus dense du projet, et ses onglets rendent des choses
  // très différentes (fiche, grille d'équipement, carte des mondes, enceinte en SVG).
  // Les visiter séparément est tout l'intérêt d'un smoke connecté.
  {
    route: '/aventure',
    nom: 'aventure',
    onglets: ['Héros', 'Équipement', 'Explorer', 'Base'],
    // 📬 La boîte à messages et ses filtres (v1.57). ⚠️ Refermée après coup (`ferme`) : laissée
    // ouverte, sa modale recouvrirait l'écran suivant et bloquerait ses clics.
    gestes: [
      {
        nom: 'messages',
        clic: '.inbox-btn[aria-label="Messages"]',
        attendu: '.inbox-list',
        ferme: '.shop-x[aria-label="Fermer"]',
      },
      // ⚙️ Allumer la montée automatique des champions fait apparaître son sous-réglage
      // « Animation » (v1.326.0). ⚠️ Refermé aussitôt (`ferme` reclique la même pastille) :
      // laissée allumée, l'automatisation dépenserait l'or du compte de test aux écrans suivants.
      {
        nom: 'auto-animation',
        clic: '.push-chip:has-text("Ascension des champions")',
        attendu: '.auto-skip',
        ferme: '.push-chip:has-text("Ascension des champions")',
      },
      // 📖 Le guide (4 cartes) se rouvre par le ❔ du bandeau.
      {
        nom: 'guide',
        clic: '.inbox-btn[aria-label="Aide"]',
        attendu: '.gt-card',
        ferme: '.gt-x',
      },
    ],
  },
  // 🗺️ La carte d'expédition (v0.1202) : l'écran le plus lourd du projet, découpé en
  // composants — il n'était visité par aucune porte.
  // ⚠️ Le compte de test a un Avant-poste, deux champions et une expédition en cours
  // (seed v0.1213) : on OUVRE la fiche d'un lieu et l'équipe d'un voyage, les deux panneaux
  // que le découpage de la carte a sortis en composants et qu'aucune porte ne voyait.
  {
    route: '/expedition-map',
    nom: 'carte',
    gestes: [
      // 🧭 Rien sous la carte : voyages et places fortes s'ouvrent par-dessus (gestes plus bas).
      // 📍 Un lieu de la carte ouvre sa fiche.
      // 🎲 L'événement à choix du moment (avant tout autre panneau).
      { nom: 'evenement', clic: '[data-test="map-event"]', attendu: '.ev' },
      // 🕳️ La fiche du Gouffre : le compte de test a trois champions, il s'ouvre à la première
      // visite et dure dix jours. Facultatif : il est ensuite absent 3 à 5 jours (relancer le
      // seed). ⚠️ On n'y envoie personne.
      {
        nom: 'gouffre',
        facultatif: true,
        clic: '[data-test="gouffre-btn"]',
        attendu: '.gf .gf-lot',
        escape: true,
      },
      { nom: 'fiche', clic: '.poi:not(.dim)', attendu: '.poi-card', escape: true },
      // 🏠 La base, comme un lieu fixe : toucher la ville montre qui y est.
      { nom: 'base', clic: '.town', attendu: '.bgs', escape: true },
      // 🔙 De la base, rappeler ceux qui sont dehors (le voyage du compte de test).
      { nom: 'rappel', clic: '.bgs-recall', attendu: '.rh' },
      // 🏝️ L'île actuelle, en haut à droite : toucher la pastille déplie les cinq îles.
      { nom: 'archipel', clic: '.arch-cur', attendu: '.arch-pop', escape: true },
      // ⚒️ L'atelier de campagne, depuis le panneau de l'archipel.
      { nom: 'atelier', clic: '[data-test="open-workshop"]', attendu: '.ws' },
      // ⏱️ Les prochains à rentrer, en bas à gauche : le bloc ouvre les Voyages, et les referme
      // (pas de touche Échap sur la carte : sinon les gestes suivants trouveraient l'affichage
      // ouvert). Facultatif : il faut un voyage en cours.
      {
        nom: 'prochains',
        facultatif: true,
        escape: true,
        clic: '.map-eta',
        attendu: '.map-overlay',
      },
      {
        nom: 'prochains-ferme',
        facultatif: true,
        clic: 'body:has(.map-overlay) .map-eta',
        attendu: 'body:not(:has(.map-overlay))',
      },
      // 🗂️ (essai) Les tuiles par-dessus la carte, par les boutons à côté de ↕️ : toucher un
      // voyage ferme l'affichage et met son tracé en avant.
      {
        nom: 'tuiles-expe',
        clic: '.tile-fab[aria-label="Expéditions"]',
        // ⚡ Le compte de test a des boosts : chaque voyage les porte DANS sa tuile.
        attendu: '.map-overlay .trip .tr-boost',
      },
      // 🧭 …et toucher un voyage de la liste ouvre sa fiche, le tracé en avant sur la carte.
      {
        nom: 'tuile-trace',
        clic: '.map-overlay .trip .tr-who', // pas le centre : les boosts y sont (ligne 2)
        attendu: 'body:has(.trail-focus) .trip-bar',
      },
      {
        nom: 'tuiles-forts',
        clic: '.tile-fab[aria-label="Places fortes"]',
        attendu: '.map-overlay .cps-tile',
      },
      // 🪄 Le planificateur et 👥 la répartition de l'effectif : deux panneaux distincts.
      {
        nom: 'tuiles-plan',
        clic: '.tile-fab[aria-label="Planifier des expéditions"]',
        attendu: '.map-overlay .xp-plan .pl-modes',
      },
      {
        nom: 'tuiles-repart',
        // 👥 Seulement quand tout l'effectif est disponible : le compte de test a souvent un
        // voyage en cours, le rond est alors grisé (geste suivant).
        facultatif: true,
        clic: '.tile-fab[aria-label="Répartir l’effectif"]',
        attendu: '.map-overlay .xp-plan:not(:has(.pl-modes))',
      },
      {
        nom: 'tuiles-repart-grise',
        // 👥 Grisé quand quelqu'un n'est pas disponible : le toucher dit qui manque.
        facultatif: true,
        clic: '.tile-fab.off[aria-label^="Répartir"]',
        attendu: '.q-notification',
      },
      {
        nom: 'tuiles-plan-grise',
        // 🪄 Grisé quand personne n’est libre : le toucher dit pourquoi.
        facultatif: true,
        clic: '.tile-fab.off[aria-label^="Planifier"]',
        attendu: '.q-notification',
      },
      // 🔎 Une proposition du 🪄 s'ouvre comme un envoi manuel : la fiche du lieu, l'équipe
      // proposée déjà cochée (on y choisit ensuite les consommables). Facultatif : il faut que
      // le compte ait de quoi proposer une expédition.
      {
        nom: 'plan-rouvrir',
        facultatif: true,
        clic: '.tile-fab:not(.off)[aria-label="Planifier des expéditions"]',
        attendu: '.map-overlay .xp-plan .pl-modes',
      },
      {
        nom: 'plan-calcul',
        facultatif: true,
        clic: '.xp-plan .pl-go',
        attendu: '.xp-plan .pl-tile, .xp-plan .pl-empty',
      },
      {
        nom: 'plan-ouvrir',
        facultatif: true,
        clic: '.xp-plan .pt-open',
        attendu: '.poi-card ~ * .car-adv.on, body:has(.poi-card) .car-adv.on',
      },
      // 🏠 Le rond tout à gauche mène à la base de l'île 1 (l'onglet Base de l'Aventure).
      // ⚠️ En DERNIER : il quitte la carte.
      {
        nom: 'vers-base',
        clic: '.tile-fab[aria-label="Ma base (île 1)"]',
        attendu: '.base-page',
      },
    ],
  },
  // 🌀 L'accueil du Labyrinthe en tuiles (v0.1305). ⚠️ On ne LANCE pas de palier : ça
  // dépenserait les clés du compte de test à chaque passage, et la porte finirait par échouer.
  { route: '/expedition', nom: 'labyrinthe' },
];

function lireEnv() {
  const out = {};
  try {
    for (const l of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split('\n')) {
      const i = l.indexOf('=');
      if (i > 0 && !l.trim().startsWith('#')) out[l.slice(0, i).trim()] = l.slice(i + 1).trim();
    }
  } catch {
    /* pas de .env : on reste en mode déconnecté */
  }
  return out;
}

if (!fs.existsSync(path.join(SPA, 'index.html'))) {
  console.error('✗ dist/spa absent — lance `npm run build` d’abord.');
  process.exit(1);
}
fs.mkdirSync(OUT, { recursive: true });

const server = http.createServer((req, res) => {
  let p = path.join(SPA, decodeURIComponent(req.url.split('?')[0]));
  // Repli SPA : toute route inconnue rend index.html, comme Vercel en mode history.
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(SPA, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] ?? 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});

const env = lireEnv();
const EMAIL = process.env.SMOKE_EMAIL ?? env.SMOKE_EMAIL;
const PASS = process.env.SMOKE_PASSWORD ?? env.SMOKE_PASSWORD;

const fail = [];

/** Ouvre une page qui collecte ses erreurs. ⚠️ On IGNORE les erreurs RÉSEAU : un smoke ne
 *  doit pas rougir parce qu'une requête a mis trop de temps ou que Supabase a hoqueté — il
 *  regarde le RENDU. Tout le reste (exception JS, erreur Vue, ressource manquante) compte. */
async function ouvrir(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 844 } });
  const errors = [];
  const garder = (t) => !/net::ERR|Failed to fetch|ERR_INTERNET|Load failed/i.test(t);
  page.on('console', (m) => {
    const t = m.text().slice(0, 200);
    if (m.type() === 'error' && garder(t)) errors.push(t);
  });
  page.on('pageerror', (e) => {
    const t = String(e).slice(0, 200);
    if (garder(t)) errors.push(t);
  });
  return { page, errors };
}

/** Le garde-fou mobile-first, au même endroit pour tous les écrans. */
async function verifier(page, width, nom, errors, avant) {
  const scrollW = await page.evaluate(() => document.documentElement.scrollWidth);
  if (scrollW > width) fail.push(`${width}px ${nom} : débordement horizontal (${scrollW}px)`);
  const neuves = errors.slice(avant);
  if (neuves.length) fail.push(`${width}px ${nom} : ${neuves.length} erreur(s) — ${neuves[0]}`);
  return scrollW;
}

await new Promise((r) => server.listen(PORT, r));
// Le voyage du compte de test ne dure que quelques heures : passé ce délai la carte n'a plus
// rien à montrer et la porte rougissait sans défaut. On repose donc le compte à chaque passage.
if (EMAIL && PASS)
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'seed-smoke-account.mjs')], {
    stdio: 'inherit',
  });

const browser = await chromium.launch();
try {
  // ── 1. Le boot, sans compte : ce que ce script a toujours vérifié ──────────────────────
  for (const width of WIDTHS) {
    const { page, errors } = await ouvrir(browser, width);
    const resp = await page.goto(`http://localhost:${PORT}/`, {
      waitUntil: 'networkidle',
      timeout: 30000,
    });
    await page.waitForTimeout(1200);
    const text = (await page.textContent('body')) ?? '';
    await page.screenshot({ path: path.join(OUT, `boot-${width}.png`) });
    if (resp?.status() !== 200) fail.push(`${width}px : HTTP ${resp?.status()}`);
    if (text.trim().length < 20)
      fail.push(`${width}px : page quasi vide (${text.trim().length} car.)`);
    const w = await verifier(page, width, 'boot', errors, 0);
    await page.close();
    console.log(`  ✓ boot ${width}px — ${w}px de large, ${errors.length} erreur(s)`);
  }

  // ── 2. Le parcours connecté, si un compte de test est configuré ────────────────────────
  if (!EMAIL || !PASS) {
    console.log(
      '\n· Pas de SMOKE_EMAIL / SMOKE_PASSWORD dans .env → parcours connecté ignoré.\n' +
        '  Pose le compte de test avec `node scripts/seed-smoke-account.mjs`.',
    );
  } else {
    for (const width of TOUR_WIDTHS) {
      const { page, errors } = await ouvrir(browser, width);
      await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle', timeout: 30000 });
      await page.waitForTimeout(800);

      // ⚠️ On passe par le FORMULAIRE plutôt que d'injecter une session : c'est l'écran que
      // tout le monde voit en premier, et le seul moyen de savoir qu'il marche encore.
      // Sélecteurs par TYPE de champ, jamais par classe : une refonte visuelle ne doit pas
      // faire rougir le smoke pour rien.
      await page.fill('input[type="email"]', EMAIL);
      await page.fill('input[type="password"]', PASS);
      await page.locator('button[type="submit"]').first().click();
      try {
        await page.waitForFunction(() => !location.hash.includes('/login'), { timeout: 25000 });
      } catch {
        await page.screenshot({ path: path.join(OUT, `login-echec-${width}.png`) });
        fail.push(`${width}px : la connexion n’aboutit pas (voir login-echec-${width}.png)`);
        await page.close();
        continue;
      }
      await page.waitForTimeout(1800);

      // ⚠️ L'app est-elle PEUPLÉE après la connexion ? Le compte de test a deux bilans et
      // un programme ; si l'accueil annonce le contraire, c'est que les données de fond
      // n'ont pas été chargées. Ce n'est pas théorique : ce contrôle a révélé que les sept
      // `fetch` de `useProgress` partaient AVANT le login (donc en anonyme, donc vides) et
      // que leur cache figeait ce vide jusqu'au rechargement — tout utilisateur arrivant
      // par l'écran de connexion voyait une app vide, sans XP ni séance.
      const corps = (await page.textContent('body')) ?? '';
      if (corps.includes('Aucune séance encore')) {
        fail.push(
          `${width}px : après connexion, l’accueil dit « Aucune séance encore » alors que ` +
            `le compte de test en a deux (données de fond non chargées)`,
        );
      }

      for (const e of ECRANS) {
        const avant = errors.length;
        // Mode hash (le routeur du projet) : on navigue par le fragment.
        const url = `http://localhost:${PORT}/#${e.route}`;
        // Deux parcours de suite sur la MÊME adresse : sans rechargement, le second reprendrait
        // l'écran là où le premier l'a laissé (création du Défi 360).
        const meme = page.url() === url;
        await page.goto(url, { waitUntil: 'networkidle' });
        if (meme) await page.reload({ waitUntil: 'networkidle' });
        await page.waitForTimeout(1000);
        await page.screenshot({ path: path.join(OUT, `${e.nom}-${width}.png`), fullPage: true });
        const w = await verifier(page, width, e.nom, errors, avant);

        for (const onglet of e.onglets ?? []) {
          const av = errors.length;
          // ⚠️ Le projet mélange les onglets Quasar (`.q-tab`) et des boutons maison
          // (`.seg-b` sur l'Aventure) : un sélecteur qui ne connaît que l'un des deux ne
          // trouve rien — et c'est exactement ce qui s'est passé au premier jet, EN
          // SILENCE. Un onglet introuvable ÉCHOUE désormais : un parcours qui saute la
          // moitié des écrans sans le dire donne le vert sans la couverture.
          const cible = page.locator('.seg-b, .q-tab, [role="tab"]').filter({ hasText: onglet });
          if (!(await cible.count())) {
            fail.push(`${width}px ${e.nom} : onglet « ${onglet} » introuvable`);
            continue;
          }
          await cible.first().click();
          await page.waitForTimeout(1000);
          await page.screenshot({
            path: path.join(OUT, `${e.nom}-${onglet}-${width}.png`),
            fullPage: true,
          });
          await verifier(page, width, `${e.nom}/${onglet}`, errors, av);
        }
        // 🗂️ Des gestes À FAIRE dans l'écran (la fiche d'un lieu, l'équipe d'un voyage) : un
        // écran n'est vraiment vu que si ses panneaux s'ouvrent. ⚠️ Un élément introuvable
        // ÉCHOUE, comme un onglet : sinon le parcours sauterait la fiche sans le dire.
        for (const geste of e.gestes ?? []) {
          const av = errors.length;
          if (geste.escape) {
            await page.keyboard.press('Escape');
            await page.waitForTimeout(400);
          }
          const toutes = page.locator(geste.clic);
          if (!(await toutes.count())) {
            // 🙈 Un geste FACULTATIF dépend de l'état du compte (le rond 👥 n'existe que si tout
            // l'effectif est libre) : son absence se DIT, elle n'échoue pas.
            if (geste.facultatif) {
              console.log(`  · ${width}px ${e.nom} : « ${geste.nom} » absent (facultatif)`);
              continue;
            }
            fail.push(`${width}px ${e.nom} : « ${geste.nom} » introuvable (${geste.clic})`);
            continue;
          }
          // ⚠️ PAS de clic forcé : l'écran de chargement du jeu s'efface en fondu PAR-DESSUS la
          // carte — un clic forcé tombait dessus et ne faisait rien. Playwright attend ici que
          // l'élément soit vraiment cliquable. On attend d'abord que le fondu soit parti.
          await page
            .locator('.game-loader')
            .waitFor({ state: 'detached', timeout: 10000 })
            .catch(() => {});
          // ⚠️ Le PREMIER lieu du DOM peut être sous les boutons de la carte (zoom, liste des
          // points fixes) : on prend le premier qu'un doigt peut réellement toucher.
          let cible = toutes.first();
          let position;
          const n = Math.min(await toutes.count(), 12);
          cherche: for (let i = 0; i < n; i++) {
            const c = toutes.nth(i);
            const box = geste.points ? await c.boundingBox() : null;
            const essais = box
              ? geste.points.map(([fx, fy]) => ({ x: box.width * fx, y: box.height * fy }))
              : [undefined];
            for (const pos of essais) {
              if (
                await c.click({ trial: true, timeout: 800, position: pos }).then(
                  () => true,
                  () => false,
                )
              ) {
                cible = c;
                position = pos;
                break cherche;
              }
            }
          }
          await cible.click({ timeout: 10000, position });
          await page.waitForTimeout(900);
          if (!(await page.locator(geste.attendu).count()))
            fail.push(`${width}px ${e.nom} : « ${geste.nom} » ne montre pas ${geste.attendu}`);
          await page.screenshot({
            path: path.join(OUT, `${e.nom}-${geste.nom}-${width}.png`),
            fullPage: true,
          });
          await verifier(page, width, `${e.nom}/${geste.nom}`, errors, av);
          if (geste.ferme) {
            await page.locator(geste.ferme).first().click({ timeout: 5000 });
            await page.waitForTimeout(400);
          }
        }
        console.log(`  ✓ ${e.nom} ${width}px — ${w}px`);
      }
      await page.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}

if (fail.length) {
  console.error('\n✗ SMOKE UI ÉCHOUE :');
  for (const f of fail) console.error('  -', f);
  console.error(`\nCaptures : ${path.relative(ROOT, OUT)}`);
  process.exit(1);
}
console.log(`\n✓ Smoke UI OK — captures dans ${path.relative(ROOT, OUT)}`);
