/** Schlüssel für Repertoire-Knoten – ohne DB-Abhängigkeit, damit reine Logik sie nutzen kann */
export type Side = 'white' | 'black';

/** Stellung ohne Zugzähler – gleiche Stellung, gleicher Schlüssel */
export function fenKey(fen: string): string {
	return fen.split(' ').slice(0, 4).join(' ');
}

export function nodeId(color: Side, fen: string, uci: string): string {
	return `${color}:${fenKey(fen)}:${uci}`;
}

/** Karten-ID der Wiederholungskarte eines eigenen Zugs */
export function cardId(nodeId: string): string {
	return `rep:${nodeId}`;
}

/** „4.“ für Weiß, „3…“ für Schwarz – Zugnummer eines Halbzugs (0 = 1. Zug von Weiß) */
export function moveLabel(ply: number): string {
	return `${Math.floor(ply / 2) + 1}${ply % 2 === 0 ? '.' : '…'}`;
}
