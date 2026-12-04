/**
 * Koordinaten-Training: Felder auf dem Brett schnell finden und benennen.
 *
 * Wer „c3“ nicht sofort sieht, liest keine Notation, folgt keiner Erklärung und keinem Kurs flüssig. Lichess
 * („Coordinates“) und Chess.com („Vision“) trainieren das in 30-Sekunden-Runden; Rookie auch – in beiden
 * Richtungen:
 * - finden: Rookie nennt ein Feld, du tippst es an,
 * - benennen: Rookie markiert ein Feld, du wählst Linie und Reihe.
 */
export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;
export const SQUARES: string[] = FILES.flatMap((f) => RANKS.map((r) => f + r));

export type CoordsMode = 'find' | 'name';
export type CoordsSide = 'white' | 'black' | 'random';

/** eine Runde dauert so lange (wie bei Lichess) */
export const ROUND_MS = 30_000;

/** Zufallsfeld, nie dasselbe wie das vorige (sonst wirkt ein Treffer wie ein Hänger) */
export function randomSquare(prev: string | null, rng: () => number = Math.random): string {
	for (;;) {
		const sq = SQUARES[Math.floor(rng() * SQUARES.length)];
		if (sq !== prev) return sq;
	}
}

/** helles oder dunkles Feld? (a1 ist dunkel) */
export function isDark(square: string): boolean {
	const f = square.charCodeAt(0) - 97;
	const r = Number(square[1]) - 1;
	return (f + r) % 2 === 0;
}

export interface CoordsResult {
	mode: CoordsMode;
	side: 'white' | 'black';
	score: number;
	misses: number;
	date: number;
}

export type CoordsBest = Partial<Record<`${CoordsMode}-${'white' | 'black'}`, number>>;

/** Rekord je Modus und Blickrichtung (Schwarz unten ist schwerer – eigener Rekord) */
export function updateBest(
	best: CoordsBest,
	r: CoordsResult
): { best: CoordsBest; isNew: boolean } {
	const key = `${r.mode}-${r.side}` as const;
	const old = best[key] ?? 0;
	if (r.score <= old) return { best, isNew: false };
	return { best: { ...best, [key]: r.score }, isNew: old > 0 || r.score > 0 };
}

/** höchster Rekord über alle Modi (für die Übersicht) */
export function topBest(best: CoordsBest): number {
	return Math.max(0, ...Object.values(best).map((v) => v ?? 0));
}

/**
 * Trefferquote → Rückmeldung. Lichess-Spieler um 1500 schaffen in 30 Sekunden etwa 15–25 Felder;
 * wer unter 10 bleibt, verliert beim Lesen von Notation spürbar Zeit.
 */
export function coordsLevel(score: number): 'start' | 'ok' | 'good' | 'great' {
	if (score >= 25) return 'great';
	if (score >= 15) return 'good';
	if (score >= 8) return 'ok';
	return 'start';
}
