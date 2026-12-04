import { describe, expect, it } from 'vitest';
import { knightMoves, makeTask, pawnAttacks, shortest, stars, taskFen } from './knight.js';

/** deterministischer Zufall */
function seeded(seed: number) {
	return () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
}

describe('Springer-Weg', () => {
	it('kennt die kürzesten Springerwege', () => {
		expect(shortest('b1', 'c3')).toBe(1);
		expect(shortest('a1', 'b2')).toBe(4);
		expect(shortest('a1', 'h8')).toBe(6);
		expect(shortest('e4', 'e4')).toBe(0);
	});

	it('schwarze Bauern greifen schräg nach unten an', () => {
		expect([...pawnAttacks(['d5'])].sort()).toEqual(['c4', 'e4']);
		expect([...pawnAttacks(['a7'])]).toEqual(['b6']);
	});

	it('meidet angegriffene Felder und Bauernfelder', () => {
		const moves = knightMoves('d2', ['d5']);
		expect(moves).not.toContain('c4');
		expect(moves).not.toContain('e4');
		expect(moves).toContain('b3');
	});

	it('Hindernisse verlängern den Weg', () => {
		expect(shortest('b1', 'c3')).toBe(1);
		// c3 selbst angegriffen → unerreichbar
		expect(shortest('b1', 'c3', ['d4'])).toBeNull();
	});

	it('erzeugt lösbare Aufgaben mit passender Länge', () => {
		const rng = seeded(7);
		for (let level = 0; level < 10; level++) {
			const task = makeTask(level, rng);
			expect(shortest(task.start, task.target, task.pawns)).toBe(task.best);
			expect(pawnAttacks(task.pawns).has(task.start)).toBe(false);
			expect(pawnAttacks(task.pawns).has(task.target)).toBe(false);
			if (level < 2) expect(task.pawns).toHaveLength(0);
		}
	});

	it('baut eine FEN mit Springer und Bauern', () => {
		expect(taskFen('b1', ['d5'])).toBe('8/8/8/3p4/8/8/8/1N6 w - - 0 1');
	});

	it('Sterne nach Umweg', () => {
		expect(stars(3, 3)).toBe(3);
		expect(stars(4, 3)).toBe(2);
		expect(stars(6, 3)).toBe(1);
	});
});
