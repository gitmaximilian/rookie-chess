/**
 * Lernstand der Eröffnungen in der Datenbank: Häppchen bewerten, alte Daten übernehmen,
 * Wiederholung laden. Die Regeln selbst stehen in chunks/status/queue (reine Logik, getestet).
 */
import { createEmptyCard } from 'ts-fsrs';
import { db, getSetting, setSetting, type ReviewCardRow } from '#lib/db/db.js';
import { review, schedule, DAY_KINDS, type Recall } from '#lib/training/srs.js';
import { COURSES, courseById, type Course } from './courses.js';
import { coursePlan, lineOfNode, type Chunk, type LinePlan } from './chunks.js';
import { addLine } from './repertoire.js';
import { cardId, fenKey, nodeId, type Side } from './keys.js';
import { getCourseProgress, saveLineResult } from './progress.js';
import {
	learned,
	statusOf,
	statusStars,
	strength,
	type RepCardData,
	type Status
} from './status.js';
import { buildQueue, cardFor, pathsFrom, reviewable, type QueueCard } from './queue.js';
import { Game } from '#lib/chess/game.js';

export type Cards = Map<string, ReviewCardRow>;

/** alle Wiederholungskarten des Repertoires */
export async function loadCards(): Promise<Cards> {
	const rows = await db.reviewCards.where('kind').equals('repertoire').toArray();
	return new Map(rows.map((r) => [r.id, r]));
}

/** Karten-IDs der eigenen Züge eines Häppchens */
export function chunkCardIds(plan: LinePlan, chunk: Chunk): string[] {
	return chunk.own.map((p) => cardId(plan.nodeIds[p]));
}

export function lineCardIds(plan: LinePlan): string[] {
	return plan.chunks.flatMap((c) => chunkCardIds(plan, c));
}

export interface ChunkState {
	chunk: Chunk;
	status: Status;
	learned: boolean;
}

export interface LineState {
	plan: LinePlan;
	status: Status;
	chunks: ChunkState[];
	/** alle Häppchen mindestens einmal gelernt */
	complete: boolean;
}

export interface CourseState {
	course: Course;
	lines: LineState[];
	traps: { plan: LinePlan; learned: boolean }[];
	/** Anteil gelernter eigener Züge (0–1) */
	progress: number;
	status: Status;
	/** nächstes offenes Häppchen (null = alles gelernt) */
	next: { line: LinePlan; chunk: Chunk } | null;
	counts: Record<Status, number>;
}

export function courseState(
	course: Course,
	cards: Cards,
	trapsDone: Record<string, number> = {},
	now = Date.now()
): CourseState {
	const plan = coursePlan(course);
	const lines: LineState[] = plan.lines.map((p) => {
		const chunks = p.chunks.map((c) => {
			const ids = chunkCardIds(p, c);
			return { chunk: c, status: statusOf(ids, cards, now), learned: learned(ids, cards) };
		});
		return {
			plan: p,
			status: statusOf(lineCardIds(p), cards, now),
			chunks,
			complete: chunks.every((c) => c.learned)
		};
	});
	const ids = plan.lines.flatMap(lineCardIds);
	const counts = strength(ids, cards, now);
	let next: CourseState['next'] = null;
	for (const l of lines) {
		const open = l.chunks.find((c) => !c.learned);
		if (open) {
			next = { line: l.plan, chunk: open.chunk };
			break;
		}
	}
	return {
		course,
		lines,
		traps: plan.traps.map((t) => ({ plan: t, learned: !!trapsDone[`${course.id}/${t.id}`] })),
		progress: ids.length ? (ids.length - counts.new) / ids.length : 0,
		status: statusOf(ids, cards, now),
		next,
		counts
	};
}

/** Sterne je Variante (aktuelle Festigkeit) – für die Sternübersicht */
export function openingLineStars(cards: Cards, now = Date.now()): Record<string, number> {
	const out: Record<string, number> = {};
	for (const c of COURSES)
		for (const l of courseState(c, cards, {}, now).lines)
			out[`${c.id}/${l.plan.id}`] = statusStars(l.status, l.complete);
	return out;
}

const TRAPS_KEY = 'trapsLearned';

export function getTrapsLearned(): Promise<Record<string, number>> {
	return getSetting<Record<string, number>>(TRAPS_KEY, {});
}

export async function recordTrap(courseId: string, trapId: string): Promise<void> {
	const cur = await getTrapsLearned();
	await setSetting(TRAPS_KEY, { ...cur, [`${courseId}/${trapId}`]: Date.now() });
}

async function reviewRep(id: string, recall: Recall, at?: Date): Promise<ReviewCardRow> {
	const existing = await db.reviewCards.get(cardId(id));
	const data: RepCardData = {
		...(existing?.data as RepCardData | undefined),
		nodeId: id,
		last: recall
	};
	if (!at) return review(cardId(id), 'repertoire', recall, data);
	const card = schedule(existing?.card ?? null, recall, at, DAY_KINDS.has('repertoire'));
	const row: ReviewCardRow = {
		id: cardId(id),
		kind: 'repertoire',
		card,
		due: card.due.getTime(),
		data
	};
	await db.reviewCards.put(row);
	return row;
}

/**
 * Häppchen gelernt: Züge ins Repertoire übernehmen und die eigenen Züge erstmals bewerten.
 * Ist damit die ganze Variante gelernt, wird auch der alte Kursfortschritt geschrieben –
 * Tagesplan und ältere Geräte lesen ihn weiter.
 */
export async function recordChunk(
	plan: LinePlan,
	chunk: Chunk,
	grades: Record<number, Recall>
): Promise<void> {
	await addLine(plan.color, plan.ucis.slice(0, chunk.end), undefined, false);
	for (const p of chunk.own) await reviewRep(plan.nodeIds[p], grades[p] ?? 'good');
	const cards = await loadCards();
	const ids = lineCardIds(plan);
	if (learned(ids, cards)) {
		const firstTry = ids.filter(
			(id) => (cards.get(id)?.data as RepCardData | undefined)?.last !== 'again'
		).length;
		await saveLineResult(plan.courseId, plan.id, {
			firstTry,
			total: ids.length,
			date: Date.now()
		});
	}
}

/**
 * Alte Daten übernehmen (bis 0.15): „gelernt“ hieß dort einmal durchgespielt, die Karten blieben neu.
 * Jede gelernte Variante bekommt eine erste Bewertung zum damaligen Datum – so landet sie in der
 * Wiederholung statt wieder als „neu“. Wiederholbar ohne Wirkung; courseProgress bleibt unverändert.
 */
export async function migrateLegacy(): Promise<number> {
	const progress = await getCourseProgress();
	let n = 0;
	for (const [courseId, lines] of Object.entries(progress)) {
		const course = courseById(courseId);
		if (!course) continue;
		const plan = coursePlan(course);
		for (const [lineId, res] of Object.entries(lines ?? {})) {
			const lp = plan.lines.find((l) => l.id === lineId);
			if (!lp) continue;
			await addLine(lp.color, lp.ucis, undefined, false);
			const at = new Date(Math.min(res?.date || Date.now(), Date.now()));
			for (let p = 0; p < lp.ucis.length; p++) {
				if (lp.color === 'white' ? p % 2 : p % 2 === 0) continue;
				const row = await db.reviewCards.get(cardId(lp.nodeIds[p]));
				if ((row?.card?.reps ?? 0) > 0) continue;
				await reviewRep(lp.nodeIds[p], 'good', at);
				n++;
			}
		}
	}
	// Übrige nie geübte Karten stammen aus dem Editor oder „Stelle üben“ – sie bleiben
	// wiederholbar, auch wenn der Zug zufällig in einem Kurs steht (sonst verschwänden sie)
	const open = await db.reviewCards
		.where('id')
		.startsWith('rep:')
		.filter((r) => r.card.reps === 0 && !reviewable(r))
		.toArray();
	for (const r of open)
		await db.reviewCards.put({ ...r, data: { ...(r.data as RepCardData), editor: true } });
	return n + open.length;
}

/** fällige Wiederholungen (dieselbe Zahl wie im Tagesplan) */
export async function countRepertoireDue(now = Date.now()): Promise<number> {
	return db.reviewCards
		.where('due')
		.belowOrEqual(now)
		.filter((r) => reviewable(r))
		.count();
}

/** nächste Fälligkeit nach jetzt (für „Nächste Wiederholung: morgen“) */
export async function nextRepertoireDue(now = Date.now()): Promise<number | null> {
	const row = await db.reviewCards
		.where('due')
		.above(now)
		.filter((r) => reviewable(r))
		.first();
	return row?.due ?? null;
}

/** Wiederholung laden: fällige Karten mit Kontext, gemischt, höchstens 10 */
export async function loadReviewQueue(
	opts: { only?: string[]; label?: (ucis: string[]) => string } = {}
): Promise<QueueCard[]> {
	const now = Date.now();
	const due = opts.only
		? ((await db.reviewCards.bulkGet(opts.only)).filter(Boolean) as ReviewCardRow[])
		: await db.reviewCards
				.where('due')
				.belowOrEqual(now)
				.filter((r) => reviewable(r))
				.toArray();
	if (!due.length) return [];
	const nodes = await db.repertoire.toArray();
	const byId = new Map(nodes.map((n) => [n.id, n]));
	const paths = {
		white: pathsFrom(nodes.filter((n) => n.color === 'white')),
		black: pathsFrom(nodes.filter((n) => n.color === 'black'))
	};
	const cards: QueueCard[] = [];
	for (const row of due) {
		const id = (row.data as RepCardData | undefined)?.nodeId ?? row.id.slice(4);
		const node = byId.get(id);
		if (!node) continue;
		const c = cardFor(row, node, paths[node.color]);
		if (!c.lineId && opts.label) c.label = opts.label([...c.context]);
		cards.push(c);
	}
	return buildQueue(cards);
}

/** Wiederholung bewerten */
export async function recordReview(card: QueueCard, recall: Recall): Promise<ReviewCardRow> {
	return reviewRep(card.nodeId, recall);
}

/** eigene Repertoire-Züge in einer Stellung (für „auch in deinem Repertoire“) */
export async function ownMovesAt(color: Side, fen: string): Promise<string[]> {
	const k = fenKey(fen);
	return (await db.repertoire.where('fen').equals(k).toArray())
		.filter((n) => n.color === color && n.mine)
		.map((n) => n.uci);
}

/** „Stelle üben“: Karte sofort fällig machen (legt sie bei Bedarf an) */
export async function makeDue(id: string): Promise<string> {
	const cid = cardId(id);
	const row = await db.reviewCards.get(cid);
	const now = Date.now();
	if (row) await db.reviewCards.put({ ...row, due: now });
	else
		await db.reviewCards.put({
			id: cid,
			kind: 'repertoire',
			card: createEmptyCard(new Date(now)),
			due: now,
			data: { nodeId: id } satisfies RepCardData
		});
	return cid;
}

/**
 * „Antwort ergänzen“: neuer Gegnerzug aus einer Partie + eigene Antwort (Stockfish, Tiefe 12)
 * ins Repertoire. Die Antwort trägt den Vermerk „von Stockfish vorgeschlagen“.
 */
export async function addReply(
	color: Side,
	moves: string[],
	reply: string,
	note = ''
): Promise<{ nodeId: string; san: string } | null> {
	const g = Game.fromUciMoves(moves);
	const before = g.fen;
	const mv = g.play(reply);
	if (!mv) return null;
	await addLine(color, [...moves, reply], undefined, false);
	const id = nodeId(color, before, mv.uci);
	const node = await db.repertoire.get(id);
	// Herkunft als Notiz – im Editor sichtbar und änderbar
	if (node && note && !node.comment) await db.repertoire.put({ ...node, comment: note });
	await db.reviewCards.put({
		id: cardId(id),
		kind: 'repertoire',
		card: createEmptyCard(new Date()),
		due: Date.now(),
		data: { nodeId: id, engine: true } satisfies RepCardData
	});
	return { nodeId: id, san: mv.san };
}

export interface RepGroup {
	key: 'white' | 'e4' | 'd4';
	color: Side;
	courses: Course[];
	counts: Record<Status, number>;
	total: number;
}

/** „Mein Repertoire“: Weiß, Schwarz gegen 1.e4, Schwarz gegen 1.d4 – mit Festigkeit */
export async function repertoireGroups(cards?: Cards, now = Date.now()): Promise<RepGroup[]> {
	const all = cards ?? (await loadCards());
	const nodes = await db.repertoire.filter((n) => n.mine).toArray();
	const blackPaths = pathsFrom(
		(await db.repertoire.filter((n) => n.color === 'black').toArray()) ?? []
	);
	const groups: RepGroup[] = (['white', 'e4', 'd4'] as const).map((key) => ({
		key,
		color: key === 'white' ? 'white' : 'black',
		courses: [],
		counts: { new: 0, learning: 0, solid: 0, shaky: 0 },
		total: 0
	}));
	const ids: Record<string, string[]> = { white: [], e4: [], d4: [] };
	for (const n of nodes) {
		let key: 'white' | 'e4' | 'd4' = 'white';
		if (n.color === 'black') {
			const ref = lineOfNode(n.id);
			const course = ref ? courseById(ref.courseId) : null;
			const first = course
				? course.group
				: blackPaths.get(n.fen)?.[0]?.uci === 'e2e4'
					? 'e4'
					: 'd4';
			key = first === 'e4' ? 'e4' : 'd4';
		}
		ids[key].push(cardId(n.id));
	}
	for (const g of groups) {
		g.counts = strength(ids[g.key], all, now);
		g.total = ids[g.key].length;
		g.courses = COURSES.filter(
			(c) =>
				(g.key === 'white' ? c.color === 'white' : c.color === 'black' && c.group === g.key) &&
				// begonnen = mindestens ein Häppchen gelernt (gemeinsame Anfangszüge allein zählen nicht)
				courseState(c, all, {}, now).lines.some((l) => l.chunks.some((ch) => ch.learned))
		);
	}
	return groups;
}
