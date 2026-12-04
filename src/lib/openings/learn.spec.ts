import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, setSetting } from '#lib/db/db.js';
import { mergeSnapshots } from '#lib/sync/merge.js';
import { courseById } from './courses';
import { coursePlan } from './chunks';
import { cardId } from './keys';
import { addLine } from './repertoire';
import {
	addReply,
	chunkCardIds,
	countRepertoireDue,
	courseState,
	loadCards,
	loadReviewQueue,
	makeDue,
	migrateLegacy,
	recordChunk,
	recordReview,
	repertoireGroups
} from './learn';
import { getCourseProgress } from './progress';

const DAY = 86_400_000;
const italian = courseById('italian')!;
const plan = coursePlan(italian);
const piano = plan.lines[0];

beforeEach(async () => {
	await db.repertoire.clear();
	await db.reviewCards.clear();
	await db.settings.clear();
});

describe('Lern-Sitzung speichern', () => {
	it('Häppchen gelernt: Karten bewertet, in Tagen geplant, Rest der Variante bleibt neu', async () => {
		const ch = piano.chunks[0];
		await recordChunk(
			piano,
			ch,
			Object.fromEntries(ch.own.map((p, i) => [p, i === 0 ? 'again' : 'good']))
		);
		const cards = await loadCards();
		for (const id of chunkCardIds(piano, ch)) {
			const c = cards.get(id)!;
			expect(c.card.reps).toBe(1);
			// nicht in Minuten, sondern frühestens morgen
			expect(c.due - Date.now()).toBeGreaterThan(DAY * 0.9);
		}
		// zweites Häppchen hat noch keine Karten → nicht fällig, nicht gelernt
		const st = courseState(italian, cards);
		expect(st.lines[0].chunks[0].learned).toBe(true);
		expect(st.lines[0].chunks[1].learned).toBe(false);
		expect(st.next).toMatchObject({ line: { id: piano.id }, chunk: { index: 1 } });
		expect(st.status).toBe('shaky');
		expect(await countRepertoireDue()).toBe(0);
		// Kursfortschritt (alt) erst, wenn die ganze Variante gelernt ist
		expect((await getCourseProgress()).italian?.[piano.id]).toBeUndefined();
		const ch2 = piano.chunks[1];
		await recordChunk(piano, ch2, {});
		expect((await getCourseProgress()).italian?.[piano.id]).toMatchObject({
			firstTry: piano.chunks.flatMap((c) => c.own).length - 1,
			total: piano.chunks.flatMap((c) => c.own).length
		});
	});

	it('Wiederholung: fällige Karten mit Kontext, Bewertung in Tagen', async () => {
		const ch = piano.chunks[0];
		await recordChunk(piano, ch, {});
		expect(await loadReviewQueue()).toHaveLength(0);
		// eine Karte sofort fällig machen („Stelle üben“)
		const id = piano.nodeIds[ch.own[2]];
		await makeDue(id);
		const queue = await loadReviewQueue();
		expect(queue).toHaveLength(1);
		expect(queue[0]).toMatchObject({ nodeId: id, courseId: 'italian', lineId: piano.id });
		expect(queue[0].context.length).toBeGreaterThanOrEqual(2);
		const r = await recordReview(queue[0], 'again');
		expect(r.due - Date.now()).toBeGreaterThan(DAY * 0.5);
		expect((r.data as { last: string }).last).toBe('again');
	});

	it('Editor-Züge sind sofort wiederholbar', async () => {
		await addLine('black', ['e2e4', 'c7c5']);
		expect(await countRepertoireDue()).toBe(1);
		const q = await loadReviewQueue();
		expect(q[0].san).toBe('c5');
		expect(q[0].context).toEqual(['e2e4']);
	});

	it('Antwort ergänzen: neuer Zug mit Notiz, sofort fällig, mit Kontext', async () => {
		await addLine('white', ['e2e4', 'e7e5', 'g1f3']);
		const r = await addReply('white', ['e2e4', 'e7e5', 'g1f3', 'd7d6'], 'd2d4', 'von Stockfish');
		expect(r?.san).toBe('d4');
		const node = await db.repertoire.get(r!.nodeId);
		expect(node).toMatchObject({ mine: true, comment: 'von Stockfish' });
		const q = await loadReviewQueue();
		expect(q.map((c) => c.san)).toContain('d4');
		expect(q.find((c) => c.san === 'd4')?.context).toEqual(['e2e4', 'e7e5', 'g1f3', 'd7d6']);
	});
});

describe('Übernahme alter Daten (bis 0.15)', () => {
	it('gelernte Varianten werden bewertet, nichts geht verloren, zweimal ausführen schadet nicht', async () => {
		// alter Stand: Variante „gelernt“, Züge mit neuen, sofort fälligen Karten (addLine) …
		await addLine('white', piano.ucis);
		// … und ein selbst angelegter Zug mit schon geübter Karte
		await addLine('white', ['d2d4']);
		const own = await db.reviewCards.get(
			cardId(`white:${'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -'}:d2d4`)
		);
		await db.reviewCards.put({ ...own!, card: { ...own!.card, reps: 3 } });
		const date = Date.now() - 10 * DAY;
		await setSetting('courseProgress', {
			italian: { [piano.id]: { firstTry: 7, total: 8, date } }
		});
		const before = await db.repertoire.count();
		const n = await migrateLegacy();
		expect(n).toBe(8);
		expect(await db.repertoire.count()).toBe(before);
		const cards = await loadCards();
		const st = courseState(italian, cards);
		expect(st.lines[0].complete).toBe(true);
		// damals gelernt, inzwischen fällig → wird wiederholt, nicht neu gelernt
		expect(await countRepertoireDue()).toBeGreaterThan(0);
		expect((await getCourseProgress()).italian[piano.id].firstTry).toBe(7);
		expect(cards.get(own!.id)!.card.reps).toBe(3);
		expect(await migrateLegacy()).toBe(0);
	});

	it('eigene Züge aus 0.15 bleiben wiederholbar, auch wenn sie in einem Kurs stehen', async () => {
		// 1…c6 steht auch im Caro-Kann-Kurs; damals ohne Vermerk angelegt
		await addLine('black', ['e2e4', 'c7c6']);
		const [row] = await db.reviewCards.toArray();
		await db.reviewCards.put({ ...row, data: { nodeId: (row.data as { nodeId: string }).nodeId } });
		expect(await countRepertoireDue()).toBe(0);
		expect(await migrateLegacy()).toBe(1);
		expect(await countRepertoireDue()).toBe(1);
		expect((await loadReviewQueue())[0].san).toBe('c6');
		expect(await migrateLegacy()).toBe(0);
	});
});

describe('Mein Repertoire', () => {
	it('Weiß / gegen 1.e4 / gegen 1.d4 mit Festigkeit', async () => {
		await recordChunk(piano, piano.chunks[0], {});
		const caro = coursePlan(courseById('caro')!).lines[0];
		await recordChunk(caro, caro.chunks[0], {});
		await addLine('black', ['d2d4', 'd7d5']);
		const g = await repertoireGroups();
		const by = Object.fromEntries(g.map((x) => [x.key, x]));
		expect(by.white.courses.map((c) => c.id)).toEqual(['italian']);
		expect(by.white.counts.learning).toBe(piano.chunks[0].own.length);
		expect(by.e4.courses.map((c) => c.id)).toEqual(['caro']);
		expect(by.d4.total).toBe(1);
		expect(by.d4.counts.new).toBe(1);
	});
});

describe('Abgleich', () => {
	it('Bewertung und Vermerk überleben das Zusammenführen zweier Geräte', async () => {
		await recordChunk(piano, piano.chunks[0], {});
		const local = {
			reviewCards: await db.reviewCards.toArray(),
			repertoire: await db.repertoire.toArray()
		};
		const id = chunkCardIds(piano, piano.chunks[0])[0];
		const older = local.reviewCards.map((r) =>
			r.id === id
				? { ...r, card: { ...r.card, reps: 0, last_review: undefined }, data: { nodeId: 'x' } }
				: r
		);
		const m = mergeSnapshots(local, { reviewCards: older, repertoire: [] });
		const merged = (m.reviewCards as typeof local.reviewCards).find((r) => r.id === id)!;
		expect(merged.card.reps).toBe(1);
		expect((merged.data as { last?: string }).last).toBe('good');
		expect(m.repertoire).toHaveLength(local.repertoire.length);
	});
});
