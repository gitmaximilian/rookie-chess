<script lang="ts">
	/**
	 * Kursseite: ein klarer nächster Schritt („Weiter lernen“), darunter der Weg durch die Varianten
	 * mit ehrlichem Status. Ideen, Pläne und Fallen sind Hintergrund – als Tabs darunter.
	 */
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { replaceState } from '$app/navigation';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Play from '@lucide/svelte/icons/play';
	import Check from '@lucide/svelte/icons/check';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Target from '@lucide/svelte/icons/target';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import MiniBoard from '#lib/ui/MiniBoard.svelte';
	import ProgressRing from '#lib/ui/openings/ProgressRing.svelte';
	import StatusChip from '#lib/ui/openings/StatusChip.svelte';
	import LearnSession from '#lib/ui/openings/LearnSession.svelte';
	import { resetDockReserve } from '#lib/ui/dock.js';
	import { figurine } from '#lib/chess/notation.js';
	import { COURSES, courseById, courseFen, loc, type Course } from '#lib/openings/courses.js';
	import { depthFor } from '#lib/openings/depth.js';
	import { coursePlan, type LinePlan } from '#lib/openings/chunks.js';
	import { moveLabel } from '#lib/openings/keys.js';
	import {
		courseState,
		getTrapsLearned,
		lineCardIds,
		loadCards,
		migrateLegacy,
		type CourseState
	} from '#lib/openings/learn.js';
	import { reviewable } from '#lib/openings/queue.js';
	import { t } from '#lib/i18n/i18n.svelte.js';

	let course = $state.raw<Course>(COURSES[0]);
	let st = $state.raw<CourseState | null>(null);
	let due = $state(0);
	let session = $state.raw<{ plan: LinePlan; start: number; key: number } | null>(null);
	let tab = $state<'ideas' | 'plans' | 'traps'>('ideas');
	const depth = $derived(depthFor(course.id));

	async function refresh() {
		const cards = await loadCards();
		st = courseState(course, cards, await getTrapsLearned());
		const ids = new Set(coursePlan(course).lines.flatMap(lineCardIds));
		const now = Date.now();
		due = [...cards.values()].filter((c) => ids.has(c.id) && c.due <= now && reviewable(c)).length;
	}

	onMount(async () => {
		course = courseById(page.url.searchParams.get('id') ?? '') ?? COURSES[0];
		await migrateLegacy().catch(() => 0);
		await refresh();
		// aus dem Tagesplan oder vom Hub: direkt in die Sitzung
		const lineId = page.url.searchParams.get('line') ?? page.url.searchParams.get('trap');
		if (lineId) {
			const p = coursePlan(course);
			const plan = p.lines.find((l) => l.id === lineId) ?? p.traps.find((l) => l.id === lineId);
			if (plan) open(plan);
		} else if (page.url.searchParams.get('go') === '1' && st?.next)
			open(st.next.line, st.next.chunk.index);
	});

	/** Variante öffnen: beim ersten offenen Häppchen, sonst von vorn (Wiederholung) */
	function open(plan: LinePlan, start?: number) {
		const ls = st?.lines.find((l) => l.plan === plan);
		const first = start ?? ls?.chunks.findIndex((c) => !c.learned) ?? 0;
		session = { plan, start: Math.max(0, first), key: Date.now() };
	}

	function exit() {
		session = null;
		// Adresse ohne Sitzungs-Parameter, sonst öffnet ein Neuladen wieder die Sitzung
		try {
			replaceState(resolve(`/learn/openings/course?id=${course.id}`), {});
		} catch {
			/* vor dem Hydrieren egal */
		}
		window.scrollTo({ top: 0 });
		resetDockReserve();
		void refresh();
	}

	function nextAfter(plan: LinePlan): LinePlan | null {
		if (plan.kind === 'trap') return null;
		const lines = coursePlan(course).lines;
		return lines[lines.indexOf(plan) + 1] ?? null;
	}

	/** Zugfolge zum Anzeigen (umbrechend, nie abgeschnitten) */
	function movesText(plan: LinePlan, upto = 10): string {
		return plan.sans
			.slice(0, upto)
			.map((s, i) => (i % 2 === 0 ? `${moveLabel(i)}${figurine(s)}` : figurine(s)))
			.join(' ');
	}
</script>

<svelte:head><title>{loc(course.name)} – Rookie</title></svelte:head>

{#if session}
	{#key session.key}
		{@const nx = nextAfter(session.plan)}
		<LearnSession
			{course}
			plan={session.plan}
			startChunk={session.start}
			onexit={exit}
			onnext={nx ? () => open(nx) : null}
		/>
	{/key}
{:else}
	<a class="back hit44" href={resolve('/learn/openings')}
		><ArrowLeft size={18} /> {t('openings.title')}</a
	>

	<div class="layout">
		<div class="main-col">
			<header class="head">
				<MiniBoard fen={courseFen(course)} orientation={course.color} size={76} />
				<div class="h-text">
					<span class="lvl l{course.level}">{t(`course.level${course.level}`)}</span>
					<h1>{loc(course.name)}</h1>
					<p class="tagline">{loc(course.tagline)}</p>
				</div>
			</header>

			<div class="cta">
				{#if st?.next}
					{@const n = st.next}
					<button class="btn big go" onclick={() => open(n.line, n.chunk.index)}>
						<Play size={18} />
						<span class="go-text">
							<b>{t('ol.continue')}</b>
							<small
								>{t('ol.continueLine', {
									line: loc(n.line.name),
									n: n.chunk.index + 1,
									m: n.line.chunks.length
								})}</small
							>
						</span>
					</button>
				{:else if st}
					<p class="all"><Check size={18} /> {t('ol.allLearned')}</p>
				{/if}
				{#if due}
					<a class="btn secondary" href={resolve('/learn/openings?train=due')}
						><RotateCcw size={16} /> {t('ol.reviewCourse')} · {due}</a
					>
				{/if}
			</div>

			<section class="path" aria-labelledby="path-h">
				<div class="path-head">
					<h2 id="path-h">{t('ol.path')}</h2>
					{#if st}
						<span class="learned-of"
							>{t('ol.learnedOf', {
								n: st.counts.learning + st.counts.solid + st.counts.shaky,
								m: st.counts.new + st.counts.learning + st.counts.solid + st.counts.shaky
							})}</span
						>
					{/if}
					<ProgressRing value={st?.progress ?? 0} size={48} />
				</div>
				<ol class="stations">
					{#each st?.lines ?? [] as l (l.plan.id)}
						{@const isNext = st?.next?.line === l.plan}
						<li class="station {l.status}" class:next={isNext}>
							<span class="node" aria-hidden="true"
								>{#if l.status === 'solid'}<Check size={14} />{/if}</span
							>
							<button
								class="st-btn pressable"
								onclick={() => open(l.plan)}
								aria-label={t('ol.learnLine', { line: loc(l.plan.name) })}
							>
								<span class="st-top">
									<b>{loc(l.plan.name)}</b>
									<StatusChip status={l.status} />
								</span>
								<span class="moves">{movesText(l.plan)}{l.plan.sans.length > 10 ? ' …' : ''}</span>
								<span class="chunks">
									{#each l.chunks as c (c.chunk.index)}
										<span
											class="ch {c.learned ? c.status : 'new'}"
											title={t('ol.chunkLabel', {
												n: c.chunk.index + 1,
												status: t(`ol.lineStatus.${c.learned ? c.status : 'new'}`)
											})}
											>{t('ol.chunk', { n: c.chunk.index + 1 })}
											{#if c.learned}<Check size={12} />{/if}</span
										>
									{/each}
								</span>
							</button>
						</li>
					{/each}
				</ol>
			</section>
		</div>

		<section class="more card">
			<div class="tabs" role="tablist" aria-label={loc(course.name)}>
				{#each [['ideas', 'ol.tabIdeas'], ['plans', 'ol.tabPlans'], ['traps', 'ol.tabTraps']] as [k, label] (k)}
					<button
						class="chip"
						class:on={tab === k}
						role="tab"
						id="tab-{k}"
						aria-selected={tab === k}
						aria-controls="panel-{k}"
						onclick={() => (tab = k as typeof tab)}>{t(label)}</button
					>
				{/each}
			</div>
			<div class="panel" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
				{#if tab === 'ideas'}
					<ol class="ideas">
						{#each course.ideas as idea, i (i)}
							<li><span class="num-dot">{i + 1}</span>{loc(idea)}</li>
						{/each}
					</ol>
				{:else if tab === 'plans'}
					<p class="muted">{t('course.plansText')}</p>
					<ul class="plain">
						{#each depth.plans as pl, i (i)}<li>{loc(pl)}</li>{/each}
					</ul>
					{#if depth.pitfalls.length}
						<h3><TriangleAlert size={16} /> {t('course.pitfalls')}</h3>
						<ul class="plain warn">
							{#each depth.pitfalls as pf, i (i)}<li>{loc(pf)}</li>{/each}
						</ul>
					{/if}
				{:else}
					<p class="muted">{t('course.trapsText')}</p>
					<ul class="traps">
						{#each st?.traps ?? [] as tr (tr.plan.id)}
							<li>
								<span class="trap-ico {tr.plan.trap?.kind}" aria-hidden="true"
									>{#if tr.plan.trap?.kind === 'set'}<Target size={14} />{:else}<TriangleAlert
											size={14}
										/>{/if}</span
								>
								<span class="t-text">
									<b>{loc(tr.plan.name)}</b>
									<span
										>{tr.plan.trap?.kind === 'set'
											? t('course.trapSet')
											: t('course.trapAvoid')}</span
									>
								</span>
								<button class="btn small secondary" onclick={() => open(tr.plan, 0)}
									>{#if tr.learned}<Check size={14} /> {t('ol.trapLearned')}{:else}{t('ol.trapNew')}
										<ArrowRight size={14} />{/if}</button
								>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		</section>
	</div>
{/if}

<style>
	.back {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font-weight: 600;
		color: var(--text-2);
		margin-bottom: 0.75rem;
	}

	.layout {
		display: grid;
		gap: 1rem;
		max-width: 1080px;
	}

	@media (min-width: 900px) {
		.layout {
			grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
			align-items: start;
		}
		.more {
			position: sticky;
			top: 1.5rem;
		}
	}

	.main-col {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		min-width: 0;
	}

	.head {
		display: flex;
		align-items: center;
		gap: 0.9rem;
	}

	.h-text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.2rem;
	}

	.head h1 {
		font-size: clamp(1.5rem, 5.5vw, 2.3rem);
		line-height: 1.05;
	}

	.tagline {
		color: var(--text-2);
		font-size: 0.9rem;
		line-height: 1.35;
	}

	.lvl {
		font-size: 0.72rem;
		font-weight: 700;
		padding: 0.12rem 0.5rem;
		border-radius: 999px;
		background: var(--surface-2);
		color: var(--text-2);
	}

	.lvl.l1 {
		color: var(--c-learn);
		background: var(--c-learn-soft);
	}

	.lvl.l3 {
		color: var(--accent-strong);
		background: var(--accent-soft);
	}

	.cta {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.go {
		justify-content: flex-start;
		gap: 0.75rem;
		min-height: 60px;
		padding: 0.5rem 1.3rem;
		border-radius: 20px;
		text-align: left;
	}

	.go-text {
		display: flex;
		flex-direction: column;
		line-height: 1.2;
	}

	.go-text small {
		font-size: 0.85rem;
		font-weight: 500;
		opacity: 0.92;
	}

	.cta .secondary {
		align-self: flex-start;
	}

	.all {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		font-weight: 650;
		color: var(--good-text);
	}

	.path-head {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		margin-bottom: 0.6rem;
	}

	.path-head h2 {
		font-size: 1.1rem;
	}

	.learned-of {
		flex: 1;
		text-align: right;
		font-size: 0.8rem;
		color: var(--text-2);
	}

	/* Weg: senkrechte Linie, an jeder Station ein Punkt in Statusfarbe */
	.stations {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
	}

	.station {
		position: relative;
		display: flex;
		gap: 0.7rem;
		--dot: var(--line-strong);
	}

	.station:not(:last-child)::before {
		content: '';
		position: absolute;
		left: 11px;
		top: 30px;
		bottom: -0.55rem;
		width: 2px;
		background: var(--line-strong);
	}

	.station.learning {
		--dot: var(--c-learn);
	}

	.station.solid {
		--dot: var(--good);
	}

	.station.shaky {
		--dot: var(--warn);
	}

	.node {
		flex: none;
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		margin-top: 0.9rem;
		border-radius: 50%;
		border: 2px solid var(--dot);
		background: var(--surface);
		color: #fff;
	}

	.station:not(.new) .node {
		background: var(--dot);
	}

	.station.next .node {
		box-shadow: 0 0 0 4px var(--c-learn-soft);
		border-color: var(--c-learn);
	}

	.st-btn {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		padding: 0.75rem 0.85rem;
		border-radius: 18px;
		border: 1px solid var(--line);
		background: var(--surface);
		color: var(--text);
		font: inherit;
		text-align: left;
	}

	.station.next .st-btn {
		border-color: color-mix(in srgb, var(--c-learn) 45%, transparent);
	}

	.st-top {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.st-top b {
		font-size: 1rem;
		line-height: 1.25;
	}

	.moves {
		font-size: 0.8rem;
		color: var(--text-2);
		line-height: 1.4;
	}

	.chunks {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem;
	}

	.ch {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
		padding: 0.1rem 0.5rem;
		border-radius: 999px;
		font-size: 0.72rem;
		font-weight: 650;
		background: var(--surface-2);
		color: var(--text-2);
	}

	.ch.learning {
		background: var(--c-learn-soft);
		color: var(--c-learn);
	}

	.ch.solid {
		background: color-mix(in srgb, var(--good) 16%, transparent);
		color: var(--good-text);
	}

	.ch.shaky {
		background: color-mix(in srgb, var(--warn) 20%, transparent);
		color: var(--warn-text);
	}

	.more {
		display: flex;
		flex-direction: column;
		gap: 0.85rem;
		padding: 1rem 1.1rem 1.2rem;
	}

	.tabs {
		display: flex;
		gap: 0.4rem;
		flex-wrap: wrap;
	}

	.panel {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		line-height: 1.45;
	}

	.panel h3 {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.98rem;
	}

	.muted {
		color: var(--text-2);
		font-size: 0.9rem;
	}

	.ideas {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
	}

	.ideas li {
		display: flex;
		gap: 0.65rem;
		align-items: flex-start;
	}

	.num-dot {
		flex: none;
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		background: var(--c-learn-soft);
		color: var(--c-learn);
		font-weight: 750;
		font-size: 0.85rem;
	}

	.plain {
		margin: 0;
		padding-left: 1.1rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.plain.warn li::marker {
		color: var(--bad);
	}

	.traps {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.traps li {
		display: flex;
		align-items: center;
		gap: 0.65rem;
		padding: 0.65rem 0.7rem;
		border-radius: 14px;
		background: var(--surface-2);
	}

	.trap-ico {
		flex: none;
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		color: #fff;
		background: var(--c-learn);
	}

	.trap-ico.avoid {
		background: var(--bad);
	}

	.t-text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		line-height: 1.3;
	}

	.t-text span {
		font-size: 0.8rem;
		color: var(--text-2);
	}
</style>
