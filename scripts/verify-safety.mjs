/**
 * Prüft die Blunder-Check-Aufgaben (static/safety/items.json) mit einer tieferen Stockfish-Suche und
 * rechnet alle gleichwertigen Widerlegungen vor.
 *
 *   node scripts/verify-safety.mjs [depth=12] [engines=4]
 *
 * build-safety.mjs suchte mit 300 000 Knoten. Rückmeldung 4.12.2026: „teilweise falsche Lösungen“ und
 * „laggy“. Zwei Ursachen:
 * 1. Bei manchen Aufgaben hielt das Urteil einer tieferen Suche nicht stand (der „sichere“ Zug verliert
 *    doch etwas, der „Patzer“ kostet kaum etwas). Solche Aufgaben werden hier entfernt.
 * 2. Eine andere, gleich starke Widerlegung prüfte die App erst im Browser mit Stockfish (Tiefe 10) –
 *    das dauerte Sekunden (Engine-Start, oft hinter der Hintergrund-Analyse in der Warteschlange) und
 *    urteilte bei knappen Stellungen falsch. Jetzt stehen alle Widerlegungen schon in der Aufgabe
 *    (9. Feld: Liste weiterer UCI-Züge), die App braucht die Engine nicht mehr. Bei sicheren Zügen steht
 *    dort die stärkste Antwort des Gegners – die App zeigt sie als Beleg, dass der Zug hält.
 *
 * Ausgabe: items.json wird überschrieben; ein Bericht geht nach stderr.
 */
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseFen, makeFen } from 'chessops/fen';
import { Chess } from 'chessops/chess';
import { parseUci, makeUci } from 'chessops/util';

const DEPTH = Number(process.argv[2] ?? 12);
const ENGINES = Number(process.argv[3] ?? 4);
const FILE = new URL('../static/safety/items.json', import.meta.url);

/** gleiche Schwellen wie src/lib/training/refutation.ts */
const REFUTE_MIN = 0.7;
const REFUTE_TOLERANCE = 0.1;
/** ein Patzer muss mindestens so viel Gewinnchance kosten (build: 0,30 – etwas Spielraum für die Tiefe) */
const BLUNDER_MIN = 0.25;
/** ein sicherer Zug darf höchstens so viel kosten (build: 0,05) */
const SAFE_MAX = 0.08;

class Engine {
	constructor() {
		this.p = spawn('node', ['node_modules/stockfish/scripts/cli.js']);
		this.buf = '';
		this.wait = null;
		this.p.stdout.on('data', (d) => {
			this.buf += d;
			if (this.wait && this.buf.includes(this.wait.token)) {
				const out = this.buf;
				this.buf = '';
				const w = this.wait;
				this.wait = null;
				w.res(out);
			}
		});
	}
	send(cmd, token) {
		return new Promise((res) => {
			this.wait = { token, res };
			this.p.stdin.write(cmd + '\n');
		});
	}
	async init() {
		await this.send('uci', 'uciok');
		await this.send('setoption name Hash value 64\nisready', 'readyok');
	}
	/** alle Züge mit Bewertung (cp aus Sicht der Seite am Zug), bester zuerst */
	async all(fen, n) {
		await this.send(`setoption name MultiPV value ${n}\nisready`, 'readyok');
		const out = await this.send(`position fen ${fen}\ngo depth ${DEPTH}`, 'bestmove');
		const lines = new Map();
		for (const l of out.split('\n')) {
			const m = l.match(/ depth (\d+) .*multipv (\d+) score (cp|mate) (-?\d+).* pv (\S+)/);
			if (!m || Number(m[1]) !== DEPTH) continue;
			const cp = m[3] === 'mate' ? (Number(m[4]) > 0 ? 10000 : -10000) : Number(m[4]);
			lines.set(m[5], cp);
		}
		return [...lines].map(([uci, cp]) => ({ uci, cp })).sort((a, b) => b.cp - a.cp);
	}
	quit() {
		this.p.stdin.write('quit\n');
	}
}

const win = (cp) => 1 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, cp))));

function position(fen) {
	return Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
}

function legal(pos) {
	const out = [];
	for (const [from, set] of pos.allDests()) for (const to of set) out.push({ from, to });
	return out.length;
}

/** Zug spielen; Ergebnis: neue FEN und Spielende */
function play(fen, uci) {
	const pos = position(fen);
	const mv = parseUci(uci);
	if (!mv || !pos.isLegal(mv)) return null;
	pos.play(mv);
	return { pos, fen: makeFen(pos.toSetup()), end: pos.isEnd() };
}

/** Matt-Züge nach dem Patzer (zählen immer als Widerlegung) */
function mates(pos) {
	const out = [];
	for (const [from, set] of pos.allDests())
		for (const to of set) {
			const p = pos.clone();
			const role = p.board.get(from)?.role;
			const promo =
				role === 'pawn' && (to >> 3 === 7 || to >> 3 === 0) ? { promotion: 'queen' } : {};
			const mv = { from, to, ...promo };
			p.play(mv);
			if (p.isCheckmate()) out.push(makeUci(mv));
		}
	return out;
}

const raw = JSON.parse(readFileSync(FILE, 'utf8')).filter((r) => r[0] !== 'v');
const engines = await Promise.all(
	Array.from({ length: ENGINES }, async () => {
		const e = new Engine();
		await e.init();
		return e;
	})
);

const keep = [];
const dropped = [];
let withAlt = 0;
let next = 0;
let done = 0;
const t0 = Date.now();
await Promise.all(
	engines.map(async (e) => {
		while (next < raw.length) {
			const item = raw[next++];
			const [id, fen, move, safe, reply, rating, theme, form] = item;
			const before = await e.all(fen, 1);
			const wBefore = win(before[0]?.cp ?? 0);
			const after = play(fen, move);
			if (!after) {
				dropped.push({ id, why: 'illegal' });
				continue;
			}
			let replies = [];
			let loss;
			if (after.end) {
				loss = after.pos.isCheckmate() ? -1 : wBefore - 0.5;
			} else {
				// sichere Züge: nur die beste Antwort; Patzer: die besten 12 (weiter hinten liegt keine
				// Widerlegung mehr innerhalb von 10 Prozentpunkten der besten)
				const n = legal(after.pos);
				const lines = await e.all(after.fen, safe ? 1 : Math.min(n, 12));
				const best = lines[0];
				loss = wBefore - (1 - win(best?.cp ?? 0));
				// sicherer Zug: die stärkste Antwort des Gegners merken – die App zeigt sie, wenn jemand
				// „nicht sicher“ gesagt hat („Die stärkste Antwort wäre …, danach steht es trotzdem gut“)
				if (safe && best) replies = [best.uci];
				if (!safe) {
					const top = win(best.cp);
					const ok = lines
						.filter((l) => win(l.cp) >= REFUTE_MIN && win(l.cp) >= top - REFUTE_TOLERANCE)
						.map((l) => l.uci);
					const all = new Set([...ok, ...mates(after.pos)]);
					if (!all.has(reply) && !all.has(reply.slice(0, 4))) {
						dropped.push({ id, why: `reply ${reply} not among refutations (${[...all]})` });
						continue;
					}
					all.delete(reply);
					replies = [...all];
				}
			}
			if (safe && loss > SAFE_MAX) {
				dropped.push({ id, why: `safe move loses ${(loss * 100).toFixed(0)} pp` });
				continue;
			}
			if (!safe && loss < BLUNDER_MIN) {
				dropped.push({ id, why: `blunder only loses ${(loss * 100).toFixed(0)} pp` });
				continue;
			}
			if (replies.length && !safe) withAlt++;
			keep.push([
				id,
				fen,
				move,
				safe,
				reply,
				rating,
				theme,
				form,
				...(replies.length ? [replies] : [])
			]);
			if (++done % 50 === 0)
				process.stderr.write(`${done}/${raw.length} (${Math.round((Date.now() - t0) / 1000)} s)\n`);
		}
	})
);
engines.forEach((e) => e.quit());

keep.sort((a, b) => a[0].localeCompare(b[0]));
// Kopfzeile ['v', 1]: alle Widerlegungen sind vorgerechnet (safety.ts parseSafety)
writeFileSync(FILE, JSON.stringify([['v', 1], ...keep]));
for (const d of dropped) process.stderr.write(`drop ${d.id}: ${d.why}\n`);
const forms = (f) => keep.filter((x) => x[7] === f).length;
console.log(
	`${keep.length} von ${raw.length} Aufgaben behalten (${dropped.length} entfernt), ` +
		`${withAlt} mit weiteren Widerlegungen; Kontrolltest A: ${forms('A')}, B: ${forms('B')}`
);
