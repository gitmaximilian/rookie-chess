<script lang="ts">
	/**
	 * Eröffnungs-Hub: oben genau ein nächster Schritt („Heute“), darunter das eigene Repertoire mit
	 * Festigkeit, Stellen aus echten Partien und die Kurse. Wiederholen läuft hier direkt.
	 */
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { replaceState } from '$app/navigation';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Play from '@lucide/svelte/icons/play';
	import PenLine from '@lucide/svelte/icons/pen-line';
	import Check from '@lucide/svelte/icons/check';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import MiniBoard from '#lib/ui/MiniBoard.svelte';
	import DeviationCard from '#lib/ui/openings/DeviationCard.svelte';
	import ReviewSession from '#lib/ui/openings/ReviewSession.svelte';
	import { resetDockReserve } from '#lib/ui/dock.js';
	import { db } from '#lib/db/db.js';
	import { COURSES, courseFen, loc, type Course } from '#lib/openings/courses.js';
	import {
		countRepertoireDue,
		courseState,
		loadCards,
		loadReviewQueue,
		migrateLegacy,
		nextRepertoireDue,
		repertoireGroups,
		type CourseState,
		type RepGroup
	} from '#lib/openings/learn.js';
	import {
		groupOf,
		lastTouched,
		pickToday,
		recommendCourse,
		type Group,
		type Today
	} from '#lib/openings/today.js';
	import { groupDeviations, indexNodes, type DeviationGroup } from '#lib/openings/deviation.js';
	import type { QueueCard } from '#lib/openings/queue.js';
	import { openingFor, onOpeningsLoaded } from '#lib/data/openings.js';
	import { currentStrength } from '#lib/training/planData.js';
	import { levelFor } from '#lib/training/plan.js';
	import { formatInterval } from '#lib/training/srs.js';
	import { t } from '#lib/i18n/i18n.svelte.js';

	let ready = $state(false);
	let states = $state.raw<CourseState[]>([]);
	let today = $state.raw<Today>({ kind: 'done' });
	let rec = $state.raw<Course | null>(null);
	let groups = $state.raw<RepGroup[]>([]);
	let devs = $state.raw<DeviationGroup[]>([]);
	let nextDue = $state<number | null>(null);
	let filter = $state<Group>('white');
	let review = $state.raw<{ queue: QueueCard[]; key: number } | null>(null);
	let openingsReady = $state(0);
	let touched: Record<string, number> = {};

	const shown = $derived(states.filter((s) => groupOf(s.course) === filter));
	const hasRep = $derived(groups.some((g) => g.total > 0));

	async function refresh() {
		const cards = await loadCards();
		states = COURSES.map((c) => courseState(c, cards));
		touched = Object.fromEntries(COURSES.map((c) => [c.id, lastTouched(c, cards)]));
		const strength = await currentStrength().catch(() => null);
		const level = levelFor(strength?.value ?? null);
		today = pickToday(states, await countRepertoireDue(), level, touched);
		rec = recommendCourse(states, level);
		nextDue = await nextRepertoireDue();
		groups = await repertoireGroups(cards);
		const nodes = await db.repertoire.toArray();
		devs = nodes.length
			? groupDeviations(
					(await db.games.toArray()).filter((g) => g.moves.length >= 6),
					indexNodes(nodes)
				)
			: [];
	}

	async function startReview(only?: string[]) {
		const queue = await loadReviewQueue({ only, label: nameOf });
		if (!queue.length) return;
		review = { queue, key: Date.now() };
		window.scrollTo({ top: 0 });
		resetDockReserve();
	}

	async function exitReview() {
		review = null;
		replaceState(resolve('/learn/openings'), {});
		window.scrollTo({ top: 0 });
		resetDockReserve();
		await refresh();
	}

	async function moreReview() {
		review = null;
		await startReview();
	}

	/** Name für eigene Züge ohne Kurs: Eröffnungsname aus dem Buch */
	function nameOf(ucis: string[]): string {
		void openingsReady;
		return openingFor(ucis)?.name ?? '';
	}

	onMount(() => {
		void (async () => {
			await migrateLegacy().catch(() => 0);
			await refresh();
			// Kursfilter: dort, wo gerade gelernt wird, sonst bei der Empfehlung
			const focus =
				today.kind === 'next' || today.kind === 'start'
					? today.course
					: (states
							.filter((s) => s.progress > 0)
							.sort((a, b) => (touched[b.course.id] ?? 0) - (touched[a.course.id] ?? 0))[0]
							?.course ?? rec);
			if (focus) filter = groupOf(focus);
			ready = true;
			// aus dem Tagesplan: direkt wiederholen
			if (page.url.searchParams.get('train') === 'due' && today.kind === 'review')
				await startReview();
			// aus der Partieanalyse: genau diese Stelle üben
			const only = page.url.searchParams.get('review');
			if (only) await startReview(only.split(','));
		})();
		return onOpeningsLoaded(() => openingsReady++);
	});

	const FILTERS: { key: Group; label: string }[] = [
		{ key: 'white', label: 'ol.fWhite' },
		{ key: 'e4', label: 'ol.fE4' },
		{ key: 'd4', label: 'ol.fD4' }
	];

	const courseHref = (c: Course, go = false) =>
		resolve(`/learn/openings/course?id=${c.id}${go ? '&go=1' : ''}`);
	const whyFor = (c: Course) => t(`ol.todayWhy${c.level}`);
	const linesDone = (s: CourseState) => s.lines.filter((l) => l.complete).length;
	const share = (g: RepGroup, k: keyof RepGroup['counts']) =>
		g.total ? (g.counts[k] / g.total) * 100 : 0;
	const groupLabel = (k: RepGroup['key']) =>
		k === 'white' ? t('ol.repWhite') : k === 'e4' ? t('ol.repE4') : t('ol.repD4');
</script>

<svelte:head><title>{t('openings.title')} – Rookie</title></svelte:head>

{#if review}
	{#key review.key}
		<ReviewSession queue={review.queue} onexit={exitReview} onmore={moreReview} />
	{/key}
{:else}
	<a class="back hit44" href={resolve('/learn')}><ArrowLeft size={18} /> {t('endgame.back')}</a>
	<PageHeader title={t('openings.title')} />

	<!-- Heute: ein Schritt, ein Knopf -->
	<section class="today card" class:ready data-testid="today" aria-labelledby="today-h">
		<span class="kicker">{t('ol.today')}</span>
		{#if today.kind === 'review'}
			<div class="t-body">
				<span class="t-icon"><RotateCcw size={26} /></span>
				<div class="t-text">
					<h2 id="today-h">{t('ol.todayReview', { n: today.n })}</h2>
					<p>{t('ol.todayReviewMeta', { n: today.minutes })}</p>
				</div>
			</div>
			<button class="btn big" onclick={() => startReview()}
				><Play size={18} /> {t('ol.reviewNow')}</button
			>
		{:else if today.kind === 'next'}
			<div class="t-body">
				<MiniBoard fen={courseFen(today.course)} orientation={today.course.color} size={76} />
				<div class="t-text">
					<h2 id="today-h">{t('ol.todayNext', { course: loc(today.course.name) })}</h2>
					<p>
						{t('ol.todayNextMeta', {
							line: loc(today.line.name),
							n: today.chunk.index + 1,
							m: today.line.chunks.length
						})}
					</p>
				</div>
			</div>
			<a class="btn big" href={courseHref(today.course, true)}
				><Play size={18} /> {t('ol.continue')}</a
			>
		{:else if today.kind === 'start'}
			<div class="t-body">
				<MiniBoard fen={courseFen(today.course)} orientation={today.course.color} size={76} />
				<div class="t-text">
					<h2 id="today-h">{t('ol.todayStart', { course: loc(today.course.name) })}</h2>
					<p>{whyFor(today.course)}</p>
				</div>
			</div>
			<a class="btn big" href={courseHref(today.course, true)}><Play size={18} /> {t('ol.start')}</a
			>
		{:else}
			<div class="t-body">
				<span class="t-icon done"><Check size={26} /></span>
				<div class="t-text">
					<h2 id="today-h">{t('ol.todayDone')}</h2>
					{#if nextDue}<p>{t('ol.todayDoneText', { when: formatInterval(nextDue) })}</p>{/if}
				</div>
			</div>
		{/if}
	</section>

	{#if hasRep}
		<section class="block" aria-labelledby="rep-h">
			<h2 id="rep-h" class="sec">{t('ol.myRep')}</h2>
			<ul class="rep card">
				{#each groups as g (g.key)}
					<li>
						<div class="rep-top">
							<b>{groupLabel(g.key)}</b>
							<span class="num">{g.total ? t('ol.repMoves', { n: g.total }) : ''}</span>
						</div>
						<span class="rep-courses"
							>{g.courses.length
								? g.courses.map((c) => loc(c.name)).join(' · ')
								: t('ol.repNone')}</span
						>
						{#if g.total}
							<span
								class="bar"
								role="img"
								aria-label={t('ol.repBar', {
									solid: g.counts.solid,
									learning: g.counts.learning,
									shaky: g.counts.shaky,
									new: g.counts.new
								})}
							>
								<span class="solid" style:width="{share(g, 'solid')}%"></span>
								<span class="learning" style:width="{share(g, 'learning')}%"></span>
								<span class="shaky" style:width="{share(g, 'shaky')}%"></span>
							</span>
						{/if}
					</li>
				{/each}
			</ul>
			<p class="legend">
				<span><i class="solid"></i>{t('ol.lineStatus.solid')}</span>
				<span><i class="learning"></i>{t('ol.lineStatus.learning')}</span>
				<span><i class="shaky"></i>{t('ol.lineStatus.shaky')}</span>
				<span><i class="new"></i>{t('ol.lineStatus.new')}</span>
			</p>
		</section>
	{/if}

	{#if devs.length}
		<section class="block" aria-labelledby="dev-h">
			<h2 id="dev-h" class="sec">{t('ol.fromGames')}</h2>
			<p class="lead">{t('ol.fromGamesText')}</p>
			<div class="devs">
				{#each devs as d (d.key)}
					<DeviationCard
						dev={d.deviation}
						color={d.key.startsWith('white') ? 'white' : 'black'}
						count={d.count}
						reached={d.reached}
						onpractise={(ids) => startReview(ids)}
					/>
				{/each}
			</div>
		</section>
	{/if}

	<section class="block" aria-labelledby="courses-h">
		<div class="c-head">
			<h2 id="courses-h" class="sec">{t('ol.coursesTitle')}</h2>
			<div class="seg" role="group" aria-label={t('ol.filter')}>
				{#each FILTERS as f (f.key)}
					<button aria-pressed={filter === f.key} onclick={() => (filter = f.key)}
						>{t(f.label)}</button
					>
				{/each}
			</div>
		</div>
		<div class="courses">
			{#each shown as s, i (s.course.id)}
				{@const c = s.course}
				<a class="course card pressable" style:--i={i} href={courseHref(c)}>
					<MiniBoard fen={courseFen(c)} orientation={c.color} size={72} />
					<span class="c-main">
						<span class="c-top">
							<b>{loc(c.name)}</b>
							{#if rec?.id === c.id}<span class="rec">{t('ol.recommended')}</span>{/if}
						</span>
						<span class="c-tag">{loc(c.tagline)}</span>
						<span class="c-bar"><span style:width="{s.progress * 100}%"></span></span>
						<span class="c-prog"
							><span class="lvl l{c.level}">{t(`course.level${c.level}`)}</span>
							{t('course.progress', { n: linesDone(s), m: c.lines.length })}</span
						>
					</span>
				</a>
			{/each}
		</div>
	</section>

	<a class="own card pressable" href={resolve('/learn/openings/edit')}>
		<span class="own-icon"><PenLine size={20} /></span>
		<span class="own-text">
			<b>{t('ol.ownMoves')}</b>
			<span>{t('ol.ownMovesText')}</span>
		</span>
		<ArrowRight size={18} />
	</a>
{/if}

<style>
	.back {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font-weight: 600;
		color: var(--text-2);
		margin-bottom: 0.5rem;
	}

	.today {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
		max-width: 720px;
		padding: 1.15rem 1.2rem 1.2rem;
		border: 2px solid var(--c-learn-soft);
		opacity: 0;
		transition: opacity 200ms;
	}

	/* erst zeigen, wenn klar ist, was heute dran ist – kein Springen von Empfehlung zu Wiederholung */
	.today.ready {
		opacity: 1;
	}

	.kicker {
		font-size: 0.85rem;
		font-weight: 700;
		color: var(--c-learn);
	}

	.t-body {
		display: flex;
		align-items: center;
		gap: 0.95rem;
	}

	.t-icon {
		flex: none;
		display: grid;
		place-items: center;
		width: 56px;
		height: 56px;
		border-radius: 16px;
		background: var(--c-learn-soft);
		color: var(--c-learn);
	}

	.t-icon.done {
		background: color-mix(in srgb, var(--good) 16%, transparent);
		color: var(--good-text);
	}

	.t-text {
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.t-text h2 {
		font-size: 1.3rem;
		line-height: 1.2;
	}

	.t-text p {
		color: var(--text-2);
		font-size: 0.92rem;
		line-height: 1.4;
	}

	.today .btn.big {
		align-self: stretch;
	}

	@media (min-width: 700px) {
		.today .btn.big {
			align-self: flex-start;
		}
	}

	.block {
		margin-top: 1.6rem;
		max-width: 1040px;
	}

	.sec {
		font-size: 1.2rem;
		margin-bottom: 0.6rem;
	}

	.lead {
		color: var(--text-2);
		font-size: 0.92rem;
		margin: -0.25rem 0 0.7rem;
	}

	.rep {
		list-style: none;
		margin: 0;
		padding: 0.35rem 1rem;
		max-width: 720px;
	}

	.rep li {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		padding: 0.75rem 0;
	}

	.rep li + li {
		border-top: 1px solid var(--line);
	}

	.rep-top {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 0.5rem;
	}

	.rep-top .num {
		font-size: 0.82rem;
		color: var(--text-2);
	}

	.rep-courses {
		font-size: 0.88rem;
		color: var(--text-2);
	}

	.bar {
		display: flex;
		height: 8px;
		margin-top: 0.15rem;
		border-radius: 999px;
		overflow: hidden;
		background: var(--surface-2);
	}

	.bar span {
		height: 100%;
	}

	/* ein Farbton, der mit der Festigkeit kräftiger wird; wackelig fällt heraus */
	.solid {
		background: var(--c-learn);
	}

	.learning {
		background: color-mix(in srgb, var(--c-learn) 40%, var(--surface-2));
	}

	.shaky {
		background: var(--warn);
	}

	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem 0.9rem;
		margin-top: 0.55rem;
		font-size: 0.8rem;
		color: var(--text-2);
	}

	.legend span {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
	}

	.legend i {
		width: 10px;
		height: 10px;
		border-radius: 3px;
	}

	.legend i.new {
		background: var(--surface-2);
		box-shadow: inset 0 0 0 1px var(--line);
	}

	.devs {
		display: grid;
		gap: 0.6rem;
		max-width: 720px;
	}

	.c-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem 1rem;
		margin-bottom: 0.7rem;
	}

	.c-head .sec {
		margin: 0;
	}

	.seg {
		display: inline-flex;
		padding: 3px;
		border-radius: 999px;
		background: var(--surface-2);
	}

	.seg button {
		min-height: 44px;
		padding: 0 0.95rem;
		border: none;
		border-radius: 999px;
		background: none;
		color: var(--text-2);
		font-weight: 650;
		white-space: nowrap;
		cursor: pointer;
	}

	.seg button[aria-pressed='true'] {
		background: var(--surface);
		color: var(--text);
		box-shadow: var(--shadow-1);
	}

	.courses {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 330px), 1fr));
		gap: 0.6rem;
	}

	.course {
		display: flex;
		align-items: center;
		gap: 0.85rem;
		padding: 0.75rem;
		color: var(--text);
		animation: rise 420ms var(--ease-out) both;
		animation-delay: calc(var(--i) * 45ms);
	}

	.c-main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}

	.c-top {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: baseline;
		gap: 0.2rem 0.4rem;
	}

	.course b {
		font-size: 1.05rem;
	}

	/* einzige Empfehlung auf der Seite – dieselbe wie unter „Heute“ */
	.rec {
		flex: none;
		padding: 0.1rem 0.5rem;
		border-radius: 999px;
		background: var(--accent-soft);
		color: var(--accent-strong);
		font-size: 0.72rem;
		font-weight: 700;
	}

	.c-tag {
		font-size: 0.85rem;
		color: var(--text-2);
		line-height: 1.35;
	}

	.c-bar {
		height: 5px;
		margin-top: 0.4rem;
		border-radius: 999px;
		background: var(--surface-2);
		overflow: hidden;
	}

	.c-bar span {
		display: block;
		height: 100%;
		background: var(--c-learn);
		border-radius: inherit;
	}

	.c-prog {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.75rem;
		color: var(--text-2);
	}

	.lvl {
		font-size: 0.72rem;
		font-weight: 700;
		padding: 0.15rem 0.5rem;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--text-2);
	}

	.lvl.l1 {
		color: var(--c-learn);
		background: var(--c-learn-soft);
	}

	.lvl.l3 {
		color: var(--tile-play-ink);
		background: var(--c-play-soft);
	}

	.own {
		display: flex;
		align-items: center;
		gap: 0.85rem;
		max-width: 720px;
		margin-top: 1.6rem;
		padding: 0.9rem 1rem;
		color: var(--text);
	}

	.own-icon {
		flex: none;
		display: grid;
		place-items: center;
		width: 42px;
		height: 42px;
		border-radius: 12px;
		background: var(--surface-2);
		color: var(--text-2);
	}

	.own-text {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
	}

	.own-text span {
		font-size: 0.85rem;
		color: var(--text-2);
	}

	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(8px);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.course {
			animation: none;
		}
		.today {
			transition: none;
		}
	}
</style>
