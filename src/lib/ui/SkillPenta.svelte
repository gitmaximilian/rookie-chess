<script lang="ts">
	/**
	 * Skill-Penta (lib/training/skills.ts): zuerst die Antwort – deine größte Lücke zu 1600 und ein Knopf –,
	 * darunter das Fünfeck als ruhiger Beleg. Zahlen je Fähigkeit erst nach Antippen einer Ecke.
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
	import { eloFor, toChessCom } from '#lib/training/platforms.js';

	let {
		values,
		advice,
		ratingShown = null,
		level = null,
		speed = 'rapid',
		blunderShare = { opening: null, endgame: null },
		table = SKILL_TABLE,
		chesscom = false
	}: {
		values: SkillValue[];
		advice: Advice[];
		/** deine Wertung, wie sie auf Lichess bzw. Chess.com steht */
		ratingShown?: { value: number; source: 'lichess' | 'chesscom' } | null;
		/** Skill-Level: das Niveau aus allen fünf Ecken zusammen (Lichess-Skala) */
		level?: { elo: number } | null;
		/** gewähltes Tempo (für die Beschriftung der Wertung) */
		speed?: string;
		/** Anteil der Patzer am Verlust in Eröffnung und Endspiel */
		blunderShare?: { opening: number | null; endgame: number | null };
		/** Eichung des gewählten Tempos (lib/training/skillTables.ts) */
		table?: SkillTable;
		/** nur Chess.com verknüpft: Elo-Angaben zusätzlich auf der Chess.com-Skala */
		chesscom?: boolean;
	} = $props();

	let chosen = $state<Skill | null>(null);
	/** Skill-Level auf der Skala deiner Plattform, damit beide Zahlen vergleichbar sind */
	const levelShown = $derived(
		level ? (ratingShown?.source === 'chesscom' ? toChessCom(level.elo) : level.elo) : null
	);
	const delta = $derived(
		levelShown !== null && ratingShown ? levelShown - ratingShown.value : null
	);

	const fmt = (s: Skill, x: number) =>
		s === 'safety'
			? x.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
			: String(Math.round(x));
	const top = $derived(advice[0]?.gain ? advice[0] : null);
	const topElo = $derived(top ? (values.find((x) => x.skill === top.skill)?.elo ?? null) : null);
	const topCta = $derived<Skill | null>(top ? (top.viaSafety ? 'safety' : top.skill) : null);
	const topPct = $derived(
		top && (top.skill === 'opening' || top.skill === 'endgame')
			? Math.round((blunderShare[top.skill] ?? 0) * 100)
			: 0
	);
	const viaSafety = $derived(advice.some((a) => a.skill === chosen && a.viaSafety));

	/** Vergleichsleiter: typische Werte von Lichess-Spielern je Stärke, dein Wert dazwischen eingereiht */
	const LADDER = [2000, 1600, 1200, 800];
	type Rung = { elo: number | null; value: number; you?: boolean };
	function ladder(v: SkillValue): Rung[] {
		const rungs: Rung[] = LADDER.map((elo) => ({ elo, value: valueAt(v.skill, elo, table) }));
		if (v.elo === null || v.value === null) return rungs;
		const i = rungs.findIndex((r) => (r.elo ?? 0) <= v.elo!);
		rungs.splice(i < 0 ? rungs.length : i, 0, { elo: null, value: v.value, you: true });
		return rungs;
	}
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
		// die Zahlen erscheinen unter dem Bild: in Sicht holen, ohne Sprung, wenn sie schon sichtbar sind
		requestAnimationFrame(() =>
			document.querySelector('[data-testid="skill-detail"]')?.scrollIntoView({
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

		<!-- die Rechnung in einfach: dein Wert neben dem typischen Wert von Spielern dieser Stärke -->
		<div class="ladder" data-testid="skill-ladder">
			<span class="l-head">{t(`skills.measure.${v.skill}`)}</span>
			<ol>
				{#each ladder(v) as r, i (i)}
					<li class:you={r.you} class:goal={r.elo === GOAL}>
						<span class="l-who"
							>{r.you
								? t('skills.ladderYou')
								: t('skills.ladderAt', { elo: eloFor(r.elo!, chesscom) })}{#if r.elo === GOAL}<em
									>{t('skills.ladderGoal')}</em
								>{/if}</span
						>
						<b class="num">{fmt(v.skill, r.value)}</b>
					</li>
				{/each}
			</ol>
		</div>

		{#if v.elo !== null && v.value !== null}
			{#if v.uncertain}<p class="d-unsure" data-testid="skill-uncertain">
					{t('skills.uncertain')}
				</p>{/if}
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
			<p>{t('skills.calcSimple')}</p>
			<p>{t(`skills.calc.${v.skill}`)}</p>
			{#if v.games > 0}<p>
					{t('skills.calcSample', {
						games: v.games,
						what: t(`skills.sample.${v.skill}`, { n: v.n }),
						min: v.need
					})}
				</p>{/if}
			<p class="note">{t('skills.noteLevel')}</p>
		</details>
	</div>
{/snippet}

<section class="penta" data-testid="skill-penta">
	<header class="ph">
		<h2>{t('skills.title')}</h2>
	</header>

	<!-- zwei Zahlen nebeneinander: was deine Partien zeigen, und was deine Wertung sagt -->
	{#if levelShown !== null || ratingShown}
		<div class="compare" data-testid="penta-compare">
			{#if levelShown !== null}
				<div class="cell">
					<span class="c-lbl">{t('skills.levelLabel')}</span>
					<b class="num">{levelShown}</b>
					<span class="c-sub"
						>{delta === null || Math.abs(delta) < 25
							? t('skills.levelSub')
							: t(delta > 0 ? 'skills.levelAbove' : 'skills.levelBelow', {
									n: Math.abs(delta)
								})}</span
					>
				</div>
			{/if}
			{#if ratingShown}
				<div class="cell">
					<span class="c-lbl"
						>{t(`skills.platform.${ratingShown.source}`)} {t(`skills.speed.${speed}`)}</span
					>
					<b class="num">{ratingShown.value}</b>
					<span class="c-sub">{t('skills.ratingSub')}</span>
				</div>
			{/if}
		</div>
	{/if}

	<div class="body">
		<div class="pic">
			<SkillRadar {values} selected={chosen} lever={top?.skill ?? null} onSelect={pick} />
			<!-- was die Formen und Farben bedeuten – erst auf Wunsch -->
			<details class="read" data-testid="penta-read">
				<summary>{t('skills.readTitle')} <ChevronDown size={16} /></summary>
				<ul>
					<li><i class="k k-num">1350</i>{t('skills.read.number')}</li>
					<li><i class="k k-ring"></i>{t('skills.read.ring')}</li>
					<li><i class="k k-you"></i>{t('skills.read.you')}</li>
					<li><i class="k k-gap"></i>{t('skills.read.gap')}</li>
					<li><i class="k k-hot"></i>{t('skills.read.hot')}</li>
					<li><i class="k k-num unsure">≈</i>{t('skills.read.unsure')}</li>
					<li><i class="k k-open"></i>{t('skills.read.open')}</li>
				</ul>
				<p>{t('skills.read.tap')}</p>
			</details>
		</div>

		<div class="side">
			{#if top && topCta}
				<!-- die größte Lücke: eine Karte, ein Satz, ein Knopf -->
				<div class="answer" data-testid="skill-answer">
					<span class="a-lbl">{t('skills.gapLabel')}</span>
					<p class="a-name">
						{t(`skills.name.${top.skill}`)}
						{#if topElo !== null}<b class="num">{topElo}</b>{/if}
					</p>
					<p class="a-why">
						{#if top.viaSafety}
							<span data-testid="skill-via-safety"
								>{t('skills.viaSafetyShort', { pct: topPct })}</span
							>
						{:else}
							{t(`skills.howShort.${top.skill}`)}
						{/if}
					</p>
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- HREF wird hier aufgelöst -->
					<a class="btn small" href={resolve(HREF[topCta] as '/')}
						>{t(`skills.cta.${topCta}`)} <ArrowRight size={15} /></a
					>
				</div>
			{:else if values.some((x) => x.n > 0)}
				<p class="few" data-testid="penta-few">{t('skills.fewCorners')}</p>
			{/if}
			{#if chosen}{@render detailCard(values.find((x) => x.skill === chosen)!)}{/if}
		</div>
	</div>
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
			align-items: center;
			gap: 2rem;
			gap: 1.5rem;
		}
	}

	/* die Lücken-Karte: Papier auf der Pastellkachel, Name groß, Elo in der Aktionsfarbe */
	.answer {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.3rem;
		padding: 0.9rem 1rem;
		border-radius: 18px;
		background: color-mix(in srgb, var(--surface) 72%, transparent);
	}

	.a-lbl {
		font-size: 0.82rem;
		font-weight: 600;
		color: var(--tile-text-2, var(--text-2));
	}

	.a-name {
		display: flex;
		align-items: baseline;
		gap: 0.6rem;
		font-family: var(--font-display);
		font-size: 1.3rem;
		font-weight: 650;
		line-height: 1.2;
	}

	.a-name b {
		font-family: var(--font-num);
		font-weight: 600;
		color: var(--accent-strong);
	}

	.a-why {
		margin-bottom: 0.3rem;
		font-size: 0.92rem;
		line-height: 1.4;
		color: var(--tile-text-2, var(--text-2));
	}

	.compare {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
		gap: 0.6rem;
	}

	.cell {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
		padding: 0.75rem 0.9rem;
		border-radius: 16px;
		background: color-mix(in srgb, var(--surface) 72%, transparent);
	}

	.c-lbl {
		font-size: 0.8rem;
		font-weight: 600;
		color: var(--tile-text-2, var(--text-2));
	}

	.cell b {
		font-family: var(--font-num);
		font-size: 1.7rem;
		font-weight: 600;
		line-height: 1.1;
		letter-spacing: -0.02em;
	}

	.c-sub {
		font-size: 0.78rem;
		color: var(--tile-text-2, var(--text-2));
	}

	.pic {
		display: flex;
		flex-direction: column;
		align-items: center;
	}

	.read {
		align-self: stretch;
		font-size: 0.88rem;
		color: var(--tile-text-2, var(--text-2));
	}

	.read summary {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.3rem;
		min-height: 44px;
		list-style: none;
		cursor: pointer;
		font-weight: 600;
	}

	.read summary::-webkit-details-marker {
		display: none;
	}

	.read[open] summary :global(svg) {
		transform: rotate(180deg);
	}

	.read ul {
		display: grid;
		gap: 0.5rem;
		margin: 0 0 0.5rem;
		padding: 0.8rem 0.9rem;
		list-style: none;
		border-radius: 14px;
		background: color-mix(in srgb, var(--surface) 72%, transparent);
		color: var(--tile-text, var(--text));
	}

	.read li {
		display: flex;
		align-items: center;
		gap: 0.65rem;
		line-height: 1.35;
	}

	.read > p {
		text-align: center;
	}

	/* Mini-Muster wie im Bild */
	.k {
		flex: none;
		display: inline-grid;
		place-items: center;
		width: 34px;
		height: 18px;
		font-style: normal;
	}

	.k-num {
		font-family: var(--font-num);
		font-size: 0.82rem;
		font-weight: 650;
	}

	.k-ring {
		border: 2px solid var(--tile-text, var(--text));
		border-radius: 4px;
	}

	.k-you {
		border-radius: 4px;
		background: color-mix(
			in srgb,
			var(--tone-ink, var(--c-coach)) 30%,
			var(--tone-bg, var(--surface))
		);
		border: 2px solid var(--tone-ink, var(--c-coach));
	}

	.k-gap {
		border-radius: 4px;
		background: color-mix(in srgb, var(--accent) 20%, transparent);
	}

	.k-hot::before,
	.k-open::before {
		content: '';
		width: 11px;
		height: 11px;
		border-radius: 50%;
	}

	.k-hot::before {
		background: var(--accent);
	}

	.k-open::before {
		border: 1.5px solid var(--tone-ink, var(--c-coach));
	}

	/* Vergleichsleiter */
	.ladder {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}

	.l-head {
		font-size: 0.82rem;
		font-weight: 600;
		color: var(--text-2);
	}

	.ladder ol {
		display: flex;
		flex-direction: column;
		margin: 0;
		padding: 0;
		list-style: none;
		border-radius: 12px;
		background: var(--surface-2);
		overflow: hidden;
	}

	.ladder li {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.4rem 0.8rem;
		font-size: 0.92rem;
		color: var(--text-2);
	}

	.ladder li + li {
		border-top: 1px solid var(--line);
	}

	.ladder li b {
		font-family: var(--font-num);
		font-weight: 600;
		color: var(--text);
	}

	.ladder li.goal {
		color: var(--text);
		font-weight: 600;
	}

	.ladder em {
		margin-left: 0.45rem;
		font-style: normal;
		font-size: 0.78rem;
		font-weight: 600;
	}

	/* deine Zeile: in der Aktionsfarbe, damit sie zwischen den Stufen sofort auffällt */
	.ladder li.you {
		background: color-mix(in srgb, var(--accent) 12%, var(--surface));
		color: var(--accent-strong);
		font-weight: 650;
	}

	.ladder li.you b {
		color: var(--accent-strong);
		font-size: 1.05rem;
	}

	.side {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.few {
		font-size: 0.9rem;
		line-height: 1.4;
		color: var(--tile-text-2, var(--text-2));
	}

	.detail {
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

	.d-elo {
		font-size: 0.9rem;
		color: var(--text-2);
	}

	.d-unsure {
		font-size: 0.88rem;
		line-height: 1.4;
		color: var(--text-2);
	}

	.k-num.unsure {
		font-weight: 500;
		color: var(--tile-text-2, var(--text-2));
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
