// 🔒 RGPD — la politique de confidentialité, écrite UNE fois et FIDÈLE AU CODE (audit 2026-10-15).
//
// La page `/privacy` ne fait que peindre ce module. Les durées de conservation vivent ici, et
// la purge planifiée (migration SQL) comme ses tests les lisent : une durée annoncée qui ne
// serait pas appliquée serait un mensonge, et une purge non annoncée, une surprise.
//
// Les mentions légales (responsable, contact) sont celles données par l'utilisateur
// (2026-10-15) ; l'environnement (`APP_LEGAL_*`, `.env` / Vercel) peut les remplacer.

/** Version du texte. L'augmenter redemande le consentement à tous les comptes. */
export const PRIVACY_VERSION = 1;

/** Les mentions légales, données par l'utilisateur le 2026-10-15. */
export const LEGAL_DEFAULTS: LegalInfo = {
  controller: 'MARTINEZ Alban',
  contact: 'martinez.alban25@gmail.com',
};

export interface LegalInfo {
  controller: string;
  contact: string;
}

export function legalInfo(
  env: Partial<Record<'APP_LEGAL_NAME' | 'APP_LEGAL_CONTACT', string>>,
): LegalInfo {
  const v = (s: string | undefined, d: string) => (s && s.trim() ? s.trim() : d);
  return {
    controller: v(env.APP_LEGAL_NAME, LEGAL_DEFAULTS.controller),
    contact: v(env.APP_LEGAL_CONTACT, LEGAL_DEFAULTS.contact),
  };
}

/** ⏳ Durées de conservation appliquées par le code (jours). */
export const RETENTION = {
  /** Un compte sans connexion depuis ce délai est supprimé, avec toutes ses données. */
  inactiveAccountDays: 3 * 365,
  /** Notifications programmées, une fois envoyées. */
  sentPushDays: 2,
  /** Journaux techniques des tâches planifiées. */
  jobLogDays: 3,
  /** Rapports de la boîte 📬 (combats, expéditions), une fois leur butin pris. */
  reportDays: 1,
  /** Notes de production de la boîte (récoltes, renforts), déjà créditées. */
  reportNoteDays: 1,
} as const;

export interface DataItem {
  what: string;
  why: string;
  basis: string;
}

/** Les données collectées, pourquoi, et sur quelle base légale. */
export const DATA_ITEMS: readonly DataItem[] = [
  {
    what: 'Adresse e-mail et mot de passe (chiffré par Supabase)',
    why: 'Créer ton compte et te connecter',
    basis: 'Exécution du service',
  },
  {
    what: 'Profil : prénom, sexe, année de naissance, taille, poids, niveau, objectif, disponibilités, matériel, contraintes',
    why: 'Adapter les séances et les objectifs à toi ; l’année de naissance sert aussi à proposer l’affichage simplifié « Rester fort » après 60 ans',
    basis: 'Consentement (accepté à l’inscription)',
  },
  {
    what: 'Séances, bilans, défis, sorties cardio (dont les marches saisies dans « Rester fort » : durée, et si tu les donnes kilomètres et dénivelé), tennis, et la réponse facultative « ce que je fais déjà » de « Rester fort »',
    why: 'Suivre tes progrès et calculer ton XP',
    basis: 'Exécution du service',
  },
  {
    what: '« Rester fort » : une douleur signalée, ou la version douce choisie, sur un exercice',
    why: 'Vous rappeler la douleur, proposer plus doux et ne pas durcir l’exercice (donnée de santé, facultative)',
    basis:
      'Consentement explicite — sans ces boutons, ou avec « Passer sans le noter », rien n’est gardé',
  },
  {
    what: 'Suivi corporel : poids, sommeil, mensurations',
    why: 'Afficher ton évolution (donnée de santé, facultative)',
    basis: 'Consentement explicite — tu la saisis seulement si tu le veux',
  },
  {
    what: 'Personnage de jeu : pseudo, progression, objets',
    why: 'Faire tourner la partie Aventure',
    basis: 'Exécution du service',
  },
  {
    what: 'Amis, défis partagés, boss entre amis, classement (pseudo et niveaux)',
    why: 'Les fonctions sociales — visibles par tes amis (sous ton prénom tant que tu n’as pas de pseudo de jeu), ou par tous pour le classement',
    basis: 'Consentement (tu choisis tes amis ; le classement publie ton pseudo et tes niveaux)',
  },
  {
    what: 'Abonnement aux notifications (adresse technique du navigateur) et types coupés',
    why: 'T’envoyer les notifications que tu as activées',
    basis: 'Consentement (désactivable depuis la Base)',
  },
  {
    what: 'Rapport de plantage : message d’erreur, écran et version de l’app (seulement si tu touches « Envoyer »)',
    why: 'Corriger l’erreur qui a cassé l’écran',
    basis: 'Consentement (envoi manuel, supprimé avec ton compte)',
  },
  {
    what: 'Voix, par le micro (seulement si tu actives la dictée)',
    why: 'Écrire un commentaire — le son est traité par ton navigateur, jamais enregistré sur nos serveurs',
    basis: 'Consentement (réglage éteint par défaut et autorisation du navigateur)',
  },
  {
    what: 'Position approximative (seulement si tu l’autorises pour la météo)',
    why: 'Afficher la météo de ton créneau de sortie — non enregistrée sur nos serveurs',
    basis: 'Consentement (autorisation du navigateur)',
  },
];

export interface Processor {
  name: string;
  role: string;
}

/** Les prestataires réellement utilisés (vérifiés dans le code). */
export const PROCESSORS: readonly Processor[] = [
  {
    name: 'Supabase (Irlande, UE)',
    role: 'Base de données, comptes, fichiers, envoi des notifications',
  },
  { name: 'Vercel', role: 'Hébergement de l’application' },
  { name: 'Open-Meteo', role: 'Prévisions météo (reçoit ta position si tu l’autorises)' },
  { name: 'BigDataCloud', role: 'Nom de la ville de ta position (météo)' },
  { name: 'Google Fonts', role: 'Polices d’écriture (reçoit ton adresse IP)' },
  {
    name: 'Ton navigateur (Google, Apple…)',
    role: 'Reconnaissance vocale (dictée des commentaires) et acheminement des notifications',
  },
];

/** Les durées en clair, telles que la page les affiche. */
export function retentionLines(): string[] {
  return [
    `Ton compte et ses données : tant que tu l’utilises. Sans connexion pendant ${Math.round(RETENTION.inactiveAccountDays / 365)} ans, il est supprimé automatiquement.`,
    `Notifications programmées : effacées ${RETENTION.sentPushDays} jours après leur envoi.`,
    `Journaux techniques : effacés après ${RETENTION.jobLogDays} jours.`,
    `Rapports de l’Aventure (boîte 📬) : effacés après ${RETENTION.reportDays * 24} h, notes de récolte comprises — jamais tant qu’un butin reste à prendre.`,
    'Préférences d’affichage (thème, filtres) : stockées dans ton navigateur seulement.',
    '« Rester fort » : une séance interrompue (avec l’éventuelle douleur signalée) est gardée sur ton appareil seulement : tu peux la reprendre le jour même, ou enregistrer ce que tu avais fait jusqu’au lendemain soir ; effacée ensuite, à la déconnexion et à la suppression du compte. Si tu l’arrêtes sans enregistrer ou l’abandonnes alors que tu avais dit de retenir une douleur, un bilan est enregistré sur ton compte : sa date, la séance (A ou B), le lieu, la durée et l’exercice douloureux, sans aucune série ; il ne compte ni dans ton XP ni dans tes séances.',
  ];
}

/** Le consentement d'un compte, lu dans ses métadonnées. À jour = la version courante. */
export function hasConsented(meta: Record<string, unknown> | null | undefined): boolean {
  const v = meta?.privacy_version;
  return (
    typeof v === 'number' && v >= PRIVACY_VERSION && typeof meta?.privacy_accepted_at === 'string'
  );
}

export function consentMeta(now: Date): { privacy_version: number; privacy_accepted_at: string } {
  return { privacy_version: PRIVACY_VERSION, privacy_accepted_at: now.toISOString() };
}
