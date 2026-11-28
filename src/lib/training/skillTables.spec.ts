import { describe, expect, it } from 'vitest';
import { BLITZ_TABLE, tableFor } from './skillTables';
import { collectSkills, meanCountOf, overallLevel, SKILL_TABLE, SKILLS, tauOf } from './skills';

describe('Eichung je Tempo', () => {
	it('Rapid und Klassisch teilen die Rapid-Tabelle, Blitz hat eine eigene, Bullet rechnet mit Blitz', () => {
		expect(tableFor('rapid')).toBe(SKILL_TABLE);
		expect(tableFor('classical')).toBe(SKILL_TABLE);
		expect(tableFor('blitz')).toBe(BLITZ_TABLE);
		// Bullet: kein Penta (Zugqualität sagt die Wertung nicht voraus) – nur für die Rechnung im Hintergrund
		expect(tableFor('bullet')).toBe(BLITZ_TABLE);
	});

	it('Blitz: Bänder aufsteigend, Werte monoton, Rauschen positiv', () => {
		const t = BLITZ_TABLE;
		expect(t.length).toBeGreaterThanOrEqual(10);
		for (let i = 1; i < t.length; i++) {
			expect(t[i].r).toBeGreaterThan(t[i - 1].r);
			expect(t[i].safety).toBeLessThanOrEqual(t[i - 1].safety);
			for (const k of ['tactics', 'opening', 'conversion', 'endgame'] as const)
				expect(t[i][k]).toBeGreaterThanOrEqual(t[i - 1][k]);
			for (const k of SKILLS) expect(t[i].sd[k]).toBeGreaterThan(0);
		}
	});

	it('jede Tabelle bringt eigene Zugzahlen und Streuungen mit', () => {
		expect(meanCountOf(BLITZ_TABLE)).not.toEqual(meanCountOf(SKILL_TABLE));
		for (const k of SKILLS) expect(tauOf(BLITZ_TABLE)[k]).toBeGreaterThan(0);
	});

	it('dieselben Messwerte ergeben je Tempo ein anderes Spielniveau', () => {
		const raw = collectSkills([]);
		const fake = {
			...raw,
			games: 20,
			safety: { value: 4, n: 600 },
			tactics: { value: 50, n: 80 },
			opening: { value: 82, n: 200 }
		};
		const rapid = overallLevel(fake, SKILL_TABLE)!;
		const blitz = overallLevel(fake, BLITZ_TABLE)!;
		expect(rapid.elo).not.toBe(blitz.elo);
	});
});
