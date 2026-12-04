/**
 * Springer-Weg: Bring den Springer auf das Zielfeld – in so wenigen Zügen wie möglich und ohne ein Feld zu
 * betreten, das ein gegnerischer Bauer angreift.
 *
 * Der Springer ist für Einsteiger die am schwersten vorstellbare Figur (Springergabeln sind das häufigste
 * übersehene Motiv unter 1200, docs/research-2026-11-13.md). Lichess lehrt ihn im „Learn“-Kurs mit
 * Hindernissen, Listudy mit Labyrinthen. Hier: zehn Aufgaben, jede mit kürzestem Weg per Breitensuche.
 */
export const KNIGHT_JUMPS = [
	[1, 2],
	[2, 1],
	[2, -1],
	[1, -2],
	[-1, -2],
	[-2, -1],
	[-2, 1],
	[-1, 2]
] as const;

const fileOf = (sq: string) => sq.charCodeAt(0) - 97;
const rankOf = (sq: string) => Number(sq[1]) - 1;
const name = (f: number, r: number) => String.fromCharCode(97 + f) + (r + 1);
const onBoard = (f: number, r: number) => f >= 0 && f < 8 && r >= 0 && r < 8;

/** Felder, die schwarze Bauern angreifen (sie schlagen nach unten: b5 greift a4 und c4 an) */
export function pawnAttacks(pawns: string[]): Set<string> {
	const out = new Set<string>();
	for (const p of pawns) {
		const f = fileOf(p);
		const r = rankOf(p) - 1;
		if (onBoard(f - 1, r)) out.add(name(f - 1, r));
		if (onBoard(f + 1, r)) out.add(name(f + 1, r));
	}
	return out;
}

export interface KnightTask {
	start: string;
	target: string;
	/** schwarze Bauern: weder betreten noch angegriffene Felder benutzen */
	pawns: string[];
	/** kürzester Weg in Zügen */
	best: number;
}

/** erlaubte Sprünge von `from`: auf dem Brett, kein Bauernfeld, kein angegriffenes Feld */
export function knightMoves(from: string, pawns: string[], blocked = pawnAttacks(pawns)): string[] {
	const f = fileOf(from);
	const r = rankOf(from);
	const out: string[] = [];
	for (const [df, dr] of KNIGHT_JUMPS) {
		if (!onBoard(f + df, r + dr)) continue;
		const sq = name(f + df, r + dr);
		if (pawns.includes(sq) || blocked.has(sq)) continue;
		out.push(sq);
	}
	return out;
}

/** kürzeste Zugzahl von `from` nach `to` (Breitensuche); null = unerreichbar */
export function shortest(from: string, to: string, pawns: string[] = []): number | null {
	if (from === to) return 0;
	const blocked = pawnAttacks(pawns);
	const dist = new Map<string, number>([[from, 0]]);
	const queue = [from];
	while (queue.length) {
		const sq = queue.shift()!;
		for (const n of knightMoves(sq, pawns, blocked)) {
			if (dist.has(n)) continue;
			const d = dist.get(sq)! + 1;
			if (n === to) return d;
			dist.set(n, d);
			queue.push(n);
		}
	}
	return null;
}

/**
 * Aufgabe `level` (0 = erste) einer Runde: erst ohne Hindernisse und kurz, dann mehr Bauern und längere
 * Wege (bis 5 Züge). Start und Ziel sind nie angegriffen, das Ziel ist immer erreichbar.
 */
export function makeTask(level: number, rng: () => number = Math.random): KnightTask {
	const pawnCount =
		level < 2 ? 0 : level < 5 ? 1 + Math.floor(rng() * 2) : 2 + Math.floor(rng() * 3);
	const want = level < 2 ? [2, 3] : level < 6 ? [3, 4] : [4, 5];
	const sq = () => name(Math.floor(rng() * 8), Math.floor(rng() * 8));
	for (let attempt = 0; attempt < 500; attempt++) {
		const pawns: string[] = [];
		while (pawns.length < pawnCount) {
			const p = sq();
			// Bauern nie auf der 1. Reihe (gibt es nicht) und nicht doppelt
			if (p[1] !== '1' && !pawns.includes(p)) pawns.push(p);
		}
		const blocked = pawnAttacks(pawns);
		const start = sq();
		const target = sq();
		if (start === target || pawns.includes(start) || pawns.includes(target)) continue;
		if (blocked.has(start) || blocked.has(target)) continue;
		const best = shortest(start, target, pawns);
		if (best === null || !want.includes(best)) continue;
		return { start, target, pawns, best };
	}
	// Rückfall (praktisch nie): eine feste, lösbare Aufgabe
	return { start: 'b1', target: 'c5', pawns: [], best: 3 };
}

/** FEN für die Anzeige: weißer Springer, schwarze Bauern (Kein Spiel – nur das Bild) */
export function taskFen(knight: string, pawns: string[]): string {
	const rows: string[] = [];
	for (let r = 7; r >= 0; r--) {
		let row = '';
		let empty = 0;
		for (let f = 0; f < 8; f++) {
			const sq = name(f, r);
			const piece = sq === knight ? 'N' : pawns.includes(sq) ? 'p' : null;
			if (piece) {
				if (empty) row += empty;
				empty = 0;
				row += piece;
			} else empty++;
		}
		rows.push(row + (empty ? empty : ''));
	}
	return `${rows.join('/')} w - - 0 1`;
}

/** Sterne für eine gelöste Aufgabe: kürzester Weg = 3, ein Umweg = 2, sonst 1 */
export function stars(moves: number, best: number): 1 | 2 | 3 {
	if (moves <= best) return 3;
	if (moves === best + 1) return 2;
	return 1;
}

export const KNIGHT_ROUND = 10;
