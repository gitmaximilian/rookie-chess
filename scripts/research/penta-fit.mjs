/**
 * Eichung des Skill-Pentas, Fassung 28.11.2026 (lib/training/skills.ts): Bandwerte, Messrauschen und
 * Trennschärfe je Fähigkeit aus skill-study.mjs.
 *
 *   node scripts/research/penta-fit.mjs <eichung.json>
 *
 * - mean: gepoolter Wert je Wertungsband, monoton geglättet (Sicherheit fallend, sonst steigend)
 * - sd:   Streuung des gepoolten Werts einer Stichprobe, umgerechnet auf eine Einheit (sd/√n ergibt die
 *         Streuung bei n Einheiten) – per Bootstrap aus Partien desselben Bands, also mit dem echten
 *         Partie-zu-Partie-Rauschen
 * - lpm:  verlorene Gewinnchance pro Zug je Kategorie (für shareAt, wie skill-fit.mjs)
 * - Trennschärfe: Elo-Streuung einer Ecke aus 15 Partien (Rauschen ÷ Steigung) bei 800, 1200, 1600 –
 *   je kleiner, desto besser trennt die Ecke die Niveaus. Entscheidet über die Wahl der Ecken.
 */
import { readFileSync } from 'node:fs';

const { players } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const acc = (sum, n) =>
	n ? Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * (sum / n) * 50) - 3.1669)) : null;

/** Messgrößen: Wert aus gepoolten Rohsummen und die Einheit, in der die Stichprobe zählt */
const M = {
	safety: { v: (s) => (s.live ? (s.blunders / s.live) * 30 : null), n: (s) => s.live, up: false },
	tactics: { v: (s) => (s.chances ? (s.taken / s.chances) * 100 : null), n: (s) => s.chances },
	opening: { v: (s) => acc(...s.opening), n: (s) => s.opening[1] },
	strategy: { v: (s) => acc(...s.strategy), n: (s) => s.strategy[1] },
	endgame: { v: (s) => acc(...s.endgame), n: (s) => s.endgame[1] },
	openingClean: { v: (s) => acc(...s.openingClean), n: (s) => s.openingClean[1] },
	endgameClean: { v: (s) => acc(...s.endgameClean), n: (s) => s.endgameClean[1] },
	ahead: { v: (s) => acc(...s.ahead), n: (s) => s.ahead[1] },
	aheadClean: { v: (s) => acc(...s.aheadClean), n: (s) => s.aheadClean[1] },
	conversion: {
		v: (s) => (s.wonPos ? (s.converted / s.wonPos) * 100 : null),
		n: (s) => s.wonPos
	}
};
const KEYS = Object.keys(M);
const PAIRS = [
	'opening',
	'strategy',
	'endgame',
	'openingClean',
	'endgameClean',
	'ahead',
	'aheadClean'
];

function pool(ps) {
	const s = { live: 0, blunders: 0, chances: 0, taken: 0, wonPos: 0, converted: 0 };
	for (const k of PAIRS) s[k] = [0, 0];
	for (const p of ps) {
		for (const k of Object.keys(s))
			if (Array.isArray(s[k])) {
				s[k][0] += (p[k] ?? [0, 0])[0];
				s[k][1] += (p[k] ?? [0, 0])[1];
			} else s[k] += p[k];
	}
	return s;
}

const bandOf = (r) => (r >= 2600 ? 2600 : Math.floor(r / 200) * 200);
const bands = [...new Set(players.map((p) => bandOf(p.rating)))]
	.filter((b) => players.filter((p) => bandOf(p.rating) === b).length >= 50)
	.sort((a, b) => a - b);
const byBand = bands.map((b) => players.filter((p) => bandOf(p.rating) === b));
const R = byBand.map((ps) => Math.round(ps.reduce((a, p) => a + p.rating, 0) / ps.length));

function isotonic(xs, increasing) {
	const v = increasing ? [...xs] : xs.map((x) => -x);
	const blocks = v.map((x) => ({ sum: x, n: 1 }));
	for (let i = 0; i < blocks.length - 1;) {
		if (blocks[i].sum / blocks[i].n > blocks[i + 1].sum / blocks[i + 1].n) {
			blocks[i] = { sum: blocks[i].sum + blocks[i + 1].sum, n: blocks[i].n + blocks[i + 1].n };
			blocks.splice(i + 1, 1);
			if (i > 0) i--;
		} else i++;
	}
	const out = blocks.flatMap((b) => Array(b.n).fill(b.sum / b.n));
	return increasing ? out : out.map((x) => -x);
}

/**
 * Flache Stufen der monotonen Glättung (mehrere Bänder mit genau demselben Wert) sind ein Artefakt des
 * Rauschens: Jede Stufe bekommt ihren Wert in der Mitte, dazwischen wird linear verbunden. So steigt jede
 * Kurve stetig, und keine Wertung liegt auf einem Plateau, auf dem sich nichts messen ließe (28.11.2026:
 * Endspiel 1300–1500 war flach, die Ecke blieb dort für immer leer).
 */
function deplateau(xs) {
	const centers = [];
	for (let i = 0; i < xs.length; ) {
		let j = i;
		while (j + 1 < xs.length && xs[j + 1] === xs[i]) j++;
		centers.push({ at: (i + j) / 2, v: xs[i] });
		i = j + 1;
	}
	if (centers.length < 2) return xs;
	return xs.map((x, i) => {
		if (i <= centers[0].at) return centers[0].v;
		if (i >= centers.at(-1).at) return centers.at(-1).v;
		const k = centers.findIndex((c) => c.at >= i);
		const a = centers[k - 1];
		const b = centers[k];
		return a.v + ((i - a.at) / (b.at - a.at)) * (b.v - a.v);
	});
}

let seed = 2811;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

const mean = {};
const sd = {};
const perGame = {};
for (const k of KEYS) {
	const raw = byBand.map((ps) => M[k].v(pool(ps)));
	mean[k] = deplateau(isotonic(raw, M[k].up !== false));
	perGame[k] = byBand.map((ps) => ps.reduce((a, p) => a + M[k].n(pool([p])), 0) / ps.length);
	// Bootstrap: Stichproben von 15 Partien aus dem Band → Streuung je Einheit
	sd[k] = byBand.map((ps) => {
		const vals = [];
		const ns = [];
		for (let t = 0; t < 400; t++) {
			const pick = Array.from({ length: 15 }, () => ps[Math.floor(rnd() * ps.length)]);
			const s = pool(pick);
			const v = M[k].v(s);
			if (v === null) continue;
			vals.push(v);
			ns.push(M[k].n(s));
		}
		const m = vals.reduce((a, b) => a + b, 0) / vals.length;
		const v = vals.reduce((a, b) => a + (b - m) ** 2, 0) / (vals.length - 1);
		const n = ns.reduce((a, b) => a + b, 0) / ns.length;
		return Math.sqrt(v * n);
	});
}

// Steigung des Mittelwerts bei r (über ±200) und Elo-Streuung aus 15 Partien
const at = (xs, r) => {
	if (r <= R[0]) return xs[0];
	if (r >= R.at(-1)) return xs.at(-1);
	const i = R.findIndex((x) => x >= r);
	const f = (r - R[i - 1]) / (R[i] - R[i - 1]);
	return xs[i - 1] + f * (xs[i] - xs[i - 1]);
};
console.log('Trennschärfe: Elo-Streuung einer Ecke aus 15 Partien (kleiner = besser)');
console.log('| Ecke | Einheiten/Partie (1200) | 800 | 1200 | 1600 |');
console.log('|---|---|---|---|---|');
for (const k of KEYS) {
	const cells = [800, 1200, 1600].map((r) => {
		const slope = Math.abs(at(mean[k], r + 200) - at(mean[k], r - 200)) / 400;
		const noise = at(sd[k], r) / Math.sqrt(15 * at(perGame[k], r));
		return slope > 1e-9 ? Math.round(noise / slope) : '∞';
	});
	console.log(`| ${k} | ${at(perGame[k], 1200).toFixed(1)} | ${cells.join(' | ')} |`);
}

// Verlust pro Zug je Kategorie (für shareAt) – wie skill-fit.mjs
const CATS = ['safety', 'tactics', 'opening', 'strategy', 'endgame'];
const lpm = {};
for (const k of CATS)
	lpm[k] = isotonic(
		byBand.map(
			(ps) =>
				(ps.reduce((a, p) => a + p.lost[k], 0) /
					Math.max(
						1,
						ps.reduce((a, p) => a + p.cnt[k], 0)
					)) *
				100
		),
		false
	);
const meanCount = Object.fromEntries(
	CATS.map((k) => [
		k,
		+(
			byBand.reduce((a, ps) => a + ps.reduce((b, p) => b + p.cnt[k], 0) / ps.length, 0) /
			byBand.length
		).toFixed(1)
	])
);

const rows = R.map((r, i) => {
	const row = { r };
	for (const k of KEYS) {
		row[k] = +mean[k][i].toFixed(k === 'safety' ? 2 : 1);
		row[`${k}Sd`] = +sd[k][i].toFixed(2);
	}
	row.lpm = Object.fromEntries(CATS.map((k) => [k, +lpm[k][i].toFixed(3)]));
	return row;
});
console.log('\nBänder:', R.join(', '));
console.log('meanCount:', JSON.stringify(meanCount));
// Tabelle für lib/training/skills.ts: Verwerten = Genauigkeit im Vorteil (trennt besser als Stellungsspiel)
const APP = {
	safety: 'safety',
	tactics: 'tactics',
	opening: 'opening',
	conversion: 'ahead',
	endgame: 'endgame'
};
// Verlust im Vorteil ohne Patzer (die zählen schon bei Sicherheit) – für shareAt
const aheadLpm = byBand.map(
	(ps) =>
		(ps.reduce((a, p) => a + (p.aheadClean ?? p.ahead)[0], 0) /
			Math.max(
				1,
				ps.reduce((a, p) => a + (p.aheadClean ?? p.ahead)[1], 0)
			)) *
		50
);
const aheadLpmIso = isotonic(aheadLpm, false);
const app = R.map((r, i) => ({
	r,
	...Object.fromEntries(
		Object.entries(APP).map(([k, m]) => [k, +mean[m][i].toFixed(k === 'safety' ? 2 : 1)])
	),
	sd: Object.fromEntries(Object.entries(APP).map(([k, m]) => [k, +sd[m][i].toFixed(2)])),
	lpm: {
		safety: rows[i].lpm.safety,
		tactics: rows[i].lpm.tactics,
		opening: rows[i].lpm.opening,
		conversion: +aheadLpmIso[i].toFixed(3),
		endgame: rows[i].lpm.endgame
	}
}));
const aheadCount =
	byBand.reduce((a, ps) => a + ps.reduce((b, p) => b + p.ahead[1], 0) / ps.length, 0) /
	byBand.length;
console.log('meanCount.conversion:', aheadCount.toFixed(1));
console.log('\nAPP:');
console.log(JSON.stringify(app));
