/**
 * Eichung des Skill-Pentas je Tempo. Rapid und Klassisch nutzen die Rapid-Eichung aus skills.ts; Blitz hat
 * eine eigene Tabelle aus Lichess-Blitzpartien (Oktober 2025, gleiche Methode: skill-speed-sample.mjs,
 * skill-study.mjs, penta-fit.mjs; Holdout mit penta-holdout.mjs – docs/research-2026-11-13.md, Nachtrag 28.11.).
 * Bullet zeigt kein Penta (Zugqualität sagt die Bullet-Wertung nicht voraus) und rechnet im Hintergrund mit Blitz.
 */
import type { PentaSpeed } from '#lib/import/ratings.js';
import { registerCalibration, SKILL_TABLE, type SkillTable } from './skills.js';

/** Lichess Blitz, Oktober 2025, 1 398 Partien, Stockfish Tiefe 11 */
export const BLITZ_TABLE: SkillTable = registerCalibration(
	[
		{
			r: 529,
			safety: 5.58,
			tactics: 41.3,
			opening: 66.9,
			conversion: 55.4,
			endgame: 65.8,
			sd: { safety: 21.04, tactics: 58.25, opening: 44.24, conversion: 99.68, endgame: 90.2 },
			lpm: { safety: 4.295, tactics: 18.253, opening: 3.653, conversion: 2.273, endgame: 2.178 }
		},
		{
			r: 705,
			safety: 4.8,
			tactics: 47.8,
			opening: 72.4,
			conversion: 62.4,
			endgame: 68.6,
			sd: { safety: 19.69, tactics: 52.93, opening: 43.9, conversion: 87.33, endgame: 89.56 },
			lpm: { safety: 3.279, tactics: 15.648, opening: 3.056, conversion: 2.273, endgame: 2.178 }
		},
		{
			r: 909,
			safety: 4.04,
			tactics: 48.6,
			opening: 78.3,
			conversion: 68.6,
			endgame: 74.2,
			sd: { safety: 15.16, tactics: 54.57, opening: 41.57, conversion: 88.14, endgame: 65.66 },
			lpm: { safety: 2.537, tactics: 13.873, opening: 2.685, conversion: 2.169, endgame: 2.178 }
		},
		{
			r: 1104,
			safety: 3.51,
			tactics: 50.9,
			opening: 82,
			conversion: 69.4,
			endgame: 76.4,
			sd: { safety: 12.73, tactics: 56.07, opening: 38.53, conversion: 77.01, endgame: 67.03 },
			lpm: { safety: 2.505, tactics: 12.67, opening: 2.428, conversion: 2.07, endgame: 2.086 }
		},
		{
			r: 1305,
			safety: 3.2,
			tactics: 56.2,
			opening: 82.4,
			conversion: 73.1,
			endgame: 78.2,
			sd: { safety: 13.43, tactics: 49.91, opening: 34.03, conversion: 81.37, endgame: 74.09 },
			lpm: { safety: 2.305, tactics: 11.872, opening: 2.428, conversion: 1.859, endgame: 2.086 }
		},
		{
			r: 1499,
			safety: 2.98,
			tactics: 56.7,
			opening: 85.4,
			conversion: 74.3,
			endgame: 79.5,
			sd: { safety: 11.44, tactics: 48.83, opening: 28.67, conversion: 71.6, endgame: 54.7 },
			lpm: { safety: 2.114, tactics: 10.144, opening: 2.25, conversion: 1.859, endgame: 2.086 }
		},
		{
			r: 1698,
			safety: 2.69,
			tactics: 57.1,
			opening: 86.5,
			conversion: 78,
			endgame: 79.8,
			sd: { safety: 10.22, tactics: 54.24, opening: 30.95, conversion: 67.31, endgame: 55.31 },
			lpm: { safety: 1.777, tactics: 10.144, opening: 2.025, conversion: 1.859, endgame: 2.086 }
		},
		{
			r: 1898,
			safety: 2.11,
			tactics: 57.4,
			opening: 88.2,
			conversion: 78.9,
			endgame: 83.1,
			sd: { safety: 9.4, tactics: 61.89, opening: 27.25, conversion: 69.04, endgame: 47.6 },
			lpm: { safety: 1.402, tactics: 9.874, opening: 1.873, conversion: 1.803, endgame: 2.086 }
		},
		{
			r: 2089,
			safety: 2.01,
			tactics: 60.5,
			opening: 90.2,
			conversion: 79.7,
			endgame: 83.4,
			sd: { safety: 10.5, tactics: 51.37, opening: 24.06, conversion: 74.88, endgame: 49.83 },
			lpm: { safety: 1.261, tactics: 8.881, opening: 1.679, conversion: 1.746, endgame: 1.943 }
		},
		{
			r: 2295,
			safety: 1.88,
			tactics: 61.5,
			opening: 92,
			conversion: 80.5,
			endgame: 84.4,
			sd: { safety: 9.99, tactics: 48.31, opening: 20.86, conversion: 54.7, endgame: 42.79 },
			lpm: { safety: 1.182, tactics: 8.611, opening: 1.404, conversion: 1.668, endgame: 1.804 }
		},
		{
			r: 2482,
			safety: 1.37,
			tactics: 62.3,
			opening: 93.9,
			conversion: 83.9,
			endgame: 86.6,
			sd: { safety: 8.11, tactics: 49.5, opening: 15.07, conversion: 57.94, endgame: 44.18 },
			lpm: { safety: 0.915, tactics: 7.291, opening: 1.218, conversion: 1.638, endgame: 1.56 }
		},
		{
			r: 2693,
			safety: 1.11,
			tactics: 62.7,
			opening: 95.3,
			conversion: 84.7,
			endgame: 89.5,
			sd: { safety: 6.79, tactics: 44.29, opening: 12.27, conversion: 51.52, endgame: 34.08 },
			lpm: { safety: 0.633, tactics: 7.291, opening: 0.911, conversion: 1.638, endgame: 1.315 }
		}
	],
	{
		meanCount: { safety: 25.7, tactics: 4, opening: 9.7, conversion: 8.3, endgame: 4.3 },
		tau: { safety: 200, tactics: 450, opening: 250, conversion: 350, endgame: 50 },
		// Endspiel im Blitz: bei gleicher Wertung kaum messbare Unterschiede (TAU 50) – keine eigene Ecke
		hidden: ['endgame']
	}
);

export const SKILL_TABLES: Record<PentaSpeed, SkillTable> = {
	rapid: SKILL_TABLE,
	classical: SKILL_TABLE,
	blitz: BLITZ_TABLE,
	bullet: BLITZ_TABLE
};

export const tableFor = (speed: PentaSpeed): SkillTable => SKILL_TABLES[speed];
