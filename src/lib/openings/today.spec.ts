import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '#lib/db/db.js';
import { COURSES, courseById } from './courses';
import { coursePlan } from './chunks';
import { courseState, loadCards, recordChunk } from './learn';
import { lastTouched, pickToday, recommendCourse, reviewMinutes } from './today';

beforeEach(async () => {
	await db.repertoire.clear();
	await db.reviewCards.clear();
	await db.settings.clear();
});

async function states() {
	const cards = await loadCards();
	return { cards, all: COURSES.map((c) => courseState(c, cards)) };
}

describe('Heute', () => {
	it('neu: Empfehlung nach Stufe, zuerst Weiß', async () => {
		const { all } = await states();
		expect(pickToday(all, 0, 1)).toMatchObject({ kind: 'start', course: { id: 'italian' } });
		const rec = recommendCourse(all, 3)!;
		expect(rec.color).toBe('white');
		expect(rec.level).toBe(
			Math.max(...COURSES.filter((c) => c.color === 'white').map((c) => c.level))
		);
	});

	it('fällige Wiederholungen gehen vor, mit Minuten', async () => {
		const { all } = await states();
		expect(pickToday(all, 14, 1)).toEqual({ kind: 'review', n: 14, minutes: reviewMinutes(14) });
		expect(reviewMinutes(1)).toBe(1);
		expect(reviewMinutes(40)).toBe(3);
	});

	it('begonnener Kurs: nächstes Häppchen; Empfehlung springt zur nächsten Gruppe', async () => {
		const italian = courseById('italian')!;
		const line = coursePlan(italian).lines[0];
		await recordChunk(line, line.chunks[0], {});
		const { all, cards } = await states();
		const today = pickToday(all, 0, 1, { italian: lastTouched(italian, cards) });
		expect(today).toMatchObject({ kind: 'next', course: { id: 'italian' } });
		if (today.kind === 'next') expect(today.chunk.index).toBe(1);
		expect(lastTouched(italian, cards)).toBeGreaterThan(0);
		expect(recommendCourse(all, 1)).toMatchObject({ color: 'black', group: 'e4' });
	});
});
