import { describe, expect, it } from 'vitest';
import { SQUARES, coordsLevel, isDark, randomSquare, topBest, updateBest } from './coords.js';

describe('Koordinaten', () => {
	it('kennt alle 64 Felder', () => {
		expect(SQUARES).toHaveLength(64);
		expect(new Set(SQUARES).size).toBe(64);
	});

	it('a1 und h8 sind dunkel, h1 und a8 hell', () => {
		expect(isDark('a1')).toBe(true);
		expect(isDark('h8')).toBe(true);
		expect(isDark('h1')).toBe(false);
		expect(isDark('a8')).toBe(false);
	});

	it('wiederholt nie das vorige Feld', () => {
		let k = 0;
		const rng = () => [0, 0, 0.5][k++ % 3];
		expect(randomSquare('a1', rng)).not.toBe('a1');
	});

	it('Rekord je Modus und Blickrichtung', () => {
		const r = (score: number, side: 'white' | 'black' = 'white') => ({
			mode: 'find' as const,
			side,
			score,
			misses: 0,
			date: 0
		});
		let { best, isNew } = updateBest({}, r(12));
		expect(best['find-white']).toBe(12);
		expect(isNew).toBe(true);
		({ best, isNew } = updateBest(best, r(10)));
		expect(best['find-white']).toBe(12);
		expect(isNew).toBe(false);
		({ best } = updateBest(best, r(7, 'black')));
		expect(best['find-black']).toBe(7);
		expect(topBest(best)).toBe(12);
	});

	it('stuft die Trefferzahl ein', () => {
		expect(coordsLevel(3)).toBe('start');
		expect(coordsLevel(9)).toBe('ok');
		expect(coordsLevel(18)).toBe('good');
		expect(coordsLevel(30)).toBe('great');
	});
});
