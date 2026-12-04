import { describe, expect, it } from 'vitest';
import { COURSES, courseById } from './courses';
import { coursePlan } from './chunks';
import { notePool, whyQuestion } from './why';

describe('Warum-Frage', () => {
	it('richtige Kursnotiz plus zwei andere Notizen desselben Kurses, fest gemischt', () => {
		const plan = coursePlan(courseById('italian')!);
		const line = plan.lines[0];
		const q = whyQuestion(line, line.chunks[0], notePool(plan))!;
		expect(q).not.toBeNull();
		expect(line.chunks[0].own).toContain(q.ply);
		expect(q.options).toHaveLength(3);
		expect(q.options[q.correct]).toBe(line.notes[q.ply]);
		expect(new Set(q.options.map((o) => o.en)).size).toBe(3);
		// gleiche Eingabe, gleiche Frage
		expect(whyQuestion(line, line.chunks[0], notePool(plan))).toEqual(q);
	});

	it('Falle vermeiden: gefragt wird nach dem Fehler', () => {
		const plan = coursePlan(courseById('italian')!);
		const trap = plan.traps.find((t) => t.trap!.kind === 'avoid')!;
		const q = whyQuestion(trap, trap.chunks[0], notePool(plan))!;
		expect(q.ply).toBe(trap.trap!.mistake);
	});

	it('jedes Häppchen jedes Kurses: Frage oder bewusst keine (ohne Notiz)', () => {
		for (const c of COURSES) {
			const plan = coursePlan(c);
			const pool = notePool(plan);
			for (const l of plan.lines)
				for (const ch of l.chunks) {
					const q = whyQuestion(l, ch, pool);
					if (ch.own.some((p) => l.notes[p])) expect(q, `${c.id}/${l.id}`).not.toBeNull();
					else expect(q).toBeNull();
				}
		}
	});
});
