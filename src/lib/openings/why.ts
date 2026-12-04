/**
 * Selbsterklärung (Chi u. a. 1994): einmal pro Häppchen „Warum dieser Zug?“ –
 * die richtige Kursnotiz gegen zwei Notizen anderer Züge desselben Kurses.
 */
import type { L } from './courses.js';
import type { Chunk, CoursePlan, LinePlan } from './chunks.js';

export interface WhyQuestion {
	ply: number;
	/** drei Antworten in fester, aber gemischter Reihenfolge */
	options: L[];
	correct: number;
}

/** kleiner, fester Hash – dieselbe Frage sieht jedes Mal gleich aus */
function hash(s: string): number {
	let h = 2166136261;
	for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
	return h >>> 0;
}

const own = (plan: LinePlan, p: number) => (plan.color === 'white' ? p % 2 === 0 : p % 2 === 1);

/** Notizen eigener Züge aus allen Varianten des Kurses (Antwort-Vorrat) */
export function notePool(course: CoursePlan): L[] {
	const seen = new Set<string>();
	const out: L[] = [];
	for (const l of course.lines)
		for (const [k, n] of Object.entries(l.notes)) {
			if (!own(l, Number(k)) || seen.has(n.en)) continue;
			seen.add(n.en);
			out.push(n);
		}
	return out;
}

/**
 * Frage zu einem Häppchen. Schlüsselzug = eigener Zug mit der ausführlichsten Kursnotiz;
 * bei einer Falle, die man vermeiden soll, der Fehler selbst. Ohne passende Notiz: keine Frage.
 */
export function whyQuestion(plan: LinePlan, chunk: Chunk, pool: L[]): WhyQuestion | null {
	let ply: number | null = null;
	if (plan.trap?.kind === 'avoid') ply = plan.trap.mistake;
	else {
		let best = 0;
		for (const p of chunk.own) {
			const n = plan.notes[p];
			if (n && n.en.length > best) {
				best = n.en.length;
				ply = p;
			}
		}
	}
	if (ply === null || !plan.notes[ply]) return null;
	const right = plan.notes[ply];
	const others = pool.filter((n) => n.en !== right.en);
	if (others.length < 2) return null;
	const seed = hash(`${plan.courseId}/${plan.id}/${ply}`);
	const a = others[seed % others.length];
	const rest = others.filter((n) => n !== a);
	const b = rest[(seed >>> 8) % rest.length];
	const correct = seed % 3;
	const options = [a, b];
	options.splice(correct, 0, right);
	return { ply, options, correct };
}
