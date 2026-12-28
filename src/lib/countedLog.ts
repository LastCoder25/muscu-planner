// Ce qui compte comme une séance faite, partout : XP, énergie, quêtes, jours actifs, stats,
// historique. Un bilan « Rester fort » sans exercice ne garde qu'une douleur notée : seul
// « Rester fort » le relit (`logs.every`).
import type { SessionLog } from './types';

export const countsAsActivity = (log: SessionLog): boolean =>
  !(log.program?.id === 'rester_fort' && !log.exercises.length);
