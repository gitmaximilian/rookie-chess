import { describe, expect, it } from 'vitest';
import { createEmptyCard } from 'ts-fsrs';
import type { RepertoireNodeRow, ReviewCardRow } from '#lib/db/db.js';
import { Game } from '#lib/chess/game.js';
import { courseById } from './courses';
import { coursePlan } from './chunks';
import { cardId, fenKey, nodeId } from './keys';
import {
	SESSION_MAX,
	buildQueue,
	cardFor,
	gradeFor,
	judge,
	pathsFrom,
	reviewable,
	summarize,
	type QueueCard
} from './queue';

function nodesOf(color: 'white' | 'black', ucis: string[]): RepertoireNodeRow[] {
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

const row = (id: string, reps = 1, due = 0): ReviewCardRow => ({
	id: cardId(id),
	kind: 'repertoire',
	card: { ...createEmptyCard(), reps },
	due,
	data: { nodeId: id }
});

const q = (over: Partial<QueueCard>): QueueCard => ({
	cardId: 'c',
	nodeId: 'n',
	color: 'white',
	contextFen: '',
	context: [],
	fen: '',
	uci: 'e2e4',
	san: 'e4',
	ply: 0,
	courseId: null,
	lineId: null,
	label: '',
	due: 0,
	...over
});

describe('Automatische Bewertung', () => {
	it('zügig richtig = good, langsam oder mit Hilfe = hard, falsch = again', () => {
		expect(gradeFor({ correct: true, ms: 3000 })).toBe('good');
		expect(gradeFor({ correct: true, ms: 12_000 })).toBe('hard');
		expect(gradeFor({ correct: true, ms: 2000, helped: true })).toBe('hard');
		expect(gradeFor({ correct: false, ms: 1000 })).toBe('again');
	});
});

describe('Wiederholungs-Warteschlange', () => {
	it('höchstens 10 Karten, gemischt über Varianten, je Variante in Zugreihenfolge', () => {
		const cards: QueueCard[] = [];
		for (const line of ['a', 'b', 'c'])
			for (let p = 0; p < 6; p++)
				cards.push(q({ cardId: `${line}${p}`, courseId: 'k', lineId: line, ply: p * 2, due: p }));
		const out = buildQueue(cards);
		expect(out).toHaveLength(SESSION_MAX);
		// nie zweimal dieselbe Variante direkt hintereinander, solange es andere gibt
		for (let i = 1; i < 9; i++) expect(out[i].lineId).not.toBe(out[i - 1].lineId);
		const a = out.filter((c) => c.lineId === 'a').map((c) => c.ply);
		expect(a).toEqual([...a].sort((x, y) => x! - y!));
		expect(new Set(out.map((c) => c.cardId)).size).toBe(out.length);
	});

	it('Kurskarte bringt Variantenname und 2–4 Vorzüge mit', () => {
		const plan = coursePlan(courseById('italian')!).lines[0];
		const nodes = nodesOf('white', plan.ucis);
		const n = nodes[8]; // 5.d3
		const c = cardFor(row(n.id), n, pathsFrom(nodes));
		expect(c.courseId).toBe('italian');
		expect(c.lineId).toBe(plan.id);
		expect(c.context).toHaveLength(4);
		expect(c.context).toEqual(plan.ucis.slice(4, 8));
		const g = new Game(c.contextFen);
		for (const u of c.context) g.play(u);
		expect(fenKey(g.fen)).toBe(n.fen);
	});

	it('eigene Züge ohne Kurs: Weg über das Repertoire, Kontext bis 4 Halbzüge', () => {
		const nodes = nodesOf('black', ['b2b3', 'e7e5', 'c1b2', 'b8c6', 'e2e3', 'd7d5']);
		const paths = pathsFrom(nodes);
		const last = nodes[5];
		const c = cardFor(row(last.id), last, paths, 'Nimzowitsch-Larsen');
		expect(c.lineId).toBeNull();
		expect(c.label).toBe('Nimzowitsch-Larsen');
		expect(c.context).toEqual(['e7e5', 'c1b2', 'b8c6', 'e2e3']);
		expect(c.ply).toBe(5);
	});

	it('Kurskarten zählen erst nach dem Lernen, Editor-Züge sofort', () => {
		const plan = coursePlan(courseById('italian')!).lines[0];
		expect(reviewable(row(plan.nodeIds[0], 0))).toBe(false);
		expect(reviewable(row(plan.nodeIds[0], 1))).toBe(true);
		expect(reviewable(row('white:own-position:a2a3', 0))).toBe(true);
	});

	it('anderer eigener Zug an derselben Stelle ist kein Fehler, aber auch nicht die Antwort', () => {
		const card = q({ uci: 'e2e4' });
		expect(judge(card, 'e2e4', ['e2e4', 'd2d4'])).toBe('correct');
		expect(judge(card, 'd2d4', ['e2e4', 'd2d4'])).toBe('alt');
		expect(judge(card, 'a2a3', ['e2e4', 'd2d4'])).toBe('wrong');
		expect(judge(q({ uci: 'e7e8q' }), 'e7e8', [])).toBe('correct');
	});

	it('Zusammenfassung: richtig, wackelig, nächste Fälligkeit', () => {
		expect(
			summarize(
				[
					{ cardId: 'a', recall: 'good' },
					{ cardId: 'b', recall: 'hard' },
					{ cardId: 'c', recall: 'again' }
				],
				123
			)
		).toEqual({ right: 2, shaky: 1, total: 3, nextDue: 123 });
	});
});
