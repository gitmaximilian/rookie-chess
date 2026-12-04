/**
 * Wiederholung: höchstens 10 Karten, gemischt über alle Kurse (verschachteltes Üben, Rohrer & Taylor 2007).
 * Jede Karte bringt ihren Kontext mit – Variantenname und die letzten Züge davor –,
 * damit man sich erinnert statt zu raten.
 */
import type { RepertoireNodeRow, ReviewCardRow } from '#lib/db/db.js';
import { INITIAL_FEN } from '#lib/chess/game.js';
import { Game } from '#lib/chess/game.js';
import type { Recall } from '#lib/training/srs.js';
import { fenKey, type Side } from './keys.js';
import { lineOfNode, linePlan } from './chunks.js';
import type { RepCardData } from './status.js';

/** Karten pro Sitzung – etwa 3 Minuten */
export const SESSION_MAX = 10;
/** so viele Halbzüge werden vor der Abfrage vorgespielt */
export const CONTEXT_PLIES = 4;
/** langsamer als das gilt als „mühsam erinnert“ */
export const SLOW_MS = 10_000;

export interface QueueCard {
	cardId: string;
	nodeId: string;
	color: Side;
	/** Stellung, ab der vorgespielt wird */
	contextFen: string;
	/** Vorzüge (UCI) bis zur Abfrage */
	context: string[];
	/** Stellung der Abfrage */
	fen: string;
	uci: string;
	san: string;
	/** Halbzug in der Partie (für „4.“) – null, wenn der Weg unbekannt ist */
	ply: number | null;
	courseId: string | null;
	lineId: string | null;
	/** Fallback-Name ohne Kurs (z. B. Eröffnungsname aus dem Buch) */
	label: string;
	due: number;
	/** Wiederholung am Ende der Sitzung – wird nicht noch einmal bewertet */
	retry?: boolean;
}

/** zügig richtig = good · langsam oder mit Hilfe = hard · falsch = again */
export function gradeFor(a: { correct: boolean; ms: number; helped?: boolean }): Recall {
	if (!a.correct) return 'again';
	if (a.helped || a.ms > SLOW_MS) return 'hard';
	return 'good';
}

/** Kurs-Karten zählen erst, wenn man sie in der Lern-Sitzung gelernt hat; eigene Züge aus dem Editor sofort */
export function reviewable(row: ReviewCardRow): boolean {
	if (row.kind !== 'repertoire') return false;
	if ((row.card?.reps ?? 0) > 0) return true;
	const data = row.data as RepCardData | undefined;
	if (data?.editor || data?.engine) return true;
	return !lineOfNode(data?.nodeId ?? row.id.slice(4));
}

/** Kürzester Weg von der Grundstellung zu jeder Stellung im Repertoire einer Farbe */
export function pathsFrom(nodes: RepertoireNodeRow[]): Map<string, RepertoireNodeRow[]> {
	const byFen = new Map<string, RepertoireNodeRow[]>();
	for (const n of nodes) {
		const list = byFen.get(n.fen) ?? [];
		list.push(n);
		byFen.set(n.fen, list);
	}
	const start = fenKey(INITIAL_FEN);
	const paths = new Map<string, RepertoireNodeRow[]>([[start, []]]);
	const queue = [start];
	while (queue.length) {
		const f = queue.shift()!;
		// feste Reihenfolge, damit derselbe Weg jedes Mal gewählt wird
		const children = [...(byFen.get(f) ?? [])].sort((a, b) => a.id.localeCompare(b.id));
		for (const n of children) {
			const g = new Game(n.fen + ' 0 1');
			if (!g.play(n.uci)) continue;
			const k = fenKey(g.fen);
			if (paths.has(k)) continue;
			paths.set(k, [...paths.get(f)!, n]);
			queue.push(k);
		}
	}
	return paths;
}

/** Karte mit Kontext: aus der Kursvariante, sonst über den kürzesten Weg im Repertoire */
export function cardFor(
	row: ReviewCardRow,
	node: RepertoireNodeRow,
	paths: Map<string, RepertoireNodeRow[]>,
	label = ''
): QueueCard {
	const base = {
		cardId: row.id,
		nodeId: node.id,
		color: node.color,
		fen: node.fen + ' 0 1',
		uci: node.uci,
		san: node.san,
		due: row.due,
		label
	};
	const ref = lineOfNode(node.id);
	const plan = ref ? linePlan(ref.courseId, ref.lineId) : null;
	if (ref && plan) {
		const from = Math.max(0, ref.ply - CONTEXT_PLIES);
		return {
			...base,
			fen: plan.fens[ref.ply],
			contextFen: plan.fens[from],
			context: plan.ucis.slice(from, ref.ply),
			ply: ref.ply,
			courseId: ref.courseId,
			lineId: ref.lineId
		};
	}
	const path = paths.get(node.fen);
	if (!path)
		return { ...base, contextFen: base.fen, context: [], ply: null, courseId: null, lineId: null };
	const from = Math.max(0, path.length - CONTEXT_PLIES);
	const g = new Game();
	for (const n of path.slice(0, from)) g.play(n.uci);
	const contextFen = g.fen;
	for (const n of path.slice(from)) g.play(n.uci);
	return {
		...base,
		fen: g.fen,
		contextFen,
		context: path.slice(from).map((n) => n.uci),
		ply: path.length,
		courseId: null,
		lineId: null
	};
}

/**
 * Sitzung zusammenstellen: fällige Karten nach Variante gruppieren, die fälligste Gruppe zuerst,
 * dann reihum je eine Karte pro Variante (innerhalb einer Variante in Zugreihenfolge).
 */
export function buildQueue(cards: QueueCard[], max = SESSION_MAX): QueueCard[] {
	const groups = new Map<string, QueueCard[]>();
	for (const c of cards) {
		const key = c.lineId ? `${c.courseId}/${c.lineId}` : `own/${c.label}`;
		const list = groups.get(key) ?? [];
		list.push(c);
		groups.set(key, list);
	}
	const lists = [...groups.values()]
		.map((l) => l.sort((a, b) => (a.ply ?? 0) - (b.ply ?? 0) || a.due - b.due))
		.sort((a, b) => Math.min(...a.map((c) => c.due)) - Math.min(...b.map((c) => c.due)));
	const out: QueueCard[] = [];
	const seen = new Set<string>();
	for (let round = 0; out.length < max; round++) {
		let any = false;
		for (const l of lists) {
			const c = l[round];
			if (!c) continue;
			any = true;
			if (seen.has(c.cardId)) continue;
			seen.add(c.cardId);
			out.push(c);
			if (out.length >= max) break;
		}
		if (!any) break;
	}
	return out;
}

export type Answer = 'correct' | 'alt' | 'wrong';

/**
 * Antwort prüfen. Steht an derselben Stellung noch ein anderer eigener Zug im Repertoire
 * (z. B. 1.e4 und 1.d4), ist das kein Fehler – gefragt ist aber der Zug dieser Variante.
 */
export function judge(card: QueueCard, uci: string, ownHere: string[]): Answer {
	const same = (a: string, b: string) => a === b || a + 'q' === b;
	if (same(uci, card.uci)) return 'correct';
	if (ownHere.some((o) => same(uci, o))) return 'alt';
	return 'wrong';
}

export interface SessionResult {
	cardId: string;
	recall: Recall;
}

/** Zusammenfassung am Ende: richtig, wackelig, nächste Fälligkeit */
export function summarize(
	results: SessionResult[],
	nextDue: number | null
): { right: number; shaky: number; total: number; nextDue: number | null } {
	const right = results.filter((r) => r.recall !== 'again').length;
	return { right, shaky: results.length - right, total: results.length, nextDue };
}
