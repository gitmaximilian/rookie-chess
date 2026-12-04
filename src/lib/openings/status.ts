/**
 * Ehrlicher Fortschritt: Der Status einer Variante kommt aus den FSRS-Karten ihrer eigenen Züge,
 * nicht aus „einmal durchgespielt“. Was man vergisst, sieht man auch als vergessen.
 */
import type { ReviewCardRow } from '#lib/db/db.js';
import type { Recall } from '#lib/training/srs.js';

export type Status = 'new' | 'learning' | 'solid' | 'shaky';

/** ab diesem Abstand (Tage) gilt ein Zug als „sitzt“ */
export const SOLID_DAYS = 7;
/** so lange darf eine Karte fällig liegen, bevor sie als wackelig gilt */
export const OVERDUE_MS = 2 * 86_400_000;

export interface RepCardData {
	nodeId: string;
	/** letzte Bewertung – FSRS selbst merkt sich nicht, ob die letzte Abfrage falsch war */
	last?: Recall;
	/** von Stockfish vorgeschlagen (Abweichung aus einer Partie) */
	engine?: boolean;
	/** selbst angelegt (Editor) – sofort wiederholbar, auch wenn ein Kurs denselben Zug lehrt */
	editor?: boolean;
}

/** Status eines einzelnen eigenen Zugs */
export function cardStatus(row: ReviewCardRow | undefined, now = Date.now()): Status {
	if (!row || !row.card || (row.card.reps ?? 0) === 0) return 'new';
	const last = (row.data as RepCardData | undefined)?.last;
	if (last === 'again') return 'shaky';
	const days = row.card.scheduled_days ?? 0;
	if (row.due <= now - OVERDUE_MS) return 'shaky';
	if (days >= SOLID_DAYS) return row.due <= now ? 'shaky' : 'solid';
	return 'learning';
}

/** Gesamtstatus mehrerer Züge (Variante, Häppchen) */
export function combine(statuses: Status[]): Status {
	if (!statuses.length || statuses.every((s) => s === 'new')) return 'new';
	if (statuses.includes('shaky')) return 'shaky';
	if (statuses.every((s) => s === 'solid')) return 'solid';
	return 'learning';
}

export function statusOf(
	ids: string[],
	cards: Map<string, ReviewCardRow>,
	now = Date.now()
): Status {
	return combine(ids.map((id) => cardStatus(cards.get(id), now)));
}

/** gelernt = jeder Zug wurde mindestens einmal abgefragt */
export function learned(ids: string[], cards: Map<string, ReviewCardRow>): boolean {
	return ids.every((id) => (cards.get(id)?.card.reps ?? 0) > 0);
}

/** Verteilung für den Festigkeitsbalken */
export function strength(
	ids: string[],
	cards: Map<string, ReviewCardRow>,
	now = Date.now()
): Record<Status, number> {
	const out: Record<Status, number> = { new: 0, learning: 0, solid: 0, shaky: 0 };
	for (const id of ids) out[cardStatus(cards.get(id), now)]++;
	return out;
}

/** Sterne aus der aktuellen Festigkeit (statt der besten Quote): neu 0 · wackelig/teilweise 1 · gelernt 2 · sitzt 3 */
export function statusStars(s: Status, complete: boolean): number {
	if (s === 'new') return 0;
	if (s === 'solid') return 3;
	if (s === 'shaky' || !complete) return 1;
	return 2;
}
