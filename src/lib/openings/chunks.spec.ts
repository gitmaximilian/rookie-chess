import { describe, expect, it } from 'vitest';
import { COURSES, courseById } from './courses';
import { MAX_OWN, chunkPlies, coursePlan, lineOfNode, splitOwn } from './chunks';

describe('Häppchen', () => {
	it('höchstens 5 eigene Züge, gleichmäßig verteilt', () => {
		const sans = Array.from({ length: 30 }, () => 'a3');
		const own = (n: number) => Array.from({ length: n }, (_, i) => i * 2);
		expect(splitOwn(own(4), sans).map((g) => g.length)).toEqual([4]);
		expect(splitOwn(own(6), sans).map((g) => g.length)).toEqual([3, 3]);
		expect(splitOwn(own(8), sans).map((g) => g.length)).toEqual([4, 4]);
		const eleven = splitOwn(own(11), sans).map((g) => g.length);
		expect(eleven).toHaveLength(3);
		expect(Math.max(...eleven) - Math.min(...eleven)).toBeLessThanOrEqual(1);
		expect(eleven.reduce((a, b) => a + b)).toBe(11);
		expect(splitOwn([], sans)).toEqual([]);
	});

	it('Grenze lieber nach der Rochade als vor einem Schlagabtausch', () => {
		// eigene Züge auf geraden Halbzügen; nach Halbzug 6 (Rochade) ist die natürliche Grenze
		const sans = [
			'e4',
			'e5',
			'Nf3',
			'Nc6',
			'Bc4',
			'Bc5',
			'O-O',
			'Nf6',
			'd3',
			'd6',
			'c3',
			'a6',
			'a4',
			'h6'
		];
		const groups = splitOwn([0, 2, 4, 6, 8, 10, 12], sans);
		expect(groups[0].at(-1)).toBe(6);
		// vor einem gegnerischen Schlagzug wird nicht geteilt
		const sans2 = [
			'e4',
			'e5',
			'd4',
			'exd4',
			'Qxd4',
			'Nc6',
			'Qe3',
			'Nf6',
			'Nc3',
			'Bb4',
			'Bd2',
			'O-O'
		];
		const g2 = splitOwn([0, 2, 4, 6, 8, 10], sans2);
		expect(g2[0].at(-1)).not.toBe(2);
	});

	it('Häppchen schließen lückenlos aneinander an und enden mit einem eigenen Zug', () => {
		const sans = Array.from({ length: 15 }, () => 'a3');
		const ch = chunkPlies(15, sans, 'white');
		expect(ch.map((c) => [c.start, c.end])).toEqual([
			[0, 7],
			[7, 15]
		]);
		for (const c of ch) expect(c.own.length).toBeLessThanOrEqual(MAX_OWN);
	});

	it('jede Kursvariante: Häppchen ≤ 5 eigene Züge, Schwarz fragt nur schwarze Züge ab', () => {
		for (const c of COURSES) {
			const plan = coursePlan(c);
			for (const l of plan.lines) {
				expect(l.chunks.length, `${c.id}/${l.id}`).toBeGreaterThan(0);
				for (const ch of l.chunks) {
					expect(ch.own.length).toBeLessThanOrEqual(MAX_OWN);
					expect(ch.own.length).toBeGreaterThan(0);
					for (const p of ch.own) expect(p % 2).toBe(c.color === 'white' ? 0 : 1);
				}
				expect(l.chunks.at(-1)!.end).toBe(l.ucis.length);
			}
		}
	});

	it('spätere Varianten lehren nur das Neue', () => {
		const it = coursePlan(courseById('italian')!);
		expect(it.lines[0].from).toBe(0);
		// Zweispringerspiel weicht mit 3…Sf6 (Halbzug 5) ab – die Züge davor kennt man schon
		const tk = it.lines.find((l) => l.id === 'two-knights')!;
		expect(tk.from).toBe(5);
		expect(tk.chunks[0].own[0]).toBe(6);
	});

	it('Fallen: „stellen“ wird geübt, „vermeiden“ nur gezeigt', () => {
		const it = coursePlan(courseById('italian')!);
		const set = it.traps.find((t) => t.trap!.kind === 'set')!;
		const avoid = it.traps.find((t) => t.trap!.kind === 'avoid')!;
		expect(set.chunks.flatMap((c) => c.own).length).toBeGreaterThan(0);
		expect(avoid.chunks).toHaveLength(1);
		expect(avoid.chunks[0].own).toEqual([]);
	});

	it('Knoten finden ihre Variante', () => {
		const it = coursePlan(courseById('italian')!);
		const l = it.lines[0];
		expect(lineOfNode(l.nodeIds[6])).toEqual({ courseId: 'italian', lineId: l.id, ply: 6 });
		expect(lineOfNode('white:nope:e2e4')).toBeNull();
	});
});
