/**
 * „Heute“ im Eröffnungs-Hub: genau ein nächster Schritt. Fällige Wiederholungen zuerst
 * (Vergessen bremsen ist mehr wert als Neues), dann das nächste Häppchen eines begonnenen
 * Kurses, sonst eine Empfehlung passend zur Spielstärke.
 */
import type { Course } from './courses.js';
import type { Chunk, LinePlan } from './chunks.js';
import type { Cards, CourseState } from './learn.js';
import { coursePlan } from './chunks.js';
import { cardId } from './keys.js';

export type Today =
	| { kind: 'review'; n: number; minutes: number }
	| { kind: 'next'; course: Course; line: LinePlan; chunk: Chunk }
	| { kind: 'start'; course: Course }
	| { kind: 'done' };

/** grobe Dauer: etwa 20 Sekunden je Karte, höchstens eine Sitzung (10 Karten) */
export function reviewMinutes(n: number): number {
	return Math.max(1, Math.ceil(Math.min(n, 10) * 0.3));
}

export type Group = 'white' | 'e4' | 'd4';

export function groupOf(c: Course): Group {
	return c.color === 'white' ? 'white' : c.group;
}

/**
 * Empfehlung für einen neuen Kurs: zuerst eine Weiß-Eröffnung, dann gegen 1.e4, dann gegen 1.d4 –
 * in der ersten Gruppe ohne begonnenen Kurs der anspruchsvollste, der noch zur Stufe passt.
 */
export function recommendCourse(states: CourseState[], level: 1 | 2 | 3): Course | null {
	const started = (s: CourseState) => s.progress > 0;
	for (const g of ['white', 'e4', 'd4'] as Group[]) {
		const inGroup = states.filter((s) => groupOf(s.course) === g);
		if (inGroup.some(started)) continue;
		const fit = inGroup
			.filter((s) => s.course.level <= level)
			.sort((a, b) => b.course.level - a.course.level);
		const pick = fit[0] ?? [...inGroup].sort((a, b) => a.course.level - b.course.level)[0];
		if (pick) return pick.course;
	}
	return null;
}

/** wann zuletzt in diesem Kurs gelernt oder wiederholt wurde */
export function lastTouched(course: Course, cards: Cards): number {
	let last = 0;
	for (const l of coursePlan(course).lines)
		for (const id of l.nodeIds) {
			const at = cards.get(cardId(id))?.card.last_review;
			if (at) last = Math.max(last, new Date(at).getTime());
		}
	return last;
}

export function pickToday(
	states: CourseState[],
	due: number,
	level: 1 | 2 | 3,
	touched: Record<string, number> = {}
): Today {
	if (due > 0) return { kind: 'review', n: due, minutes: reviewMinutes(due) };
	const open = states
		.filter((s) => s.progress > 0 && s.next)
		.sort((a, b) => (touched[b.course.id] ?? 0) - (touched[a.course.id] ?? 0));
	if (open[0]?.next) return { kind: 'next', course: open[0].course, ...open[0].next };
	const rec = recommendCourse(states, level);
	return rec ? { kind: 'start', course: rec } : { kind: 'done' };
}
