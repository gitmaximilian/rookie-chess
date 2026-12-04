import { describe, expect, it } from 'vitest';
import { createEmptyCard } from 'ts-fsrs';
import type { ReviewCardRow } from '#lib/db/db.js';
import { schedule, type Recall } from '#lib/training/srs.js';
import { cardStatus, combine, statusOf, statusStars, strength } from './status';

const DAY = 86_400_000;
const T0 = new Date('2026-12-01T10:00:00Z').getTime();

/** Karte nach einer Folge von Bewertungen, jeweils zum Fälligkeitstermin */
function cardAfter(recalls: Recall[], start = T0): ReviewCardRow {
	let card = createEmptyCard(new Date(start));
	let at = start;
	for (const r of recalls) {
		card = schedule(card, r, new Date(at), true);
		at = card.due.getTime();
	}
	return {
		id: 'rep:x',
		kind: 'repertoire',
		card,
		due: card.due.getTime(),
		data: { nodeId: 'x', last: recalls.at(-1) }
	};
}

describe('Status aus FSRS', () => {
	it('ohne Abfrage: neu', () => {
		expect(cardStatus(undefined)).toBe('new');
		expect(cardStatus({ id: 'a', kind: 'repertoire', card: createEmptyCard(), due: T0 }, T0)).toBe(
			'new'
		);
	});

	it('frisch gelernt: im Lernen, nach mehreren guten Abfragen: sitzt', () => {
		const one = cardAfter(['good']);
		expect(cardStatus(one, T0 + DAY)).toBe('learning');
		const many = cardAfter(['good', 'good', 'good']);
		expect(many.card.scheduled_days).toBeGreaterThanOrEqual(7);
		const lastReview = new Date(many.card.last_review!).getTime();
		expect(cardStatus(many, lastReview + DAY)).toBe('solid');
	});

	it('„sitzt“ fällt nach Überfälligkeit auf „wackelig“ zurück', () => {
		const many = cardAfter(['good', 'good', 'good']);
		expect(cardStatus(many, many.due - DAY)).toBe('solid');
		expect(cardStatus(many, many.due + 1)).toBe('shaky');
	});

	it('„sitzt“ fällt nach einem Fehler auf „wackelig“ zurück', () => {
		const lapse = cardAfter(['good', 'good', 'good', 'again']);
		const lastReview = new Date(lapse.card.last_review!).getTime();
		expect(cardStatus(lapse, lastReview + 1000)).toBe('shaky');
		// danach wieder richtig: nicht mehr wackelig
		const back = cardAfter(['good', 'good', 'good', 'again', 'good']);
		expect(cardStatus(back, new Date(back.card.last_review!).getTime() + 1000)).not.toBe('shaky');
	});

	it('lange liegen gelassen: wackelig, auch mit kurzem Abstand', () => {
		const one = cardAfter(['good']);
		expect(cardStatus(one, one.due + 3 * DAY)).toBe('shaky');
	});

	it('Gesamtstatus einer Variante', () => {
		expect(combine([])).toBe('new');
		expect(combine(['new', 'new'])).toBe('new');
		expect(combine(['solid', 'new'])).toBe('learning');
		expect(combine(['solid', 'solid'])).toBe('solid');
		expect(combine(['solid', 'shaky', 'learning'])).toBe('shaky');
		const cards = new Map([['rep:x', cardAfter(['good'])]]);
		expect(statusOf(['rep:x', 'rep:y'], cards, T0)).toBe('learning');
		expect(strength(['rep:x', 'rep:y'], cards, T0)).toEqual({
			new: 1,
			learning: 1,
			solid: 0,
			shaky: 0
		});
	});

	it('Sterne zeigen die aktuelle Festigkeit', () => {
		expect(statusStars('new', false)).toBe(0);
		expect(statusStars('learning', false)).toBe(1);
		expect(statusStars('learning', true)).toBe(2);
		expect(statusStars('solid', true)).toBe(3);
		expect(statusStars('shaky', true)).toBe(1);
	});
});
