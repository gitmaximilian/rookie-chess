<script lang="ts">
	/**
	 * Skill-Penta (lib/training/skills.ts): Zielscheibe mit dem 1600-Ring, darunter die Ecken nach Lücke
	 * sortiert. Antippen (Ecke oder Zeile) öffnet die Messung und den nächsten Schritt. Den einen Rat für
	 * die größte Lücke nennt die Schwerpunkt-Karte darunter.
	 */
	import { resolve } from '$app/paths';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import SkillRadar from '#lib/ui/SkillRadar.svelte';
	import {
		valueAt,
		SKILL_TABLE,
		type SkillTable,
		type Advice,
		type Skill,
		type SkillValue
	} from '#lib/training/skills.js';
	import { GOAL } from '#lib/training/strength.js';
	import { t } from '#lib/i18n/i18n.svelte.js';
	import { eloFor } from '#lib/training/platforms.js';

	let {
		values,
		advice,
		rating = null,
		blunderShare = { opening: null, endgame: null },
		table = SKILL_TABLE,
		chesscom = false
	}: {
		values: SkillValue[];
		advice: Advice[];
		/** deine Wertung in diesem Tempo (Lichess-Skala) – Ausgangspunkt jeder Ecke */
		rating?: number | null;
		/** Anteil der Patzer am Verlust in Eröffnung und Endspiel */
		blunderShare?: { opening: number | null; endgame: number | null };
		/** Eichung des gewählten Tempos (lib/training/skillTables.ts) */
		table?: SkillTable;
		/** nur Chess.com verknüpft: Elo-Angaben zusätzlich auf der Chess.com-Skala */
		chesscom?: boolean;
	} = $props();

	let chosen = $state<Skill | null>(null);
	const lever = $derived(advice[0]?.gain ? advice[0].skill : null);

	/** Liste: gemessene Ecken nach Abstand zu 1600 (Hebel zuerst), dann die offenen */
	const rows = $derived(
		[...values].sort((a, b) => {
			if (a.skill === lever) return -1;
			if (b.skill === lever) return 1;
			if ((a.elo === null) !== (b.elo === null)) return a.elo === null ? 1 : -1;
			return (a.elo ?? 0) - (b.elo ?? 0);
		})
	);
	const MIN = 400;
	const MAX = 2000;
	const pos = (elo: number) => Math.max(0, Math.min(100, ((elo - MIN) / (MAX - MIN)) * 100));

	const measured = $derived(values.filter((x) => x.elo !== null).length);
	const fmt = (s: Skill, x: number) =>
		s === 'safety'
			? x.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
			: String(Math.round(x));
	const viaSafety = $derived(advice.some((a) => a.skill === chosen && a.viaSafety));
	const blunderPct = $derived(
		chosen === 'opening' || chosen === 'endgame' ? Math.round((blunderShare[chosen] ?? 0) * 100) : 0
	);
	const ctaSkill = $derived<Skill>(viaSafety ? 'safety' : (chosen ?? 'safety'));

	const HREF: Record<Skill, string> = {
		safety: '/puzzles/safety',
		tactics: '/puzzles',
		opening: '/learn/openings',
		conversion: '/puzzles?theme=crushing',
		endgame: '/learn/endgame'
	};
	function pick(s: Skill) {
		chosen = chosen === s ? null : s;
		if (!chosen) return;
		// aus dem Bild angetippt: die geöffnete Zeile in Sicht holen (ohne Sprung, wenn sie schon sichtbar ist)
		const id = chosen;
		requestAnimationFrame(() =>
			document
				.querySelector(`[data-testid="skill-row-${id}"]`)
				?.closest('li')
				?.scrollIntoView({
					block: 'nearest',
					behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
				})
		);
	}
</script>

{#snippet detailCard(v: SkillValue)}
	<div class="detail card" data-testid="skill-detail">
		<h3>{t(`skills.name.${v.skill}`)}</h3>
		<p class="d-what">{t(`skills.what.${v.skill}`)}</p>

		{#if v.elo !== null && v.value !== null}
			<p class="d-you">
				<span>{t(`skills.unit.${v.skill}`, { v: fmt(v.skill, v.value) })}</span>
				<span class="d-ref"
					>{t('skills.atGoal', { v: fmt(v.skill, valueAt(v.skill, GOAL, table)) })}</span
				>
			</p>
			<p class="d-elo">
				{t('skills.eloRange', {
					elo: eloFor(v.elo, chesscom),
					low: eloFor(v.low ?? v.elo, chesscom),
					high: eloFor(v.high ?? v.elo, chesscom)
				})}
			</p>
		{:else if v.hidden}
			<p class="d-need" data-testid="skill-hidden">{t('skills.hiddenSpeed')}</p>
		{:else}
			<p class="d-need">{t('skills.needMoreShort', { n: v.missingGames })}</p>
		{/if}

		<div class="next" data-testid="skill-next">
			<p>
				{#if viaSafety}
					<span data-testid="skill-via-safety"
						>{t('skills.viaSafetyShort', { pct: blunderPct })}</span
					>
				{:else}
					{t(`skills.howShort.${v.skill}`)}
				{/if}
			</p>
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- HREF wird hier aufgelöst -->
			<a class="btn small" href={resolve(HREF[ctaSkill] as '/')}
				>{t(`skills.cta.${ctaSkill}`)} <ArrowRight size={15} /></a
			>
		</div>

		<details class="more">
			<summary>{t('skills.calcTitle')} <ChevronDown size={16} /></summary>
			<p>{t(`skills.calc.${v.skill}`)}</p>
			{#if v.games > 0}<p>
					{t('skills.calcSample', {
						games: v.games,
						what: t(`skills.sample.${v.skill}`, { n: v.n }),
						min: v.need
					})}
				</p>{/if}
			<p class="note">{t(rating ? 'skills.noteRating' : 'skills.noteLevel')}</p>
		</details>
	</div>
{/snippet}

<section class="penta" data-testid="skill-penta">
	<header class="ph">
		<h2>{t('skills.title')}</h2>
		{#if rating}<span class="rating">{t('skills.rating', { elo: eloFor(rating, chesscom) })}</span
			>{/if}
	</header>

	<div class="body">
		<SkillRadar {values} selected={chosen} {lever} onSelect={pick} />

		<!-- dieselben Ecken als Liste: nach Lücke zu 1600, mit Bereich – auch für Tastatur und Screenreader -->
		<ul class="gaps" aria-label={t('skills.gapList')}>
			{#each rows as x (x.skill)}
				<li>
					<button
						class="row"
						class:hot={x.skill === lever}
						class:on={chosen === x.skill}
						aria-expanded={chosen === x.skill}
						onclick={() => pick(x.skill)}
						data-testid="skill-row-{x.skill}"
					>
						<span class="name">{t(`skills.name.${x.skill}`)}</span>
						{#if x.elo !== null}
							<span class="track" aria-hidden="true">
								{#if x.low !== null && x.high !== null}
									<i
										class="band"
										style:left="{pos(x.low)}%"
										style:width="{pos(x.high) - pos(x.low)}%"
									></i>
								{/if}
								<i class="fill" style:width="{pos(x.elo)}%"></i>
								<i class="goal" style:left="{pos(GOAL)}%"></i>
							</span>
							<b class="num">{x.elo}</b>
						{:else}
							<!-- noch offen: statt Balken steht, was fehlt -->
							<small class="open"
								>{x.hidden ? '–' : t('skills.needGames', { n: x.missingGames })}</small
							>
						{/if}
					</button>
					<!-- die Erklärung öffnet sich direkt unter der Zeile, nicht am Ende der Liste -->
					{#if chosen === x.skill}{@render detailCard(x)}{/if}
				</li>
			{/each}
		</ul>
	</div>
	{#if measured < 3 && values.some((x) => x.n > 0)}
		<p class="few" data-testid="penta-few">{t('skills.fewCorners')}</p>
	{/if}
</section>

<style>
	.penta {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}

	.ph {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 1rem;
	}

	.ph h2 {
		font-size: 1.25rem;
	}

	.rating {
		font-family: var(--font-num);
		font-size: 0.9rem;
		font-weight: 600;
		color: var(--tile-text-2, var(--text-2));
	}

	.body {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}

	/* breit: Bild links, Liste rechts */
	@media (min-width: 760px) {
		.body {
			display: grid;
			grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
			align-items: start;
			gap: 1.5rem;
		}
	}

	.gaps {
		display: flex;
		flex-direction: column;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.row {
		display: grid;
		grid-template-columns: 6.6rem minmax(0, 1fr) 3.4rem;
		align-items: center;
		gap: 0.7rem;
		width: 100%;
		min-height: 44px;
		padding: 0.25rem 0.5rem;
		border: none;
		border-radius: 12px;
		background: none;
		color: var(--tile-text, var(--text));
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.row.on {
		background: color-mix(in srgb, var(--surface) 60%, transparent);
	}

	.row:focus-visible {
		outline: 2px solid var(--tone-ink, var(--c-coach));
		outline-offset: 1px;
	}

	.name {
		font-size: 0.9rem;
		font-weight: 650;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.track {
		position: relative;
		height: 10px;
		border-radius: 99px;
		background: color-mix(in srgb, var(--surface) 65%, transparent);
	}

	.track i {
		position: absolute;
		top: 0;
		bottom: 0;
		border-radius: 99px;
	}

	.fill {
		left: 0;
		background: var(--tone-ink, var(--c-coach));
	}

	.band {
		background: color-mix(in srgb, var(--tone-ink, var(--c-coach)) 30%, transparent);
	}

	.hot .fill {
		background: var(--accent);
	}

	.hot .band {
		background: color-mix(in srgb, var(--accent) 30%, transparent);
	}

	/* das Ziel: ein Strich bei 1600, wie der Ring im Bild */
	.goal {
		top: -4px !important;
		bottom: -4px !important;
		width: 2px;
		margin-left: -1px;
		border-radius: 1px !important;
		background: var(--tile-text, var(--text));
	}

	.row b {
		font-family: var(--font-num);
		font-size: 1rem;
		font-weight: 600;
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	.hot b {
		color: var(--accent-strong);
	}

	.open {
		grid-column: 2 / -1;
		white-space: nowrap;
		font-size: 0.75rem;
		font-weight: 500;
		color: var(--tile-text-2, var(--text-2));
	}

	.few {
		font-size: 0.85rem;
		line-height: 1.4;
		color: var(--tile-text-2, var(--text-2));
		text-align: center;
	}

	.detail {
		margin: 0.15rem 0 0.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding: 1rem 1.1rem;
		color: var(--text);
	}

	.detail h3 {
		font-size: 1.1rem;
	}

	.d-what {
		font-size: 0.9rem;
		line-height: 1.4;
		color: var(--text-2);
	}

	.d-you {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.2rem 0.8rem;
		font-family: var(--font-num);
		font-size: 1.15rem;
		font-weight: 650;
	}

	.d-ref {
		font-size: 0.88rem;
		font-weight: 500;
		color: var(--text-2);
	}

	.d-elo {
		font-size: 0.9rem;
		color: var(--text-2);
	}

	.d-need {
		font-weight: 600;
		color: var(--text-2);
	}

	.next {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		padding: 0.75rem 0.85rem;
		border-radius: 14px;
		background: var(--surface-2);
	}

	.next p {
		flex: 1 1 14rem;
		font-weight: 600;
		line-height: 1.35;
	}

	.more summary {
		display: flex;
		align-items: center;
		gap: 0.3rem;
		min-height: 44px;
		list-style: none;
		cursor: pointer;
		font-weight: 600;
		color: var(--text-2);
	}

	.more summary::-webkit-details-marker {
		display: none;
	}

	.more summary :global(svg) {
		transition: transform 0.2s;
	}

	.more[open] summary :global(svg) {
		transform: rotate(180deg);
	}

	.more p {
		margin-top: 0.4rem;
		font-size: 0.88rem;
		line-height: 1.45;
		color: var(--text-2);
	}

	.more .note {
		font-size: 0.76rem;
		color: var(--text-3);
	}

	@media (prefers-reduced-motion: reduce) {
		.more summary :global(svg) {
			transition: none;
		}
	}
</style>
