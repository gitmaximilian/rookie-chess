/**
 * Holdout des Skill-Pentas, Fassung 28.11.2026 (lib/training/skills.ts mit Schätzung statt Umkehrtabelle).
 *
 *   node scripts/research/penta-holdout.mjs <holdout.json> [rapid|blitz] [tabelle.json]
 *
 * Spieler mit ≥ 20 Partien, die nicht in der Eichung stecken. Jede Partie-Hälfte (gerade/ungerade) ist eine
 * unabhängige Messung derselben Person:
 * 1. TAU je Ecke: Wie weit weicht eine Fähigkeit bei Spielern derselben Wertung ab? Gewählt wird der Wert, mit
 *    dem die eine Hälfte (Prior = Wertung) die Messung der anderen am besten vorhersagt.
 * 2. Mindestmengen: ab wie vielen Einheiten die Messung ≥ 20 % der Genauigkeit beiträgt (Streuung ≤ 0,9 TAU).
 * 3. Spielniveau ohne Wertung (wie Spielstärke und Verlauf): mittlerer Fehler gegen die echte Wertung.
 * 4. Hebel-Stabilität: nennen beide Hälften dieselbe Ecke als größten Hebel?
 * Mit `tabelle.json` (APP-Zeile aus penta-fit.mjs) wird diese Eichung statt der in skills.ts geprüft.
 */
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const [, , file, speedArg = 'rapid', tableFile] = process.argv;
const root = new URL('../../', import.meta.url).pathname;
const out = await build({
	stdin: {
		contents: `export * from './src/lib/training/skills.ts'; export { tableFor } from './src/lib/training/skillTables.ts'; export { accuracy } from './src/lib/analysis/classify.ts';`,
		resolveDir: root,
		loader: 'ts'
	},
	bundle: true,
	write: false,
	format: 'esm',
	platform: 'node',
	loader: { '.svelte': 'empty' },
	alias: { '#lib': root + 'src/lib' },
	plugins: [
		{
			name: 'i18n-stub',
			setup(b) {
				b.onResolve({ filter: /i18n\.svelte/ }, () => ({ path: 'i18n', namespace: 'stub' }));
				b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
					contents: 'export const t = (k) => k; export const i18n = { lang: "en" };'
				}));
			}
		}
	]
});
const S = await import(
	'data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64')
);
const base = tableFile ? JSON.parse(readFileSync(tableFile, 'utf8')) : S.tableFor(speedArg);
const K = S.SKILLS;
const games = JSON.parse(readFileSync(file, 'utf8')).players;
const by = new Map();
for (const g of games) by.set(g.name, [...(by.get(g.name) ?? []), g]);

/** Partien eines Spielers → SkillRaw wie poolSkills (Verwerten = ahead aus skill-study.mjs) */
function raw(gs) {
	const stats = gs.map((g) => ({
		live: g.live,
		blunders: g.blunders,
		chances: g.chances,
		taken: g.taken,
		opening: g.opening,
		conversion: g.ahead,
		endgame: g.endgame,
		blunderLoss: { opening: 0, endgame: 0 },
		cnt: {
			safety: g.live,
			tactics: g.chances,
			opening: g.opening[1],
			conversion: g.ahead[1],
			endgame: g.endgame[1]
		}
	}));
	return S.poolSkills(stats);
}

const players = [...by.values()]
	.filter((gs) => gs.length >= 20)
	.map((gs) => ({
		rating: gs.reduce((s, g) => s + g.rating, 0) / gs.length,
		all: raw(gs.slice(0, 30)),
		a: raw(gs.filter((_, i) => i % 2 === 0).slice(0, 15)),
		b: raw(gs.filter((_, i) => i % 2 === 1).slice(0, 15))
	}));
console.log(`Spieler: ${players.length} (je ≥ 20 Partien, Hälften je bis 15)`);

// ── 1. TAU je Ecke: Vorhersage der anderen Hälfte ──
const GRID = Array.from({ length: 241 }, (_, i) => 300 + i * 10);
function predictiveLog(k, xa, na, xb, nb, prior, tau) {
	const lw = GRID.map((e) => {
		const va = S.sdAt(k, e, base) ** 2 / Math.max(1, na);
		return (
			-0.5 * ((xa - S.valueAt(k, e, base)) ** 2 / va + Math.log(va)) -
			0.5 * ((e - prior) / tau) ** 2
		);
	});
	const m = Math.max(...lw);
	const w = lw.map((x) => Math.exp(x - m));
	const tot = w.reduce((a, b) => a + b, 0);
	let p = 0;
	GRID.forEach((e, i) => {
		const vb = S.sdAt(k, e, base) ** 2 / Math.max(1, nb);
		p += ((w[i] / tot) * Math.exp((-0.5 * (xb - S.valueAt(k, e, base)) ** 2) / vb)) / Math.sqrt(vb);
	});
	return Math.log(Math.max(p, 1e-300));
}
const tau = {};
for (const k of K) {
	let best = null;
	for (let t = 50; t <= 1200; t += 50) {
		let s = 0;
		let n = 0;
		for (const p of players)
			for (const [x, y] of [
				[p.a, p.b],
				[p.b, p.a]
			]) {
				if (x[k].value === null || y[k].value === null || !x[k].n || !y[k].n) continue;
				s += predictiveLog(k, x[k].value, x[k].n, y[k].value, y[k].n, p.rating, t);
				n++;
			}
		if (!best || s > best.s) best = { t, s, n };
	}
	tau[k] = best.t;
	console.log(`TAU ${k}: ${best.t} (Paare ${best.n})`);
}

// ── 2. Mindestmengen: Median über 800–1400 (Rookie-Nutzer), damit kein einzelnes flaches Band entscheidet ──
const min = {};
for (const k of K) {
	const need = [800, 1000, 1200, 1400]
		.map((r) => {
			const slope = Math.abs(S.valueAt(k, r + 100, base) - S.valueAt(k, r - 100, base)) / 200;
			const sd = S.sdAt(k, r, base);
			return slope > 1e-9 ? ((0.2346 / tau[k] ** 2) * sd ** 2) / slope ** 2 : Infinity;
		})
		.sort((a, b) => a - b);
	min[k] = Math.max(10, Math.round((need[1] + need[2]) / 2 / 5) * 5);
}
console.log('MIN_SAMPLE:', JSON.stringify(min));

// ── 3./4. Spielniveau und Hebel – mit dieser Eichung ──
const table = S.registerCalibration(base, {
	meanCount: Object.fromEntries(K.map((k) => [k, 1])),
	tau,
	hidden: S.hiddenOf(S.tableFor(speedArg))
});
function stat(pairs) {
	const n = pairs.length;
	const ae = pairs.reduce((s, [x, y]) => s + Math.abs(x - y), 0) / n;
	const bias = pairs.reduce((s, [x, y]) => s + x - y, 0) / n;
	const mx = pairs.reduce((s, p) => s + p[0], 0) / n;
	const my = pairs.reduce((s, p) => s + p[1], 0) / n;
	let sxy = 0;
	let sxx = 0;
	let syy = 0;
	for (const [x, y] of pairs) {
		sxy += (x - mx) * (y - my);
		sxx += (x - mx) ** 2;
		syy += (y - my) ** 2;
	}
	return `n ${n} · r ${(sxy / Math.sqrt(sxx * syy)).toFixed(2)} · MAE ${Math.round(ae)} · Verzerrung ${Math.round(bias)}`;
}
const withMin = (r) => r; // MIN_SAMPLE aus skills.ts gilt im Code; hier nur Bericht
const lv = players
	.map((p) => [S.levelEstimate(withMin(p.all), table)?.mean, p.rating])
	.filter((x) => x[0] !== undefined);
const mean = players.reduce((s, p) => s + p.rating, 0) / players.length;
console.log('Raten (Mittelwert):', stat(players.map((p) => [mean, p.rating])));
console.log('Spielniveau (30 Partien):', stat(lv));
const lv15 = players
	.map((p) => [S.levelEstimate(p.a, table)?.mean, p.rating])
	.filter((x) => x[0] !== undefined);
console.log('Spielniveau (15 Partien):', stat(lv15));
for (const band of [
	[400, 1000],
	[1000, 1600],
	[1600, 2600]
]) {
	const sub = lv.filter(([, r]) => r >= band[0] && r < band[1]);
	if (sub.length >= 3) console.log(`  Band ${band[0]}–${band[1]}:`, stat(sub));
}
let same = 0;
let both = 0;
const dist = {};
for (const p of players) {
	const la = S.adviceFor(S.skillMirror(p.a, table, p.rating), p.a, table)[0];
	const lb = S.adviceFor(S.skillMirror(p.b, table, p.rating), p.b, table)[0];
	if (!la || !lb) continue;
	both++;
	if (la.skill === lb.skill) same++;
	for (const l of [la, lb]) dist[l.skill] = (dist[l.skill] ?? 0) + 1;
}
console.log('Hebel-Verteilung:', JSON.stringify(dist));
console.log(
	`Hebel gleich in beiden Hälften: ${same}/${both} (${Math.round((same / Math.max(1, both)) * 100)} %)`
);
// ── 5. Überschneidung: Abweichung je Ecke von der eigenen Wertung, Korrelation zwischen Ecken ──
const dev = (p, k) =>
	p.all[k].value === null
		? null
		: ((p.all[k].value - S.valueAt(k, p.rating, base)) / S.sdAt(k, p.rating, base)) *
			Math.sqrt(p.all[k].n);
const pairs = [];
for (let i = 0; i < K.length; i++)
	for (let j = i + 1; j < K.length; j++) {
		const xs = players
			.map((p) => [dev(p, K[i]), dev(p, K[j])])
			.filter(([a, b]) => a !== null && b !== null && Number.isFinite(a) && Number.isFinite(b));
		const n = xs.length;
		const mx = xs.reduce((s, x) => s + x[0], 0) / n;
		const my = xs.reduce((s, x) => s + x[1], 0) / n;
		let sxy = 0;
		let sxx = 0;
		let syy = 0;
		for (const [a, b] of xs) {
			sxy += (a - mx) * (b - my);
			sxx += (a - mx) ** 2;
			syy += (b - my) ** 2;
		}
		pairs.push(`${K[i]}–${K[j]} ${(sxy / Math.sqrt(sxx * syy)).toFixed(2)}`);
	}
console.log('Überschneidung bei gleicher Wertung (r):', pairs.join(', '));
console.log('TAU JSON:', JSON.stringify(tau));
