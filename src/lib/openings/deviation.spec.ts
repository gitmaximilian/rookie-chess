import { describe, expect, it } from 'vitest';
import type { RepertoireNodeRow } from '#lib/db/db.js';
import { Game } from '#lib/chess/game.js';
import { fenKey, nodeId, type Side } from './keys';
import { groupDeviations, indexNodes, scanGame } from './deviation';

function line(color: Side, ucis: string[]): RepertoireNodeRow[] {
	const g = new Game();
	return ucis.map((u) => {
		const before = g.fen;
		const mover = g.turn;
		const mv = g.play(u)!;
		return {
			id: nodeId(color, before, mv.uci),
			color,
			fen: fenKey(before),
			uci: mv.uci,
			san: mv.san,
			mine: mover === color,
			createdAt: 0
		};
	});
}

// Italienisch: 1.e4 e5 2.Sf3 Sc6 3.Lc4 Lc5 4.c3 Sf6 5.d3
const ITALIAN = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'c2c3', 'g8f6', 'd2d3'];

describe('Abweichungsfinder', () => {
	const idx = indexNodes(line('white', ITALIAN));

	it('eigene Abweichung mit Zugnummer: 4.d3 statt 4.c3', () => {
		const game = [...ITALIAN.slice(0, 6), 'd2d3', 'g8f6'];
		const { deviation } = scanGame(game, 'white', idx);
		expect(deviation).toMatchObject({
			kind: 'mine',
			ply: 6,
			label: '4.',
			played: { san: 'd3' },
			expected: [{ san: 'c3' }]
		});
		expect(deviation!.moves).toEqual(ITALIAN.slice(0, 6));
	});

	it('neue Gegnerantwort: 3…Le7 steht nicht im Repertoire', () => {
		const game = [...ITALIAN.slice(0, 5), 'f8e7', 'd2d4'];
		const { deviation } = scanGame(game, 'white', idx);
		expect(deviation).toMatchObject({
			kind: 'theirs',
			ply: 5,
			label: '3…',
			played: { san: 'Be7' }
		});
	});

	it('Repertoire zu Ende ist keine Abweichung', () => {
		const game = [...ITALIAN, 'd7d6', 'e1g1'];
		expect(scanGame(game, 'white', idx).deviation).toBeNull();
	});

	it('Partie mit der anderen Farbe oder anderem Start wird nicht verglichen', () => {
		expect(scanGame(['d2d4'], 'black', idx).deviation).toBeNull();
		expect(scanGame(['e2e4'], 'white', idx, '8/8/8/8/8/8/8/K6k w - - 0 1').deviation).toBeNull();
	});

	it('Schwarz: Abweichung bei 1…e5 statt 1…c6 (Caro-Kann)', () => {
		const black = indexNodes(line('black', ['e2e4', 'c7c6', 'd2d4', 'd7d5']));
		const { deviation } = scanGame(['e2e4', 'e7e5'], 'black', black);
		expect(deviation).toMatchObject({ kind: 'mine', label: '1…', played: { san: 'e5' } });
	});

	it('Rochade als e1h1 wird erkannt (andere Quellen)', () => {
		const ucis = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'e1g1'];
		const i2 = indexNodes(line('white', ucis));
		expect(scanGame([...ucis.slice(0, 6), 'e1h1'], 'white', i2).deviation).toBeNull();
	});

	it('mehrere Partien bündeln: „in 2 von 3 Partien bei Zug 4“', () => {
		const dev = [...ITALIAN.slice(0, 6), 'd2d3'];
		const groups = groupDeviations(
			[
				{ id: 1, date: 1, moves: dev, myColor: 'white' },
				{ id: 2, date: 2, moves: dev, myColor: 'white' },
				{ id: 3, date: 3, moves: ITALIAN, myColor: 'white' },
				{ id: 4, date: 4, moves: [...ITALIAN.slice(0, 5), 'f8e7'], myColor: 'white' }
			],
			idx
		);
		expect(groups[0]).toMatchObject({ count: 2, reached: 3, gameId: 2 });
		expect(groups[0].deviation.label).toBe('4.');
		expect(groups[1].deviation.kind).toBe('theirs');
	});
});
