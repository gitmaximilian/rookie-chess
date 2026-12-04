import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '#lib/db/db.js';
import { fenKey } from './keys';
import { Game } from '#lib/chess/game.js';
import {
	STARTERS,
	addLine,
	addStarter,
	hasStarter,
	movesAt,
	removeNode,
	removeNodeUndoable,
	restoreRemoved,
	setComment,
	variantTree,
	repertoireStats,
	afterFen
} from './repertoire';

beforeEach(async () => {
	await db.repertoire.clear();
	await db.reviewCards.clear();
});

describe('Repertoire', () => {
	it('alle Start-Repertoires sind legal', () => {
		for (const s of STARTERS)
			for (const line of s.lines) expect(() => Game.fromUciMoves(line)).not.toThrow();
	});

	it('legt Züge an, eigene bekommen fällige Karten', async () => {
		const n = await addLine('white', ['e2e4', 'e7e5', 'g1f3']);
		expect(n).toBe(2);
		const at = await movesAt('white', new Game().fen);
		expect(at).toHaveLength(1);
		expect(at[0]).toMatchObject({ san: 'e4', mine: true });
		expect((await repertoireStats('white')).due).toBe(2);
	});

	it('doppelte Züge werden nicht doppelt angelegt', async () => {
		await addLine('white', ['e2e4', 'e7e5']);
		expect(await addLine('white', ['e2e4', 'c7c5'])).toBe(0);
		expect(await db.repertoire.count()).toBe(3);
	});

	it('Start-Repertoire hinzufügen und erkennen', async () => {
		const italian = STARTERS.find((s) => s.id === 'italian')!;
		expect(await hasStarter(italian)).toBe(false);
		await addStarter(italian);
		expect(await hasStarter(italian)).toBe(true);
	});

	it('Zug entfernen entfernt die Fortsetzung', async () => {
		await addLine('black', ['e2e4', 'c7c6', 'd2d4', 'd7d5']);
		await addLine('black', ['d2d4', 'd7d5']);
		const [e4] = await movesAt('black', new Game().fen).then((r) =>
			r.filter((x) => x.uci === 'e2e4')
		);
		await removeNode(e4);
		const left = await db.repertoire.toArray();
		expect(left.map((r) => r.san).sort()).toEqual(['d4', 'd5']);
		expect(afterFen(left.find((r) => r.san === 'd4')!)).toContain(' b ');
	});
});

describe('Löschen mit Rückgängig', () => {
	it('entfernt mit Fortsetzung und stellt alles wieder her, auch ohne Löschmarke', async () => {
		await addLine('white', ['e2e4', 'e7e5', 'g1f3']);
		const [e4] = await movesAt('white', new Game().fen);
		const removed = await removeNodeUndoable(e4);
		expect(removed.nodes).toHaveLength(3);
		expect(removed.cards).toHaveLength(2);
		expect(await db.repertoire.count()).toBe(0);
		await restoreRemoved(removed);
		expect(await db.repertoire.count()).toBe(3);
		expect(await db.reviewCards.count()).toBe(2);
		const tomb = (await db.settings.get('tombstones'))?.value as {
			repertoire?: Record<string, number>;
		};
		for (const n of removed.nodes) expect(tomb.repertoire?.[n.id]).toBeUndefined();
	});

	it('Notiz zu einem Zug', async () => {
		await addLine('white', ['e2e4']);
		const [e4] = await movesAt('white', new Game().fen);
		await setComment(e4.id, '  Zentrum!  ');
		expect((await db.repertoire.get(e4.id))?.comment).toBe('Zentrum!');
		await setComment(e4.id, '');
		expect((await db.repertoire.get(e4.id))?.comment).toBeUndefined();
	});
});

describe('Variantenbaum', () => {
	it('gerade Strecken in einer Zeile, Abzweige eingerückt', async () => {
		await addLine('white', ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4']);
		await addLine('white', ['e2e4', 'c7c5', 'g1f3']);
		const nodes = await db.repertoire.toArray();
		const rows = variantTree(nodes, fenKey(new Game().fen));
		const flat = rows.map((r) => [r.moves.map((m) => m.san).join(' '), r.depth, r.at]);
		expect(flat[0]).toEqual(['e4', 0, 0]);
		expect(flat.slice(1)).toEqual(
			expect.arrayContaining([
				['e5 Nf3 Nc6 Bc4', 1, 1],
				['c5 Nf3', 1, 1]
			])
		);
		expect(rows.find((r) => r.moves[0].san === 'c5')?.ucis).toEqual(['e2e4', 'c7c5', 'g1f3']);
	});
});

describe('Eröffnungsnamen', () => {
	it('englisch gespeichert, deutsch übersetzt', async () => {
		const { translateOpening } = await import('#lib/data/openingNamesDe.js');
		expect(translateOpening('Sicilian Defense: Najdorf Variation')).toBe(
			'Sizilianische Verteidigung: Najdorf Variation'
		);
		expect(translateOpening('Some Unknown Opening')).toBe('Some Unknown Opening');
	});
});

describe('Eröffnungsbuch', () => {
	it('wichtige Züge zuerst', async () => {
		const { readFileSync } = await import('node:fs');
		const { setOpeningsForTest, continuations } = await import('#lib/data/openings.js');
		setOpeningsForTest(JSON.parse(readFileSync('static/openings.json', 'utf8')));
		const first = continuations([])
			.slice(0, 3)
			.map((c) => c.uci);
		expect(first).toContain('e2e4');
		expect(first).toContain('d2d4');
		const vsE4 = continuations(['e2e4'])
			.slice(0, 4)
			.map((c) => c.uci);
		expect(vsE4).toContain('c7c5');
		expect(vsE4).toContain('e7e5');
	});
});
