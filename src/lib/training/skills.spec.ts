import { describe, expect, it } from 'vitest';
import { INITIAL_FEN } from '#lib/chess/game.js';
import type { GameRow } from '#lib/db/db.js';
import {
	adviceFor,
	collectSkills,
	collectSkillsAdaptive,
	mostlyBlunders,
	MEAN_COUNT,
	overallLevel,
	sdAt,
	shareAt,
	skillEstimate,
	TAU,
	SKILL_TABLE,
	SKILLS,
	skillMirror,
	valueAt,
	type SkillRaw
} from './skills';

/** Narrenmatt: Weiß patzt mit g4 */
const fools = (date: number): GameRow => ({
	date,
	pgn: '',
	moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'],
	startFen: INITIAL_FEN,
	result: '0-1',
	myColor: 'white',
	opponent: 'x',
	source: 'pgn',
	analysis: {
		done: true,
		depth: 11,
		evals: [
			{ cp: 20, best: 'e2e4' },
			{ cp: -40, best: 'e7e5' },
			{ cp: -50, best: 'b1c3' },
			{ mate: -1, best: 'd8h4' },
			{ cp: -10000 }
		]
	}
});

const sample = (value: number | null, n: number) => ({ value, n });
/** Rohdaten, die genau dem typischen Spieler einer Wertung entsprechen */
const rawAt = (elo: number, p: Partial<SkillRaw> = {}): SkillRaw => ({
	games: 30,
	perGameCount: { ...MEAN_COUNT },
	safety: sample(valueAt('safety', elo), 700),
	tactics: sample(valueAt('tactics', elo), 400),
	opening: sample(valueAt('opening', elo), 280),
	conversion: sample(valueAt('conversion', elo), 240),
	endgame: sample(valueAt('endgame', elo), 1500),
	blunderShare: { opening: 0.2, endgame: 0.2 },
	...p
});

describe('Skill-Penta: Eichung', () => {
	it('alle fünf Werte und Verluste sind monoton in der Wertung, Rauschen positiv', () => {
		for (let i = 1; i < SKILL_TABLE.length; i++) {
			const a = SKILL_TABLE[i - 1];
			const b = SKILL_TABLE[i];
			expect(b.safety).toBeLessThanOrEqual(a.safety);
			for (const k of ['tactics', 'opening', 'conversion', 'endgame'] as const)
				expect(b[k]).toBeGreaterThanOrEqual(a[k]);
			for (const k of SKILLS) {
				expect(b.lpm[k]).toBeLessThanOrEqual(a.lpm[k]);
				expect(b.sd[k]).toBeGreaterThan(0);
			}
		}
	});

	it('typischer Wert unter dem ersten Band fortgeschrieben, oben gedeckelt', () => {
		expect(valueAt('safety', 400)).toBeGreaterThan(SKILL_TABLE[0].safety);
		expect(valueAt('opening', 400)).toBeLessThan(SKILL_TABLE[0].opening);
		expect(valueAt('opening', 3000)).toBe(SKILL_TABLE.at(-1)!.opening);
		expect(sdAt('safety', 100)).toBe(SKILL_TABLE[0].sd.safety);
	});

	it('keine flachen Stufen mehr: jede Ecke steigt zwischen den Bändern', () => {
		for (const k of ['tactics', 'opening', 'conversion', 'endgame'] as const)
			for (let i = 2; i < SKILL_TABLE.length - 2; i++)
				expect(SKILL_TABLE[i][k]).toBeGreaterThan(SKILL_TABLE[i - 1][k]);
	});

	it('Endspiel um 1450: ab 30 Zügen gezeigt, mit wenig Daten als unsicher markiert', () => {
		const few = skillMirror(
			rawAt(1450, { endgame: sample(valueAt('endgame', 1450), 40) }),
			SKILL_TABLE,
			1450
		);
		const eg = few.find((x) => x.skill === 'endgame')!;
		expect(eg.elo).not.toBeNull();
		expect(eg.uncertain).toBe(true);
		// unsichere Ecken sind nie der Hebel
		const raw = rawAt(1450, { endgame: sample(valueAt('endgame', 600), 40) });
		expect(
			adviceFor(skillMirror(raw, SKILL_TABLE, 1450), raw).some((a) => a.skill === 'endgame')
		).toBe(false);
	});

	it('unter 1300 erklären Sicherheit und Taktik den größten Teil des Abstands zum nächsten Band', () => {
		const s = shareAt(1000);
		expect(s.safety + s.tactics).toBeGreaterThan(0.5);
		expect(Object.values(s).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
	});
});

describe('Skill-Penta: Schätzung', () => {
	it('keine Sprünge, wo die Lichess-Werte über mehrere Bänder gleich sind', () => {
		// Endspiel 1100–1500 fast flach: früher 77,6 % → 1106, 77,7 % → 1512
		const prior = { mean: 1300, sd: TAU.endgame };
		const a = skillEstimate('endgame', 77.2, 300, prior).mean;
		const b = skillEstimate('endgame', 77.4, 300, prior).mean;
		expect(Math.abs(a - b)).toBeLessThan(40);
	});

	it('mehr Partien: schmalerer Bereich und weiter weg vom Ausgangspunkt', () => {
		const x = valueAt('safety', 800);
		const prior = { mean: 1400, sd: TAU.safety };
		const few = skillEstimate('safety', x, 60, prior);
		const many = skillEstimate('safety', x, 900, prior);
		expect(many.high - many.low).toBeLessThan(few.high - few.low);
		expect(many.mean).toBeLessThan(few.mean);
		expect(few.mean).toBeLessThan(1400);
	});

	it('typischer 1100er: alle Ecken und das Spielniveau ≈ 1100', () => {
		const raw = rawAt(1100);
		const v = skillMirror(raw);
		expect(v.filter((x) => x.elo !== null).length).toBeGreaterThanOrEqual(4);
		for (const x of v) if (x.elo !== null) expect(Math.abs(x.elo - 1100)).toBeLessThanOrEqual(100);
		expect(Math.abs(overallLevel(raw)!.elo - 1100)).toBeLessThanOrEqual(75);
	});

	it('mit Wertung: jede Ecke startet dort, die Messung zieht sie weg', () => {
		const raw = rawAt(1000);
		const own = skillMirror(raw, SKILL_TABLE, 1500);
		const s = own.find((x) => x.skill === 'safety')!;
		expect(s.prior).toBe(1500);
		expect(s.elo!).toBeLessThan(1500);
		expect(s.elo!).toBeGreaterThan(950);
	});

	it('zu wenig Daten: Ecke leer, sagt was fehlt', () => {
		const v = skillMirror(rawAt(1100, { endgame: sample(80, 25) }));
		const eg = v.find((x) => x.skill === 'endgame')!;
		expect(eg.elo).toBeNull();
		expect(eg.missing).toBe(eg.need - 25);
		expect(eg.need).toBeGreaterThan(25);
		expect(eg.missingGames).toBeGreaterThan(0);
		const s = v.find((x) => x.skill === 'safety')!;
		expect(s.low! <= s.elo! && s.high! >= s.elo!).toBe(true);
	});

	it('schwache Sicherheit senkt das Spielniveau und wird zum größten Hebel', () => {
		const raw = rawAt(1300, { safety: sample(valueAt('safety', 700), 700) });
		const all = overallLevel(raw)!;
		expect(all.elo).toBeLessThan(1300);
		expect(all.elo).toBeGreaterThan(700);
		const a = adviceFor(skillMirror(raw), raw);
		expect(a[0].skill).toBe('safety');
		expect(a[0].gain).toBeGreaterThan(30);
		expect(a[0].target).toBe(1600);
		// keine Scheingenauigkeit: in 25er-Schritten
		for (const x of a) expect(x.gain % 25).toBe(0);
	});

	it('eine Ecke schon über dem Ziel bringt nichts', () => {
		const raw = rawAt(1200, { opening: sample(valueAt('opening', 1900), 280) });
		const a = adviceFor(skillMirror(raw), raw);
		expect(a.find((x) => x.skill === 'opening')!.gain).toBe(0);
	});

	it('Eröffnung voller Patzer: Rat führt zur Sicherheit, nicht zum Kurs', () => {
		const raw = rawAt(1100, {
			opening: sample(valueAt('opening', 700), 200),
			blunderShare: { opening: 0.7, endgame: 0.1 }
		});
		expect(mostlyBlunders('opening', raw)).toBe(true);
		expect(mostlyBlunders('endgame', raw)).toBe(false);
		expect(mostlyBlunders('safety', raw)).toBe(false);
		const a = adviceFor(skillMirror(raw), raw);
		expect(a.find((x) => x.skill === 'opening')!.viaSafety).toBe(true);
		expect(a.find((x) => x.skill === 'conversion')!.viaSafety).toBe(false);
	});

	it('weniger als drei Ecken mit Daten: kein Spielniveau, keine Empfehlung', () => {
		const raw = rawAt(1100, {
			opening: sample(80, 1),
			conversion: sample(80, 1),
			endgame: sample(80, 1)
		});
		expect(overallLevel(raw)).toBeNull();
		expect(adviceFor(skillMirror(raw), raw)).toEqual([]);
	});

	it('zu wenig Daten in den letzten 30 Partien: diese Ecke greift auf ältere Partien zurück', () => {
		const games = Array.from({ length: 40 }, (_, i) => fools(i));
		const raw = collectSkillsAdaptive(games);
		expect(raw.games).toBe(30);
		// Endspiel hat hier nie Züge → erweitert auf alle 40 Partien
		expect(raw.windowGames?.endgame).toBe(40);
		expect(skillMirror(raw).find((v) => v.skill === 'endgame')!.games).toBe(40);
		// mit wenigen Partien bleibt alles beim Alten
		expect(collectSkillsAdaptive(games.slice(0, 10)).windowGames).toBeUndefined();
	});

	it('sammelt Messwerte aus einer analysierten Partie (Narrenmatt, Weiß patzt mit g4)', () => {
		const g: GameRow = fools(1);
		const r = collectSkills([g]);
		expect(r.games).toBe(1);
		expect(r.safety.n).toBe(2);
		expect(r.safety.value).toBe(15);
		expect(r.perGameCount.safety).toBe(2);
		// fast der ganze Verlust in der Eröffnung ist der Patzer g4 (dazu das kleine f3)
		expect(r.blunderShare.opening).toBeGreaterThan(0.8);
		expect(r.blunderShare.endgame).toBeNull();
		expect(r.conversion.n).toBe(0);
	});
});
