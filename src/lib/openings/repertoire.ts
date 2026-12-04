import { createEmptyCard } from 'ts-fsrs';
import {
	db,
	addTombstone,
	getSetting,
	setSetting,
	type RepertoireNodeRow,
	type ReviewCardRow
} from '#lib/db/db.js';
import { Game, INITIAL_FEN } from '#lib/chess/game.js';
import { COURSES, lineUcis } from './courses.js';

import { fenKey, nodeId, type Side } from './keys.js';

export { fenKey, nodeId, type Side };

export interface Starter {
	id: string;
	color: Side;
	lines: string[][];
}

/** Start-Repertoires = alle Varianten der Eröffnungskurse (Züge in UCI) */
export const STARTERS: Starter[] = COURSES.map((c) => ({
	id: c.id,
	color: c.color,
	lines: c.lines.map(lineUcis)
}));

/**
 * Fügt eine Zugfolge ab der Grundstellung hinzu.
 * Eigene Züge bekommen eine sofort fällige Wiederholungskarte – außer aus der Lern-Sitzung
 * (`withCards = false`): Dort entsteht die Karte erst mit der ersten Bewertung.
 * @returns Anzahl neu angelegter eigener Züge
 */
export async function addLine(
	color: Side,
	ucis: string[],
	startFen = INITIAL_FEN,
	withCards = true
): Promise<number> {
	const g = new Game(startFen);
	let added = 0;
	for (const uci of ucis) {
		const before = g.fen;
		const mover = g.turn;
		const mv = g.play(uci);
		if (!mv) throw new Error(`Illegal move in line: ${uci}`);
		const id = nodeId(color, before, mv.uci);
		if (await db.repertoire.get(id)) continue;
		const mine = mover === color;
		const row: RepertoireNodeRow = {
			id,
			color,
			fen: fenKey(before),
			uci: mv.uci,
			san: mv.san,
			mine,
			createdAt: Date.now()
		};
		await db.repertoire.put(row);
		if (mine && withCards) {
			await db.reviewCards.put({
				id: `rep:${id}`,
				kind: 'repertoire',
				card: createEmptyCard(new Date()),
				due: Date.now(),
				data: { nodeId: id, editor: true }
			});
			added++;
		}
	}
	return added;
}

export async function addStarter(s: Starter): Promise<number> {
	let n = 0;
	for (const line of s.lines) n += await addLine(s.color, line);
	return n;
}

/** Ist ein Start-Repertoire schon vollständig enthalten? */
export async function hasStarter(s: Starter): Promise<boolean> {
	for (const line of s.lines) {
		const g = new Game();
		for (const uci of line) {
			const id = nodeId(s.color, g.fen, uci);
			g.play(uci);
			if (!(await db.repertoire.get(id))) return false;
		}
	}
	return true;
}

/** Alle Repertoire-Züge in einer Stellung */
export async function movesAt(color: Side, fen: string): Promise<RepertoireNodeRow[]> {
	const k = fenKey(fen);
	return db.repertoire
		.where('fen')
		.equals(k)
		.filter((r) => r.color === color)
		.toArray();
}

export interface Removed {
	nodes: RepertoireNodeRow[];
	cards: ReviewCardRow[];
}

/**
 * Entfernt einen Zug und alles, was nur über ihn erreichbar ist.
 * Gibt die entfernten Zeilen zurück – für „Rückgängig“ statt einer Rückfrage vorher.
 */
export async function removeNodeUndoable(node: RepertoireNodeRow): Promise<Removed> {
	const out: Removed = { nodes: [], cards: [] };
	const queue: RepertoireNodeRow[] = [node];
	const seen = new Set<string>();
	while (queue.length) {
		const n = queue.shift()!;
		if (seen.has(n.id)) continue;
		seen.add(n.id);
		const card = await db.reviewCards.get(`rep:${n.id}`);
		if (card) out.cards.push(card);
		out.nodes.push(n);
		await addTombstone('repertoire', n.id);
		await db.repertoire.delete(n.id);
		await db.reviewCards.delete(`rep:${n.id}`);
		const after = afterFen(n);
		// Nur entfernen, wenn kein anderer Zug mehr in diese Stellung führt
		const stillReached = await db.repertoire
			.filter((r) => r.color === n.color && !seen.has(r.id) && afterFen(r) === after)
			.count();
		if (!stillReached) queue.push(...(await movesAt(n.color, after + ' 0 1')));
	}
	return out;
}

export async function removeNode(node: RepertoireNodeRow): Promise<number> {
	return (await removeNodeUndoable(node)).nodes.length;
}

/** „Rückgängig“: Züge und Karten zurück, Löschmarken weg (sonst löscht der Abgleich sie wieder) */
export async function restoreRemoved(r: Removed): Promise<void> {
	await db.repertoire.bulkPut(r.nodes);
	if (r.cards.length) await db.reviewCards.bulkPut(r.cards);
	const tomb = await getSetting<Record<string, Record<string, number>>>('tombstones', {});
	const rep = { ...tomb.repertoire };
	for (const n of r.nodes) delete rep[n.id];
	await setSetting('tombstones', { ...tomb, repertoire: rep });
}

/** Notiz zu einem eigenen Zug speichern (leer = entfernen) */
export async function setComment(id: string, comment: string): Promise<void> {
	const node = await db.repertoire.get(id);
	if (!node) return;
	const c = comment.trim();
	const next = { ...node };
	if (c) next.comment = c;
	else delete next.comment;
	await db.repertoire.put(next);
}

/** Stellung nach dem Zug eines Knotens (als fenKey) */
export function afterFen(n: RepertoireNodeRow): string {
	const g = new Game(n.fen + ' 0 1');
	g.play(n.uci);
	return fenKey(g.fen);
}

export async function repertoireStats(color: Side): Promise<{ mine: number; due: number }> {
	const mineIds = (await db.repertoire.filter((r) => r.color === color && r.mine).toArray()).map(
		(r) => `rep:${r.id}`
	);
	const now = Date.now();
	let due = 0;
	for (const id of mineIds) {
		const c = await db.reviewCards.get(id);
		if (c && c.due <= now) due++;
	}
	return { mine: mineIds.length, due };
}

export interface TreeRow {
	/** Züge ab der Ausgangsstellung bis zum Ende dieser Zeile (UCI) */
	ucis: string[];
	/** die Züge dieser Zeile */
	moves: RepertoireNodeRow[];
	/** Halbzüge vor dieser Zeile (ab der Ausgangsstellung) */
	at: number;
	/** Einrückung (Abzweig-Tiefe, höchstens 5) */
	depth: number;
}

/**
 * Variantenbaum für den Editor: gerade Strecken in einer Zeile, jeder Abzweig eine eingerückte
 * Zeile darunter. Begrenzt, damit große Repertoires lesbar bleiben.
 */
export function variantTree(nodes: RepertoireNodeRow[], fromFen: string, max = 40): TreeRow[] {
	const byFen = new Map<string, RepertoireNodeRow[]>();
	for (const n of nodes) byFen.set(n.fen, [...(byFen.get(n.fen) ?? []), n]);
	const rows: TreeRow[] = [];
	const seen = new Set<string>();
	const walk = (at: string, prefix: string[], depth: number) => {
		if (seen.has(at)) return;
		seen.add(at);
		for (const k of byFen.get(at) ?? []) {
			if (rows.length >= max) return;
			const chain = [k];
			let f = afterFen(k);
			while (chain.length < 10 && byFen.get(f)?.length === 1 && !seen.has(f)) {
				const n = byFen.get(f)![0];
				chain.push(n);
				f = afterFen(n);
			}
			const ucis = [...prefix, ...chain.map((c) => c.uci)];
			rows.push({ ucis, moves: chain, at: prefix.length, depth });
			walk(f, ucis, Math.min(depth + 1, 5));
		}
	};
	walk(fromFen, [], 0);
	return rows;
}
