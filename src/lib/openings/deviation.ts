/**
 * Transfer ins Spiel (Prinzip von Chessbook): Eine Partie wird Zug für Zug gegen das Repertoire
 * der eigenen Farbe verfolgt. Die erste Stelle, an der es nicht mehr passt, wird zur Übung.
 */
import type { RepertoireNodeRow } from '#lib/db/db.js';
import { Game, INITIAL_FEN } from '#lib/chess/game.js';
import { fenKey, moveLabel, type Side } from './keys.js';

export interface Deviation {
	/** mine = du bist abgewichen · theirs = der Gegner spielte etwas, das nicht im Repertoire steht */
	kind: 'mine' | 'theirs';
	ply: number;
	/** „4.“ / „3…“ */
	label: string;
	/** Stellung vor dem abweichenden Zug (volle FEN) */
	fen: string;
	played: { uci: string; san: string };
	/** was das Repertoire hier vorsieht (bei theirs: die bekannten Gegnerzüge) */
	expected: { uci: string; san: string; nodeId: string }[];
	/** Züge bis zur Abweichung (UCI) */
	moves: string[];
}

export interface DeviationScan {
	deviation: Deviation | null;
	/** Stellungen (fenKey), die die Partie im Repertoire erreicht hat */
	visited: string[];
}

/** Repertoire-Knoten einer Farbe nach Stellung */
export function indexNodes(nodes: RepertoireNodeRow[]): Map<string, RepertoireNodeRow[]> {
	const m = new Map<string, RepertoireNodeRow[]>();
	for (const n of nodes) {
		const l = m.get(n.fen) ?? [];
		l.push(n);
		m.set(n.fen, l);
	}
	return m;
}

/**
 * Erste Abweichung einer Partie vom Repertoire. Endet das Repertoire einfach (keine Züge mehr
 * für diese Stellung), ist das keine Abweichung.
 */
export function scanGame(
	moves: string[],
	myColor: Side,
	index: Map<string, RepertoireNodeRow[]>,
	startFen = INITIAL_FEN
): DeviationScan {
	const visited: string[] = [];
	if (fenKey(startFen) !== fenKey(INITIAL_FEN)) return { deviation: null, visited };
	const g = new Game();
	for (let ply = 0; ply < moves.length; ply++) {
		const key = fenKey(g.fen);
		const here = (index.get(key) ?? []).filter((n) => n.color === myColor);
		const mover: Side = g.turn;
		const mine = mover === myColor;
		const options = here.filter((n) => n.mine === mine);
		if (!options.length) break;
		visited.push(key);
		const fen = g.fen;
		const played = g.play(moves[ply]);
		if (!played) break;
		// über SAN vergleichen: Rochade kommt je nach Quelle als e1g1 oder e1h1
		if (options.some((o) => o.san === played.san)) continue;
		return {
			visited,
			deviation: {
				kind: mine ? 'mine' : 'theirs',
				ply,
				label: moveLabel(ply),
				fen,
				played: { uci: played.uci, san: played.san },
				expected: options.map((o) => ({ uci: o.uci, san: o.san, nodeId: o.id })),
				moves: moves.slice(0, ply)
			}
		};
	}
	return { deviation: null, visited };
}

export interface DeviationGroup {
	key: string;
	deviation: Deviation;
	/** in so vielen Partien genau so abgewichen … */
	count: number;
	/** … von so vielen, die diese Stellung erreicht haben */
	reached: number;
	/** jüngste Partie mit dieser Abweichung */
	gameId: number | undefined;
	date: number;
}

/**
 * Abweichungen aus mehreren Partien bündeln: gleiche Stellung + gleicher Zug = eine Karte.
 * Häufige zuerst, bei Gleichstand die jüngste.
 */
export function groupDeviations(
	games: { id?: number; date: number; moves: string[]; myColor: Side; startFen?: string }[],
	index: Map<string, RepertoireNodeRow[]>,
	max = 3
): DeviationGroup[] {
	const groups = new Map<string, DeviationGroup>();
	const reached = new Map<string, number>();
	for (const g of games) {
		const { deviation, visited } = scanGame(g.moves, g.myColor, index, g.startFen);
		for (const v of new Set(visited)) {
			const k = `${g.myColor}|${v}`;
			reached.set(k, (reached.get(k) ?? 0) + 1);
		}
		if (!deviation) continue;
		const key = `${g.myColor}|${deviation.kind}|${fenKey(deviation.fen)}|${deviation.played.uci}`;
		const cur = groups.get(key);
		if (cur) {
			cur.count++;
			if (g.date > cur.date) Object.assign(cur, { date: g.date, gameId: g.id, deviation });
		} else groups.set(key, { key, deviation, count: 1, reached: 0, gameId: g.id, date: g.date });
	}
	for (const gr of groups.values()) {
		const color = gr.key.split('|')[0];
		gr.reached = reached.get(`${color}|${fenKey(gr.deviation.fen)}`) ?? gr.count;
	}
	return [...groups.values()].sort((a, b) => b.count - a.count || b.date - a.date).slice(0, max);
}
