/**
 * Skill-Penta: wo du auf dem Weg zu 1600 stehst – in fünf Fähigkeiten.
 *
 * Jede Ecke misst eine eigenständige, trainierbare Fähigkeit aus deinen eigenen analysierten Partien:
 * - Sicherheit: eigene Patzer je 30 Züge in noch offenen Stellungen (weniger ist besser)
 * - Taktik:     Anteil der gegnerischen Fehler, die du sofort bestrafst
 * - Eröffnung:  Genauigkeit in der Eröffnungsphase (offene Stellungen)
 * - Verwerten:  Genauigkeit, wenn du vorn liegst (65–97 % Gewinnchance)
 * - Endspiel:   Genauigkeit im Endspiel (≤ 6 Figuren außer Bauern und Königen)
 *
 * Eichung an echten Lichess-Partien (Rapid, Oktober 2025, 11 Bänder 500–2450, Stockfish Tiefe 11 wie Rookie):
 * je Band der typische Wert (`mean`) und wie stark er bei wenigen Partien zufällig schwankt (`sd`).
 * „Verwerten“ ersetzt seit 28.11.2026 das Stellungsspiel: Es trennt die Niveaus unter 1600 drei- bis
 * viermal schärfer (scripts/research/penta-fit.mjs, docs/research-2026-11-13.md, Nachtrag 28.11.).
 *
 * **Schätzung statt Umkehrtabelle:** Jede Ecke ist eine Wahrscheinlichkeitsrechnung über die Wertung θ:
 * Ausgangspunkt (Prior) ist deine Wertung (sonst dein Spielniveau aus allen Ecken), die eigene Messung zieht
 * davon weg – je mehr Partien, desto stärker. So springt nichts, wo die Lichess-Werte über mehrere Bänder
 * fast gleich sind, und der Bereich enthält die echte Unsicherheit.
 *
 * Reine Funktionen – testbar ohne Datenbank.
 */
import { Game } from '#lib/chess/game.js';
import type { GameRow } from '#lib/db/db.js';
import { accuracy, whiteWin, type PlyEval } from '#lib/analysis/classify.js';
import { phasesByMaterial } from './gamestats.js';
import { clockTrack, inTimeTrouble, used10, type GameClockStats } from './clock.js';
import { GOAL } from './strength.js';

export type Skill = 'safety' | 'tactics' | 'opening' | 'conversion' | 'endgame';

/** Reihenfolge im Fünfeck: oben Sicherheit, im Uhrzeigersinn */
export const SKILLS: Skill[] = ['safety', 'tactics', 'endgame', 'conversion', 'opening'];

/** Weltspitze (nur noch für den alten 0–100-Punktwert) */
export const ELITE = 2800;

/** Verlust an Gewinnchance (Prozentpunkte) pro Zug je Kategorie */
export type LossPerMove = Record<Skill, number>;

/**
 * Lichess-Werte je Band (r = mittlere Wertung), monoton geglättet. safety = Patzer je 30 Züge, tactics = %
 * sofort bestrafter Gegnerfehler, sonst Genauigkeit in %. sd = Streuung des gepoolten Werts je Einheit
 * (bei n Zügen bzw. Chancen: sd/√n; Bootstrap aus 15-Partien-Stichproben desselben Bands).
 * lpm = verlorene Gewinnchance pro Zug je Kategorie (für shareAt).
 */
export interface SkillBand extends Record<Skill, number> {
	r: number;
	sd: Record<Skill, number>;
	lpm: LossPerMove;
}
export type SkillTable = SkillBand[];

export const SKILL_TABLE: SkillTable = [
	{
		r: 520,
		safety: 5.61,
		tactics: 42.2,
		opening: 65.2,
		conversion: 53.3,
		endgame: 51.1,
		sd: { safety: 23.88, tactics: 52.02, opening: 41.69, conversion: 94.54, endgame: 66.62 },
		lpm: { safety: 4.264, tactics: 18.895, opening: 3.423, conversion: 2.212, endgame: 2.456 }
	},
	{
		r: 704,
		safety: 5.11,
		tactics: 44.1,
		opening: 69.2,
		conversion: 60,
		endgame: 58.8,
		sd: { safety: 20.97, tactics: 57.03, opening: 46.31, conversion: 90.37, endgame: 87.7 },
		lpm: { safety: 3.876, tactics: 17.248, opening: 3.316, conversion: 2.212, endgame: 2.25 }
	},
	{
		r: 898,
		safety: 4.73,
		tactics: 47.6,
		opening: 73.7,
		conversion: 64.8,
		endgame: 74.1,
		sd: { safety: 17.81, tactics: 47.84, opening: 43.62, conversion: 88.88, endgame: 71.43 },
		lpm: { safety: 3.445, tactics: 14.196, opening: 3.03, conversion: 2.035, endgame: 2.25 }
	},
	{
		r: 1100,
		safety: 3.86,
		tactics: 50.4,
		opening: 78.8,
		conversion: 70.4,
		endgame: 74.1,
		sd: { safety: 16.35, tactics: 56, opening: 42.25, conversion: 84.42, endgame: 62.47 },
		lpm: { safety: 2.825, tactics: 13.402, opening: 2.545, conversion: 1.91, endgame: 2.25 }
	},
	{
		r: 1303,
		safety: 3.25,
		tactics: 53.9,
		opening: 82.4,
		conversion: 73,
		endgame: 77.6,
		sd: { safety: 12.83, tactics: 56.95, opening: 32.71, conversion: 73.44, endgame: 59.47 },
		lpm: { safety: 2.34, tactics: 10.509, opening: 2.282, conversion: 1.91, endgame: 2.25 }
	},
	{
		r: 1496,
		safety: 2.68,
		tactics: 55.8,
		opening: 85.1,
		conversion: 78.5,
		endgame: 77.6,
		sd: { safety: 12.18, tactics: 52.4, opening: 33.75, conversion: 69.45, endgame: 56.76 },
		lpm: { safety: 1.835, tactics: 9.816, opening: 2.069, conversion: 1.847, endgame: 2.25 }
	},
	{
		r: 1701,
		safety: 2.31,
		tactics: 60.6,
		opening: 87.2,
		conversion: 79.7,
		endgame: 79.4,
		sd: { safety: 9.15, tactics: 50.25, opening: 27.07, conversion: 59.85, endgame: 56.85 },
		lpm: { safety: 1.652, tactics: 8.757, opening: 2.011, conversion: 1.847, endgame: 2.185 }
	},
	{
		r: 1894,
		safety: 2.08,
		tactics: 61.1,
		opening: 88,
		conversion: 80.4,
		endgame: 82.7,
		sd: { safety: 9.03, tactics: 52.76, opening: 26.97, conversion: 64.14, endgame: 46.67 },
		lpm: { safety: 1.424, tactics: 8.137, opening: 1.92, conversion: 1.775, endgame: 1.831 }
	},
	{
		r: 2091,
		safety: 1.62,
		tactics: 65,
		opening: 90.6,
		conversion: 81.8,
		endgame: 86.8,
		sd: { safety: 9.03, tactics: 55.48, opening: 22.05, conversion: 57.02, endgame: 63.48 },
		lpm: { safety: 1.178, tactics: 7.109, opening: 1.643, conversion: 1.756, endgame: 1.451 }
	},
	{
		r: 2279,
		safety: 1.53,
		tactics: 65,
		opening: 92.8,
		conversion: 81.8,
		endgame: 87,
		sd: { safety: 9.46, tactics: 46.94, opening: 19.49, conversion: 61, endgame: 50.52 },
		lpm: { safety: 1.045, tactics: 7.109, opening: 1.384, conversion: 1.756, endgame: 1.417 }
	},
	{
		r: 2452,
		safety: 1.22,
		tactics: 67.9,
		opening: 94.1,
		conversion: 86.9,
		endgame: 88.2,
		sd: { safety: 6.2, tactics: 55.47, opening: 16.24, conversion: 42.26, endgame: 36.98 },
		lpm: { safety: 0.799, tactics: 5.85, opening: 1.112, conversion: 1.468, endgame: 1.417 }
	}
];

/** Züge je Partie in jeder Kategorie (Mittel aller Bänder) – wenn eigene Daten fehlen */
export const MEAN_COUNT: Record<Skill, number> = {
	safety: 23.3,
	tactics: 3.9,
	opening: 9.1,
	conversion: 8.0,
	endgame: 3
};

/**
 * Wie weit eine Fähigkeit bei Spielern derselben Wertung streut (Elo, eine Standardabweichung) – der Prior
 * jeder Ecke. Geschätzt im Holdout aus der Übereinstimmung zweier Partie-Hälften (penta-holdout.mjs).
 */
export const TAU: Record<Skill, number> = {
	safety: 300,
	tactics: 200,
	opening: 250,
	conversion: 450,
	endgame: 100
};

/** so viele Einheiten braucht eine Ecke mindestens, um ins Spielniveau einzugehen */
export const LEVEL_MIN_N = 10;

/** Prior des Spielniveaus ohne Wertung: Rookie-Nutzer sind Einsteiger (Ziel 1600) */
export const LEVEL_PRIOR = { mean: 1200, sd: 500 };

interface CalibrationMeta {
	meanCount: Record<Skill, number>;
	tau: Record<Skill, number>;
	/** Ecken, die in diesem Tempo nicht aussagekräftig sind – bleiben leer */
	hidden?: Skill[];
}
const META = new WeakMap<SkillTable, CalibrationMeta>();
export function registerCalibration(table: SkillTable, meta: CalibrationMeta): SkillTable {
	META.set(table, meta);
	return table;
}
export const meanCountOf = (table: SkillTable) => META.get(table)?.meanCount ?? MEAN_COUNT;
export const tauOf = (table: SkillTable) => META.get(table)?.tau ?? TAU;
export const hiddenOf = (table: SkillTable): Skill[] => META.get(table)?.hidden ?? [];

/**
 * Richtwerte um 1200 (Rapid), ab wann eine Ecke gezeigt wird – für das erweiterte Fenster. Gezeigt wird
 * nach samplesNeeded am eigenen Niveau (penta-holdout.mjs, 28.11.2026).
 */
export const MIN_SAMPLE: Record<Skill, number> = {
	safety: 50, // Züge in offener Stellung (≈ 2 Partien)
	tactics: 45, // Fehler des Gegners (≈ 10 Partien)
	opening: 25, // Eröffnungszüge (≈ 3 Partien)
	conversion: 35, // Züge im Vorteil (≈ 4 Partien)
	endgame: 185 // Endspielzüge (≈ 60 Partien – um 1200 trennt das Endspiel die Niveaus kaum)
};

/** ab diesem Anteil der verlorenen Gewinnchance durch Patzer ist eine Phase vor allem ein Sicherheitsproblem */
export const BLUNDER_SHARE = 0.5;

/** so viele jüngste analysierte Partien fließen ein */
export const WINDOW = 30;
/** Reicht das für eine Ecke nicht (Endspiel um 1000: ~3 Züge je Partie), nimmt sie ältere Partien dazu */
export const WINDOW_MAX = 100;

// ───────── Rohdaten aus eigenen Partien ─────────

export interface SkillSample {
	/** gepoolter Wert (siehe SKILL_TABLE) oder null */
	value: number | null;
	/** Stichprobengröße (Züge bzw. Chancen) */
	n: number;
}

export type SkillRaw = Record<Skill, SkillSample> & {
	games: number;
	/** eigene Züge je Partie in jeder Kategorie */
	perGameCount: Record<Skill, number>;
	/**
	 * Anteil der verlorenen Gewinnchance in Eröffnung und Endspiel, der auf Patzer geht (0..1, null = keine
	 * Daten). Unter ~1800 ist die Genauigkeit ohne Patzer in beiden Phasen fast gleich (Lichess-Daten) –
	 * schwache Werte dort sind meist eingestellte Figuren, und dagegen hilft der Blunder-Check, kein Kurs.
	 */
	blunderShare: { opening: number | null; endgame: number | null };
	/** aus wie vielen Partien jede Ecke stammt (Standard: games; mehr, wenn das Fenster erweitert wurde) */
	windowGames?: Partial<Record<Skill, number>>;
};

/** Gewinnchance (0..1) aus Sicht von `side` */
const winFor = (e: PlyEval, side: 'white' | 'black') =>
	side === 'white' ? whiteWin(e) : 1 - whiteWin(e);

/** Rohzahlen einer einzelnen analysierten Partie – lassen sich über beliebige Fenster zusammenfassen */
export interface GameSkillStats {
	live: number;
	blunders: number;
	chances: number;
	taken: number;
	opening: [number, number];
	/** Verlust und Züge, während du vorn liegst (65–97 % Gewinnchance) */
	conversion: [number, number];
	endgame: [number, number];
	blunderLoss: { opening: number; endgame: number };
	cnt: Record<Skill, number>;
	/** Bedenkzeit, falls das PGN %clk-Kommentare hat (clock.ts) */
	clock?: GameClockStats | null;
}

/** Auswertung einer Partie wie skill-study.mjs (null = nicht analysiert oder nicht lesbar) */
export function gameSkillStats(g: GameRow): GameSkillStats | null {
	if (!g.analysis?.done || g.analysis.evals.length <= 2) return null;
	let game: Game;
	try {
		game = Game.fromUciMoves(g.moves, g.startFen);
	} catch {
		return null;
	}
	const evals = g.analysis.evals as PlyEval[];
	const fens = Array.from({ length: game.ply + 1 }, (_, i) => game.fenAt(i));
	const phases = phasesByMaterial(fens);
	const n = Math.min(game.moves.length, evals.length - 1);
	const loss: number[] = [];
	for (let i = 0; i < n; i++) {
		const mover = i % 2 === 0 ? turnOf(fens[0]) : other(turnOf(fens[0]));
		const before = evals[i];
		const after = evals[i + 1];
		const l =
			game.moves[i].uci === before.best
				? 0
				: Math.max(0, winFor(before, mover) - winFor(after, mover)) * 2;
		loss.push(l);
	}
	const out: GameSkillStats = {
		live: 0,
		blunders: 0,
		chances: 0,
		taken: 0,
		opening: [0, 0],
		conversion: [0, 0],
		endgame: [0, 0],
		blunderLoss: { opening: 0, endgame: 0 },
		cnt: { safety: 0, tactics: 0, opening: 0, conversion: 0, endgame: 0 }
	};
	const track = clockTrack(g.pgn);
	const firstPly = turnOf(fens[0]) === g.myColor ? 0 : 1;
	const clock: GameClockStats | null = track
		? {
				moves: 0,
				tt: 0,
				ttLive: 0,
				ttBlunders: 0,
				used10: used10(track, firstPly),
				flagged: track.flagged === g.myColor
			}
		: null;
	for (let i = 0; i < n; i++) {
		const mover = i % 2 === 0 ? turnOf(fens[0]) : other(turnOf(fens[0]));
		if (mover !== g.myColor) continue;
		const l = loss[i];
		const w = winFor(evals[i], mover);
		if (w >= 0.2) {
			out.live++;
			if (l >= 0.3) out.blunders++;
		}
		if (clock && track && track.clocks[i] !== null && track.clocks[i] !== undefined) {
			clock.moves++;
			if (inTimeTrouble(track, i)) {
				clock.tt++;
				if (w >= 0.2) {
					clock.ttLive++;
					if (l >= 0.3) clock.ttBlunders++;
				}
			}
		}
		// Genauigkeit der Phasen nur in offenen Stellungen (wie die Eichung)
		const open = w >= 0.15 && w <= 0.85;
		const p = phases[i];
		if (open && p === 'opening') {
			add(out.opening, l);
			out.cnt.opening++;
			if (l >= 0.3) out.blunderLoss.opening += l;
		} else if (open && p === 'endgame') {
			add(out.endgame, l);
			out.cnt.endgame++;
			if (l >= 0.3) out.blunderLoss.endgame += l;
		}
		// Verwerten: alle Züge, während du klar vorn liegst – auch Patzer, denn genau die verschenken den Sieg
		if (w >= 0.65 && w <= 0.97) {
			add(out.conversion, l);
			out.cnt.conversion++;
		}
		const chance = i > 0 && loss[i - 1] >= 0.2;
		if (chance) {
			out.chances++;
			if (l < 0.1) out.taken++;
			out.cnt.tactics++;
		} else if (w >= 0.2) out.cnt.safety++;
	}
	if (clock) out.clock = clock;
	return out;
}

/** mehrere Partien zusammenfassen (gepoolt wie die Eichung) */
export function poolSkills(stats: GameSkillStats[]): SkillRaw {
	const acc = {
		live: 0,
		blunders: 0,
		chances: 0,
		taken: 0,
		opening: [0, 0],
		conversion: [0, 0],
		endgame: [0, 0],
		blunderLoss: { opening: 0, endgame: 0 }
	};
	const cnt: Record<Skill, number> = {
		safety: 0,
		tactics: 0,
		opening: 0,
		conversion: 0,
		endgame: 0
	};
	for (const g1 of stats) {
		acc.live += g1.live;
		acc.blunders += g1.blunders;
		acc.chances += g1.chances;
		acc.taken += g1.taken;
		acc.blunderLoss.opening += g1.blunderLoss.opening;
		acc.blunderLoss.endgame += g1.blunderLoss.endgame;
		for (const k of SKILLS) cnt[k] += g1.cnt[k] ?? 0;
		for (const k of ['opening', 'conversion', 'endgame'] as const) {
			const x = g1[k] ?? [0, 0];
			acc[k][0] += x[0];
			acc[k][1] += x[1];
		}
	}
	const accOf = (x: number[]) => (x[1] ? accuracy(Array(x[1]).fill(x[0] / x[1])) : null);
	const shareOf = (k: 'opening' | 'endgame') =>
		acc[k][0] > 0 ? acc.blunderLoss[k] / acc[k][0] : null;
	const nGames = stats.length;
	return {
		games: nGames,
		blunderShare: { opening: shareOf('opening'), endgame: shareOf('endgame') },
		perGameCount: Object.fromEntries(
			SKILLS.map((k) => [k, nGames ? cnt[k] / nGames : MEAN_COUNT[k]])
		) as Record<Skill, number>,
		safety: { value: acc.live ? (acc.blunders / acc.live) * 30 : null, n: acc.live },
		tactics: { value: acc.chances ? (acc.taken / acc.chances) * 100 : null, n: acc.chances },
		opening: { value: accOf(acc.opening), n: acc.opening[1] },
		conversion: { value: accOf(acc.conversion), n: acc.conversion[1] },
		endgame: { value: accOf(acc.endgame), n: acc.endgame[1] }
	};
}

export function collectSkills(games: GameRow[], window = WINDOW): SkillRaw {
	const recent = games
		.filter((g) => g.analysis?.done && g.analysis.evals.length > 2)
		.sort((a, b) => b.date - a.date)
		.slice(0, window);
	return poolSkills(recent.map(gameSkillStats).filter((x): x is GameSkillStats => x !== null));
}

/**
 * Wie collectSkills, aber Ecken mit zu wenig Daten in den letzten WINDOW Partien greifen auf bis zu
 * WINDOW_MAX Partien zurück – sonst bleibt z. B. das Endspiel bei Einsteigern trotz vieler Partien leer.
 */
export function collectSkillsAdaptive(games: GameRow[]): SkillRaw {
	const raw = collectSkills(games, WINDOW);
	const short = SKILLS.filter((k) => raw[k].n < MIN_SAMPLE[k]);
	if (!short.length || raw.games < WINDOW) return raw;
	const wide = collectSkills(games, WINDOW_MAX);
	if (wide.games <= raw.games) return raw;
	const out: SkillRaw = { ...raw, windowGames: {}, blunderShare: { ...raw.blunderShare } };
	for (const k of short) {
		out[k] = wide[k];
		out.windowGames![k] = wide.games;
		if (k === 'opening' || k === 'endgame') out.blunderShare[k] = wide.blunderShare[k];
	}
	return out;
}

function add(x: number[], l: number) {
	x[0] += l;
	x[1]++;
}
const turnOf = (fen: string): 'white' | 'black' => (fen.split(' ')[1] === 'b' ? 'black' : 'white');
const other = (c: 'white' | 'black') => (c === 'white' ? 'black' : 'white');

// ───────── Modell: erwarteter Wert und Rauschen je Wertung ─────────

/** Sicherheit: weniger ist besser; alles andere: mehr ist besser */
export const higherIsBetter = (s: Skill) => s !== 'safety';

/** Schätzraster der Wertung */
export const GRID_MIN = 300;
export const GRID_MAX = 2700;
const GRID = Array.from({ length: (GRID_MAX - GRID_MIN) / 10 + 1 }, (_, i) => GRID_MIN + i * 10);

function bandIndex(table: SkillTable, elo: number) {
	const i = table.findIndex((t) => t.r >= elo);
	return i <= 0 ? 1 : i;
}

/**
 * Wert, den Spieler mit dieser Wertung im Schnitt haben. Linear zwischen den Bändern; unter dem ersten Band
 * mit der Steigung der ersten beiden fortgeschrieben (Einsteiger unter 500 patzen noch öfter), oben gedeckelt.
 */
export function valueAt(skill: Skill, elo: number, table = SKILL_TABLE): number {
	if (!table.length) return 0;
	if (table.length === 1 || elo >= table[table.length - 1].r) return table[table.length - 1][skill];
	const i = elo <= table[0].r ? 1 : bandIndex(table, elo);
	const a = table[i - 1];
	const b = table[i];
	const v = a[skill] + ((elo - a.r) / (b.r - a.r)) * (b[skill] - a[skill]);
	return skill === 'safety' ? Math.max(0, Math.min(30, v)) : Math.max(0, Math.min(100, v));
}

/** Streuung des gepoolten Werts je Einheit bei dieser Wertung (innen linear, außen gedeckelt) */
export function sdAt(skill: Skill, elo: number, table = SKILL_TABLE): number {
	if (elo <= table[0].r) return table[0].sd[skill];
	if (elo >= table[table.length - 1].r) return table[table.length - 1].sd[skill];
	const i = bandIndex(table, elo);
	const a = table[i - 1];
	const b = table[i];
	return a.sd[skill] + ((elo - a.r) / (b.r - a.r)) * (b.sd[skill] - a.sd[skill]);
}

/** Änderung des typischen Werts je Elo (über ±100 gemittelt) */
const slopeAt = (skill: Skill, elo: number, table: SkillTable) =>
	(valueAt(skill, elo + 100, table) - valueAt(skill, elo - 100, table)) / 200;

export interface Estimate {
	/** Erwartungswert der Wertung (Elo) */
	mean: number;
	/** 80-%-Bereich */
	low: number;
	high: number;
	/** Streuung der Schätzung (Elo) */
	sd: number;
}

/** Normal-Prior × Likelihood über dem Raster → Erwartungswert, 80-%-Bereich und Streuung */
function summarize(logw: number[]): Estimate {
	const m = Math.max(...logw);
	const w = logw.map((x) => Math.exp(x - m));
	const tot = w.reduce((a, b) => a + b, 0);
	let mean = 0;
	for (let i = 0; i < GRID.length; i++) mean += (GRID[i] * w[i]) / tot;
	let v = 0;
	for (let i = 0; i < GRID.length; i++) v += ((GRID[i] - mean) ** 2 * w[i]) / tot;
	const q = (p: number) => {
		let c = 0;
		for (let i = 0; i < GRID.length; i++) {
			c += w[i] / tot;
			if (c >= p) return GRID[i];
		}
		return GRID[GRID.length - 1];
	};
	return { mean, low: q(0.1), high: q(0.9), sd: Math.sqrt(v) };
}

/** log-Likelihood einer Messung x aus n Einheiten bei Wertung θ (plus Streuung zwischen Spielern) */
function logLik(skill: Skill, x: number, n: number, elo: number, table: SkillTable, tau = 0) {
	const noise = sdAt(skill, elo, table) ** 2 / Math.max(1, n);
	const spread = (tau * slopeAt(skill, elo, table)) ** 2;
	const v = Math.max(1e-6, noise + spread);
	return -0.5 * ((x - valueAt(skill, elo, table)) ** 2 / v + Math.log(v));
}

/** Schätzung einer Ecke: Prior (deine Wertung ± TAU) × deine Messung */
export function skillEstimate(
	skill: Skill,
	x: number,
	n: number,
	prior: { mean: number; sd: number },
	table = SKILL_TABLE
): Estimate {
	return summarize(
		GRID.map((e) => logLik(skill, x, n, e, table) - 0.5 * ((e - prior.mean) / prior.sd) ** 2)
	);
}

/**
 * Spielniveau aus allen Ecken: eine gemeinsame Wertung, die alle Messungen zusammen am besten erklärt. Jede Ecke
 * zählt so stark, wie sie die Niveaus trennt (Steigung ÷ Rauschen); TAU verhindert, dass eine einzelne Ecke
 * mit vielen Zügen alles bestimmt. Ohne Wertung als Prior, damit Spielstärke und Penta nicht im Kreis rechnen.
 */
export function levelEstimate(raw: SkillRaw, table = SKILL_TABLE): Estimate | null {
	// alle Ecken mit Daten: das Rauschen gewichtet kleine Stichproben von selbst schwach (Holdout 28.11.)
	const used = SKILLS.filter((k) => raw[k].value !== null && raw[k].n >= LEVEL_MIN_N);
	if (used.length < 3 || !table.length) return null;
	const tau = tauOf(table);
	return summarize(
		GRID.map(
			(e) =>
				used.reduce((s, k) => s + logLik(k, raw[k].value!, raw[k].n, e, table, tau[k]), 0) -
				0.5 * ((e - LEVEL_PRIOR.mean) / LEVEL_PRIOR.sd) ** 2
		)
	);
}

/**
 * Ab wie vielen Einheiten trägt die eigene Messung ein Fünftel der Schätzung (Streuung ≤ 0,9 × TAU)?
 * Hängt am Niveau: Wo die Lichess-Werte flach sind (Endspiel 1100–1500), braucht es sehr viele Züge.
 */
export function samplesNeeded(skill: Skill, elo: number, table = SKILL_TABLE): number {
	const slope = Math.abs(slopeAt(skill, elo, table));
	if (slope < 1e-9) return Infinity;
	return Math.ceil(
		((0.2346 / tauOf(table)[skill] ** 2) * sdAt(skill, elo, table) ** 2) / slope ** 2
	);
}

export const scoreFor = (elo: number) =>
	Math.max(0, Math.min(100, Math.round((elo / ELITE) * 100)));
const r25 = (x: number) => Math.round(x / 25) * 25;

export interface SkillValue {
	skill: Skill;
	/** Elo-Entsprechung (gerundet auf 25), null = noch zu wenig Daten */
	elo: number | null;
	/** 80-%-Bereich */
	low: number | null;
	high: number | null;
	/** Messwert (Patzer/30, % genutzt oder Genauigkeit %) */
	value: number | null;
	/** Stichprobe, ab wann die Ecke gezeigt wird und was bis dahin fehlt */
	n: number;
	need: number;
	missing: number;
	/** so viele analysierte Partien fehlen noch (aus deinem eigenen Tempo, sonst dem Mittel) */
	missingGames: number;
	/** aus so vielen Partien */
	games: number;
	/** wo die Ecke ohne eigene Messung stünde (Prior) – für hohle Ecken im Bild */
	prior: number;
	/** in diesem Tempo nicht aussagekräftig */
	hidden?: boolean;
}

/**
 * Alle fünf Ecken. `rating` ist deine echte Wertung (Lichess-Skala) – dann zeigt jede Ecke, wo du in dieser
 * Fähigkeit von deiner Wertung abweichst. Ohne Wertung ist das Spielniveau aus allen Ecken der Ausgangspunkt.
 */
export function skillMirror(
	raw: SkillRaw,
	table = SKILL_TABLE,
	rating: number | null = null
): SkillValue[] {
	const level = levelEstimate(raw, table);
	const center = rating ?? level?.mean ?? LEVEL_PRIOR.mean;
	const tau = tauOf(table);
	const hiddenSet = hiddenOf(table);
	return SKILLS.map((skill) => {
		const s = raw[skill];
		const games = raw.windowGames?.[skill] ?? raw.games;
		// gezeigt, sobald deine Messung ein Fünftel der Schätzung trägt – gerechnet an deinem Niveau
		const need = Math.min(99999, Math.max(LEVEL_MIN_N, samplesNeeded(skill, center, table)));
		const missing = Math.max(0, need - s.n);
		const perGame = s.n > 0 && games > 0 ? s.n / games : meanCountOf(table)[skill];
		const missingGames = missing ? Math.max(1, Math.ceil(missing / Math.max(0.5, perGame))) : 0;
		const base = {
			skill,
			value: s.value,
			n: s.n,
			need,
			missing,
			missingGames,
			games,
			prior: r25(center)
		};
		const hidden = hiddenSet.includes(skill);
		if (s.value === null || missing > 0 || !table.length || hidden)
			return { ...base, elo: null, low: null, high: null, ...(hidden ? { hidden: true } : {}) };
		const e = skillEstimate(skill, s.value, s.n, { mean: center, sd: tau[skill] }, table);
		return { ...base, elo: r25(e.mean), low: r25(e.low), high: r25(e.high) };
	});
}

/** Spielniveau (gerundet) aus den Rohdaten – null bei weniger als drei Ecken mit genug Daten */
export function overallLevel(raw: SkillRaw, table = SKILL_TABLE) {
	const e = levelEstimate(raw, table);
	return e
		? { elo: r25(e.mean), score: scoreFor(e.mean), low: r25(e.low), high: r25(e.high) }
		: null;
}

/** typischer Verlust pro Zug bei einer Wertung (interpoliert) */
export function lossPerMoveAt(skill: Skill, elo: number, table = SKILL_TABLE): number {
	if (elo <= table[0].r) return table[0].lpm[skill];
	if (elo >= table[table.length - 1].r) return table[table.length - 1].lpm[skill];
	const i = bandIndex(table, elo);
	const f = (elo - table[i - 1].r) / (table[i].r - table[i - 1].r);
	return table[i - 1].lpm[skill] + f * (table[i].lpm[skill] - table[i - 1].lpm[skill]);
}

/** Anteil jeder Fähigkeit am Unterschied zwischen einer Wertung und 200 darüber (0..1) */
export function shareAt(elo: number, table = SKILL_TABLE): Record<Skill, number> {
	const d = SKILLS.map(
		(k) =>
			(lossPerMoveAt(k, elo, table) - lossPerMoveAt(k, elo + 200, table)) * meanCountOf(table)[k]
	);
	const tot = d.reduce((a, b) => a + Math.max(0, b), 0) || 1;
	return Object.fromEntries(SKILLS.map((k, i) => [k, Math.max(0, d[i]) / tot])) as Record<
		Skill,
		number
	>;
}

export interface Advice {
	skill: Skill;
	/** Ziel (Elo) und der Messwert, den Spieler dort im Schnitt haben */
	target: number;
	targetValue: number;
	/** erwarteter Zuwachs des Spielniveaus in Elo (gerundet auf 25), wenn die Ecke das Ziel erreicht */
	gain: number;
	/** Eröffnung/Endspiel: der Verlust dort sind vor allem Patzer → zuerst Sicherheit trainieren */
	viaSafety: boolean;
}

/** Kommt der Verlust in dieser Phase vor allem von Patzern? (dann hilft der Blunder-Check, kein Kurs) */
export function mostlyBlunders(skill: Skill, raw: Pick<SkillRaw, 'blunderShare'>): boolean {
	if (skill !== 'opening' && skill !== 'endgame') return false;
	const share = raw.blunderShare?.[skill];
	return share !== null && share !== undefined && share >= BLUNDER_SHARE;
}

/**
 * Was bringt am meisten? Ziel ist der Ring im Bild: 1600 (darüber dein Niveau + 200). Je Ecke: Wie stiege
 * dein Spielniveau, wenn diese Fähigkeit dort wäre (Messwert um den Abstand zum Ziel verschoben, alles andere
 * gleich)? So zählt beides – wie groß die Lücke ist und wie stark die Ecke die Wertung bestimmt.
 */
export function adviceFor(values: SkillValue[], raw: SkillRaw, table = SKILL_TABLE): Advice[] {
	const base = levelEstimate(raw, table);
	if (!base) return [];
	const goal = base.mean < GOAL ? GOAL : r25(base.mean + 200);
	return values
		.filter((v) => v.elo !== null && v.value !== null && !v.hidden)
		.map((v) => {
			const shift =
				v.elo! < goal ? valueAt(v.skill, goal, table) - valueAt(v.skill, v.elo!, table) : 0;
			const moved = { ...raw, [v.skill]: { ...raw[v.skill], value: v.value! + shift } };
			const after = shift ? (levelEstimate(moved, table)?.mean ?? base.mean) : base.mean;
			return {
				skill: v.skill,
				target: goal,
				targetValue: valueAt(v.skill, goal, table),
				gain: Math.max(0, r25(after - base.mean)),
				viaSafety: mostlyBlunders(v.skill, raw)
			};
		})
		.sort((a, b) => b.gain - a.gain || SKILLS.indexOf(a.skill) - SKILLS.indexOf(b.skill));
}

/** Spielniveau aus den eigenen Partien – für die Spielstärke (lib/training/strength.ts) */
export function gameLevel(games: GameRow[]): { elo: number; games: number } | null {
	const raw = collectSkillsAdaptive(games);
	const all = overallLevel(raw);
	return all ? { elo: all.elo, games: raw.games } : null;
}
