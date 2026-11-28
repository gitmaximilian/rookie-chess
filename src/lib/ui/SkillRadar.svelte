<script lang="ts">
	/**
	 * Skill-Penta als Zielscheibe (lib/training/skills.ts): Achsen in Elo von 400 (Mitte) bis 2000 (Rand),
	 * der kräftige Ring ist das Ziel 1600. Getönt ist die Lücke zwischen dir und dem Ring; die Ecke mit dem
	 * größten Hebel trägt die Aktionsfarbe. Der Balken auf jeder Speiche ist der 80-%-Bereich der Schätzung.
	 * Ecken ohne genug Daten sind hohl und stehen dort, wo sie ohne Messung stünden (deine Wertung).
	 */
	import type { Skill, SkillValue } from '#lib/training/skills.js';
	import { GOAL } from '#lib/training/strength.js';
	import { t } from '#lib/i18n/i18n.svelte.js';

	let {
		values,
		selected = null,
		lever = null,
		onSelect
	}: {
		values: SkillValue[];
		selected?: Skill | null;
		/** Ecke mit dem größten Hebel (Aktionsfarbe) */
		lever?: Skill | null;
		onSelect?: (s: Skill) => void;
	} = $props();

	const W = 360;
	const H = 290;
	const CX = W / 2;
	const CY = 146;
	const R = 112;
	const MIN = 400;
	const MAX = 2000;
	const n = $derived(values.length);

	const angle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
	const rOf = (elo: number) => (R * Math.max(0, Math.min(MAX, elo) - MIN)) / (MAX - MIN);
	const pt = (i: number, r: number) => ({
		x: CX + Math.cos(angle(i)) * r,
		y: CY + Math.sin(angle(i)) * r
	});
	const poly = (r: number) =>
		Array.from({ length: n }, (_, i) => pt(i, r))
			.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
			.join(' ');

	const known = (v: SkillValue) => v.elo !== null;
	const corners = $derived(values.map((v, i) => pt(i, rOf(known(v) ? v.elo! : v.prior))));
	/**
	 * Gefüllt wird nur, was gemessen ist: ein Keil zwischen zwei Nachbarecken nur, wenn beide Daten haben.
	 * Aufeinanderfolgende Keile werden zu einer Fläche (Mitte → Ecke a … Ecke b), damit keine Nähte entstehen.
	 */
	const xy = (p: { x: number; y: number }) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
	/** Flächen über die gemessenen Keile, für beliebige Eckpunkte (deine Form oder der Ring) */
	function runs(pts: { x: number; y: number }[]): string[] {
		const ok = values.map(known);
		if (ok.every(Boolean)) return [pts.map(xy).join(' ')];
		const out: string[] = [];
		// Start hinter einer offenen Ecke, damit eine Fläche nicht über den Anfang hinweg zerfällt
		const start = ok.findIndex((x) => !x);
		let run: number[] = [];
		for (let k = 1; k <= n; k++) {
			const i = (start + k) % n;
			if (ok[i]) run.push(i);
			if (!ok[i] || k === n) {
				if (run.length >= 2) out.push([`${CX},${CY}`, ...run.map((j) => xy(pts[j]))].join(' '));
				run = [];
			}
		}
		return out;
	}
	const fills = $derived(runs(corners));
	/** getönte Lücke nur, wo gemessen ist – offene Keile bleiben Papier („noch unbekannt“) */
	const gaps = $derived(runs(Array.from({ length: n }, (_, i) => pt(i, rOf(GOAL)))));
	/** Kanten: gestrichelt, wenn eine Ecke noch geschätzt ist */
	const edges = $derived(
		corners.map((p, i) => {
			const q = corners[(i + 1) % n];
			return { p, q, dashed: !known(values[i]) || !known(values[(i + 1) % n]) };
		})
	);
	const labels = $derived(
		values.map((_, i) => {
			const p = pt(i, R + 16);
			const c = Math.cos(angle(i));
			const s = Math.sin(angle(i));
			return {
				x: p.x,
				y: p.y + (s > 0.5 ? 12 : s < -0.5 ? -4 : 4),
				anchor: Math.abs(c) < 0.2 ? 'middle' : c > 0 ? 'start' : 'end'
			};
		})
	);
	/** Beschriftung des Zielrings an der Kante rechts oben */
	const ringTag = $derived.by(() => {
		const a = pt(0, rOf(GOAL));
		const b = pt(1, rOf(GOAL));
		return { x: (a.x + b.x) / 2 + 6, y: (a.y + b.y) / 2 - 6 };
	});
</script>

<figure class="radar">
	<svg
		viewBox="0 0 {W} {H}"
		role="group"
		aria-label="{t('skills.title')}: {values
			.map((v) => `${t(`skills.name.${v.skill}`)} ${v.elo ?? '–'}`)
			.join(', ')}"
	>
		<!-- Papier: der ganze Bereich bis 2000 -->
		<polygon class="paper" points={poly(R)} />
		<polygon class="grid" points={poly(rOf(1000))} />
		<!-- Ziel 1600: getönte Fläche = was bis zum Ziel fehlt, darauf deine Form -->
		{#each gaps as g, i (i)}<polygon class="goal-fill" points={g} />{/each}
		{#each values as v, i (v.skill)}
			{@const p = pt(i, R)}
			<line class="spoke" x1={CX} y1={CY} x2={p.x} y2={p.y} />
		{/each}
		<g class="shape-g">
			{#each fills as f, i (i)}<polygon class="shape" points={f} />{/each}
		</g>
		<polygon class="goal" points={poly(rOf(GOAL))} />
		<text class="ring-tag" x={ringTag.x} y={ringTag.y}>{GOAL}</text>

		{#each edges as e, i (i)}
			<line class="edge" class:dashed={e.dashed} x1={e.p.x} y1={e.p.y} x2={e.q.x} y2={e.q.y} />
		{/each}

		{#each values as v, i (v.skill)}
			{@const p = corners[i]}
			{@const l = labels[i]}
			<g
				class="vertex"
				class:on={selected === v.skill}
				class:hot={lever === v.skill}
				role="button"
				tabindex="0"
				aria-pressed={selected === v.skill}
				aria-label="{t(`skills.name.${v.skill}`)}: {v.elo ?? t('skills.open')}"
				data-testid="skill-{v.skill}"
				onclick={() => onSelect?.(v.skill)}
				onkeydown={(e) =>
					(e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect?.(v.skill))}
			>
				<circle class="hit" cx={p.x} cy={p.y} r="20" />
				<circle class="hit" cx={l.x} cy={l.y} r="30" />
				<circle
					class="dot"
					class:empty={!known(v)}
					cx={p.x}
					cy={p.y}
					r={lever === v.skill ? 6.5 : 5}
				/>
				<!-- nur der Name: die Zahlen stehen in der Liste darunter -->
				<text x={l.x} y={l.y} text-anchor={l.anchor} class="lbl" class:open={!known(v)}
					>{t(`skills.name.${v.skill}`)}</text
				>
			</g>
		{/each}
	</svg>
	<figcaption class="legend">
		<span><i class="lg-gap"></i>{t('skills.legendGap')}</span>
		{#if values.some((v) => !known(v))}<span><i class="lg-open"></i>{t('skills.legendOpen')}</span
			>{/if}
	</figcaption>
</figure>

<style>
	.radar {
		margin: 0 auto;
		width: 100%;
		max-width: 420px;
	}

	svg {
		display: block;
		width: 100%;
		height: auto;
		overflow: visible;
	}

	.paper {
		fill: color-mix(in srgb, var(--surface) 55%, transparent);
		stroke: color-mix(in srgb, var(--tone-ink, var(--c-coach)) 18%, transparent);
		stroke-width: 1;
		stroke-linejoin: round;
	}

	.grid {
		fill: none;
		stroke: color-mix(in srgb, var(--tone-ink, var(--c-coach)) 14%, transparent);
		stroke-width: 1;
	}

	.spoke {
		stroke: color-mix(in srgb, var(--tone-ink, var(--c-coach)) 14%, transparent);
		stroke-width: 1;
	}

	/* die Lücke bis 1600: warm getönt, deine Form deckt den erreichten Teil ab */
	.goal-fill {
		fill: color-mix(in srgb, var(--accent) 20%, transparent);
	}

	.goal {
		fill: none;
		stroke: var(--tile-text, var(--text));
		stroke-width: 2;
		stroke-linejoin: round;
	}

	.ring-tag {
		font-family: var(--font-num);
		font-size: 13px;
		font-weight: 650;
		fill: var(--tile-text, var(--text));
	}

	/* ein ruhiger Auftritt: die Form wächst einmal aus der Mitte */
	.shape-g {
		transform-box: view-box;
		transform-origin: 180px 146px;
		animation: grow 520ms var(--ease-out, ease-out) both;
	}

	@keyframes grow {
		from {
			transform: scale(0.82);
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.shape-g {
			animation: none;
		}
	}

	.shape {
		fill: color-mix(in srgb, var(--tone-ink, var(--c-coach)) 30%, var(--tone-bg, var(--surface)));
		stroke: none;
	}

	.edge {
		stroke: var(--tone-ink, var(--c-coach));
		stroke-width: 2;
		stroke-linecap: round;
	}

	.edge.dashed {
		stroke-dasharray: 3 4;
		stroke-width: 1.5;
	}

	.hit {
		fill: transparent;
	}

	.vertex {
		cursor: pointer;
		outline: none;
	}

	.dot {
		fill: var(--tone-ink, var(--c-coach));
		stroke: var(--tone-bg, var(--surface));
		stroke-width: 2;
	}

	.dot.empty {
		fill: var(--tone-bg, var(--surface));
		stroke: var(--tone-ink, var(--c-coach));
		stroke-width: 1.5;
	}

	.hot .dot:not(.empty) {
		fill: var(--accent);
	}

	.vertex.on .dot,
	.vertex:focus-visible .dot {
		stroke: var(--tile-text, var(--text));
	}

	.vertex.on .lbl,
	.vertex:focus-visible .lbl {
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	.lbl {
		font-size: 13.5px;
		font-weight: 650;
		fill: var(--tile-text, var(--text));
	}

	.lbl.open {
		fill: var(--tile-text-2, var(--text-2));
		font-weight: 500;
	}

	.hot .lbl {
		fill: var(--accent-strong);
	}

	.legend {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0.25rem 1rem;
		margin-top: 0.1rem;
		font-size: 0.78rem;
		color: var(--tile-text-2, var(--text-2));
	}

	.legend span {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
	}

	.legend i {
		display: inline-block;
		width: 14px;
		height: 10px;
		border-radius: 3px;
	}

	.lg-gap {
		background: color-mix(in srgb, var(--accent) 20%, transparent);
		border: 2px solid var(--tile-text, var(--text));
	}

	.lg-open {
		width: 10px !important;
		border-radius: 50% !important;
		border: 1.5px solid var(--tone-ink, var(--c-coach));
	}
</style>
