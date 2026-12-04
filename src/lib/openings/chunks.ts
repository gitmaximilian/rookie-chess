/**
 * Häppchen (Chunking, Chase & Simon 1973): Eine Variante wird in kleine Stücke mit höchstens
 * 5 eigenen Zügen zerlegt. Was eine frühere Variante desselben Kurses schon lehrt (gemeinsamer Anfang),
 * wird nur noch vorgespielt – so lernt man pro Variante nur das Neue.
 */
import { Game } from '#lib/chess/game.js';
import { COURSES, lineUcis, type Course, type CourseLine, type L } from './courses.js';
import { depthFor, type Trap } from './depth.js';
import { nodeId, type Side } from './keys.js';

/** höchstens so viele eigene Züge pro Häppchen – mehr behält man beim ersten Lernen nicht */
export const MAX_OWN = 5;

export interface Chunk {
	/** 0-basiert, innerhalb der Variante */
	index: number;
	/** erster Halbzug des Häppchens – alles davor wird nur vorgespielt */
	start: number;
	/** Halbzug nach dem letzten Zug des Häppchens (exklusiv) */
	end: number;
	/** eigene Halbzüge im Häppchen (werden abgefragt) */
	own: number[];
}

export interface LinePlan {
	kind: 'line' | 'trap';
	courseId: string;
	id: string;
	name: L;
	color: Side;
	ucis: string[];
	sans: string[];
	/** Stellung vor jedem Halbzug; der letzte Eintrag ist die Endstellung */
	fens: string[];
	notes: Record<number, L>;
	/** erster Halbzug, den diese Variante neu lehrt */
	from: number;
	chunks: Chunk[];
	/** Repertoire-Knoten je Halbzug */
	nodeIds: string[];
	trap?: Trap;
}

export interface CoursePlan {
	course: Course;
	lines: LinePlan[];
	traps: LinePlan[];
}

const own = (color: Side, ply: number) => (color === 'white' ? ply % 2 === 0 : ply % 2 === 1);

/**
 * Wie gut eignet sich die Stelle nach diesem eigenen Zug als Grenze?
 * Gut: nach der Rochade (ein Abschnitt ist „fertig“). Schlecht: mitten in einem Abtausch
 * (eigener Schlagzug oder Schach – die Antwort gehört dazu; Gegner schlägt als Nächstes – das Zurückschlagen gehört dazu).
 */
function boundaryScore(sans: string[], ply: number): number {
	let s = 0;
	if (sans[ply]?.startsWith('O-O')) s += 2;
	if (sans[ply]?.includes('x') || sans[ply]?.includes('+')) s -= 1;
	if (sans[ply + 1]?.includes('x')) s -= 2;
	return s;
}

/** Teilt eigene Halbzüge in Gruppen von höchstens `max`, möglichst gleich groß, an natürlichen Grenzen */
export function splitOwn(ownPlies: number[], sans: string[], max = MAX_OWN): number[][] {
	const n = ownPlies.length;
	if (n === 0) return [];
	const k = Math.ceil(n / max);
	if (k === 1) return [ownPlies];
	const cuts: number[] = [];
	for (let i = 1; i < k; i++) {
		const ideal = Math.round((n * i) / k);
		const prev = cuts.at(-1) ?? 0;
		let best = ideal;
		let bestScore = -Infinity;
		for (const b of [ideal, ideal - 1, ideal + 1]) {
			const left = b - prev;
			// Rest muss in die übrigen Gruppen passen
			const rest = n - b;
			if (left < 2 || left > max || rest < 2 * (k - i) || rest > max * (k - i)) continue;
			const sc = boundaryScore(sans, ownPlies[b - 1]);
			if (sc > bestScore) {
				best = b;
				bestScore = sc;
			}
		}
		cuts.push(best);
	}
	const out: number[][] = [];
	let p = 0;
	for (const c of [...cuts, n]) {
		out.push(ownPlies.slice(p, c));
		p = c;
	}
	return out;
}

/** Häppchen ab Halbzug `from`; das letzte Häppchen reicht bis zum Ende der Zugfolge */
export function chunkPlies(
	length: number,
	sans: string[],
	color: Side,
	from = 0,
	max = MAX_OWN
): Chunk[] {
	const ownPlies: number[] = [];
	for (let p = from; p < length; p++) if (own(color, p)) ownPlies.push(p);
	const groups = splitOwn(ownPlies, sans, max);
	let start = from;
	return groups.map((g, index) => {
		const end = index === groups.length - 1 ? length : g.at(-1)! + 1;
		const c = { index, start, end, own: g };
		start = end;
		return c;
	});
}

/** Länge des gemeinsamen Anfangs zweier Zugfolgen */
function common(a: string[], b: string[]): number {
	let n = 0;
	while (n < a.length && n < b.length && a[n] === b[n]) n++;
	return n;
}

function replay(ucis: string[]): { sans: string[]; fens: string[] } {
	const g = new Game();
	const sans: string[] = [];
	const fens: string[] = [g.fen];
	for (const u of ucis) {
		const mv = g.play(u);
		if (!mv) throw new Error(`illegal ${u}`);
		sans.push(mv.san);
		fens.push(g.fen);
	}
	return { sans, fens };
}

function planOf(
	course: Course,
	kind: 'line' | 'trap',
	src: CourseLine,
	from: number,
	trap?: Trap
): LinePlan {
	const ucis = lineUcis(src);
	const { sans, fens } = replay(ucis);
	const chunks =
		trap?.kind === 'avoid'
			? // Falle, in die man nicht tappen soll: nur zeigen und verstehen – den Fehler übt man nicht ein
				[{ index: 0, start: 0, end: ucis.length, own: [] }]
			: chunkPlies(ucis.length, sans, course.color, from);
	return {
		kind,
		courseId: course.id,
		id: src.id,
		name: src.name,
		color: course.color,
		ucis,
		sans,
		fens,
		notes: src.notes,
		from,
		chunks,
		nodeIds: ucis.map((u, i) => nodeId(course.color, fens[i], u)),
		trap
	};
}

const cache = new Map<string, CoursePlan>();

/** Lernplan eines Kurses: Varianten und Fallen mit Häppchen (zwischengespeichert) */
export function coursePlan(course: Course): CoursePlan {
	const hit = cache.get(course.id);
	if (hit) return hit;
	const seen: string[][] = [];
	const lines = course.lines.map((l) => {
		const u = lineUcis(l);
		// alles, was eine frühere Variante schon lehrt, wird nur vorgespielt
		const from = Math.max(0, ...seen.map((s) => common(s, u)));
		seen.push(u);
		return planOf(course, 'line', l, Math.min(from, u.length - 1), undefined);
	});
	const traps = depthFor(course.id).traps.map((tr) =>
		planOf(course, 'trap', { id: tr.id, name: tr.name, moves: tr.moves, notes: tr.notes }, 0, tr)
	);
	const plan = { course, lines, traps };
	cache.set(course.id, plan);
	return plan;
}

export interface LineRef {
	courseId: string;
	lineId: string;
	ply: number;
}

let index: Map<string, LineRef> | null = null;

/** Zu welcher Kursvariante gehört ein Repertoire-Knoten? (erste Fundstelle in Kursreihenfolge) */
export function lineOfNode(id: string): LineRef | null {
	if (!index) {
		index = new Map();
		for (const c of COURSES)
			for (const l of coursePlan(c).lines)
				l.nodeIds.forEach((n, ply) => {
					if (!index!.has(n)) index!.set(n, { courseId: c.id, lineId: l.id, ply });
				});
	}
	return index.get(id) ?? null;
}

export function linePlan(courseId: string, lineId: string): LinePlan | null {
	const c = COURSES.find((x) => x.id === courseId);
	if (!c) return null;
	const p = coursePlan(c);
	return p.lines.find((l) => l.id === lineId) ?? p.traps.find((l) => l.id === lineId) ?? null;
}
