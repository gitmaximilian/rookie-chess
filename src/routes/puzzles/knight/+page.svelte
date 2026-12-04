<script lang="ts">
	/**
	 * Springer-Weg (lib/training/knight.ts): zehn Aufgaben, der Springer muss ans Ziel, ohne ein Feld zu
	 * betreten, das ein schwarzer Bauer angreift. Gemessen werden Zeit und Sterne (kürzester Weg = 3).
	 */
	import { onDestroy, onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Trophy from '@lucide/svelte/icons/trophy';
	import Star from '@lucide/svelte/icons/star';
	import Board, { type Shape } from '#lib/ui/board/Board.svelte';
	import Dock from '#lib/ui/Dock.svelte';
	import {
		KNIGHT_ROUND,
		knightMoves,
		makeTask,
		pawnAttacks,
		stars as starsFor,
		taskFen,
		type KnightTask
	} from '#lib/training/knight.js';
	import { bumpActivity, getSetting, setSetting } from '#lib/db/db.js';
	import { sound } from '#lib/ui/sound.js';
	import { t } from '#lib/i18n/i18n.svelte.js';

	let phase = $state<'intro' | 'running' | 'over'>('intro');
	let level = $state(0);
	let task = $state.raw<KnightTask | null>(null);
	let knight = $state('');
	let moves = $state(0);
	let earned = $state<number[]>([]);
	let note = $state<{ text: string; kind: 'good' | 'bad' } | null>(null);
	let flash = $state<'' | 'good' | 'bad'>('');
	let busy = $state(false);
	let elapsed = $state(0);
	let best = $state<number | null>(null);
	let newBest = $state(false);
	let started = 0;
	let timer: ReturnType<typeof setInterval> | null = null;

	onMount(async () => {
		best = await getSetting<number | null>('knightBest', null);
	});

	onDestroy(() => {
		if (timer) clearInterval(timer);
	});

	const fen = $derived(task ? taskFen(knight, task.pawns) : '8/8/8/8/8/8/8/1N6 w - - 0 1');
	const dests = $derived.by(() => {
		if (phase !== 'running' || !task || busy) return new Map<string, string[]>();
		// alle Sprünge erlaubt – auch die auf angegriffene Felder: die zu erkennen ist die Übung
		const all = knightMoves(knight, task.pawns, new Set());
		return new Map([[knight, all]]);
	});
	/** Ziel als grüner Kreis */
	const shapes = $derived<Shape[]>(task ? [{ orig: task.target, brush: 'good' }] : []);

	const fmt = (ms: number) => {
		const s = Math.floor(ms / 1000);
		return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
	};

	function start() {
		level = 0;
		earned = [];
		newBest = false;
		note = null;
		phase = 'running';
		started = Date.now();
		elapsed = 0;
		timer = setInterval(() => (elapsed = Date.now() - started), 250);
		load();
	}

	function load() {
		task = makeTask(level);
		knight = task.start;
		moves = 0;
	}

	function blink(k: 'good' | 'bad') {
		flash = k;
		setTimeout(() => (flash = ''), 350);
	}

	async function onMove(uci: string) {
		if (!task || phase !== 'running' || busy) return;
		const to = uci.slice(2, 4);
		knight = to;
		moves++;
		sound.move(false, false);
		if (pawnAttacks(task.pawns).has(to)) {
			// geschlagen: kurz zeigen, dann zurück zum Start dieser Aufgabe
			busy = true;
			note = { text: t('knight.caught'), kind: 'bad' };
			blink('bad');
			sound.bad();
			await new Promise((r) => setTimeout(r, 700));
			knight = task.start;
			moves = 0;
			busy = false;
			return;
		}
		if (to !== task.target) {
			note = null;
			return;
		}
		const s = starsFor(moves, task.best);
		earned = [...earned, s];
		note = { text: t('knight.solved', { stars: s, best: task.best }), kind: 'good' };
		blink('good');
		if (s === 3) sound.good();
		busy = true;
		await new Promise((r) => setTimeout(r, 650));
		busy = false;
		level++;
		if (level >= KNIGHT_ROUND) return finish();
		load();
	}

	async function finish() {
		if (timer) clearInterval(timer);
		timer = null;
		elapsed = Date.now() - started;
		phase = 'over';
		task = null;
		if (best === null || elapsed < best) {
			newBest = best !== null;
			best = elapsed;
			await setSetting('knightBest', elapsed);
		}
		await bumpActivity('reviews');
	}

	const totalStars = $derived(earned.reduce((a, b) => a + b, 0));
</script>

<svelte:head><title>{t('knight.title')} – Rookie</title></svelte:head>

<div class="wrap">
	<a class="back hit44" href={resolve('/puzzles')}><ArrowLeft size={18} /> {t('nav.puzzles')}</a>
	<header class="top">
		<h1>{t('knight.title')}</h1>
		{#if best !== null}<span class="rec"
				><Trophy size={15} /> {t('knight.best', { t: fmt(best) })}</span
			>{/if}
	</header>

	<div class="arena">
		<div class="board-col">
			<div class="hud" aria-live="polite">
				{#if phase === 'running' && task}
					<div>
						<span class="kicker">{t('knight.task', { n: level + 1, m: KNIGHT_ROUND })}</span>
						<b class="goal" data-testid="knight-goal">{t('knight.goal', { n: task.best })}</b>
					</div>
					<div class="clock">
						<b>{fmt(elapsed)}</b>
						<span>{t('knight.moves', { n: moves })}</span>
					</div>
				{:else}
					<p class="intro">{t('knight.intro')}</p>
				{/if}
			</div>
			<!-- Fortschritt: zehn Felder, gefüllt mit den Sternen jeder gelösten Aufgabe -->
			<ol class="steps" aria-hidden="true">
				{#each Array.from({ length: KNIGHT_ROUND }, (_, k) => k) as i (i)}
					<li class:done={i < earned.length} class:now={phase === 'running' && i === level}>
						{#if i < earned.length}{earned[i]}{/if}
					</li>
				{/each}
			</ol>
			<Board
				{fen}
				orientation="white"
				turnColor="white"
				movableColor="white"
				{dests}
				{shapes}
				{flash}
				{onMove}
				label={t('knight.board')}
			/>
			{#if note}<p class="note {note.kind}">{note.text}</p>{/if}
		</div>

		<aside class="panel card">
			{#if phase === 'running'}
				<p class="muted">{t('knight.hint')}</p>
			{:else}
				{#if phase === 'over'}
					<div class="result" data-testid="knight-result">
						<b class="big">{t('knight.time', { t: fmt(elapsed) })}</b>
						{#if newBest}<span class="new"><Trophy size={15} /> {t('knight.newBest')}</span>{/if}
						<span class="stars"
							><Star size={16} />
							{t('knight.stars', { n: totalStars, m: KNIGHT_ROUND * 3 })}</span
						>
					</div>
				{/if}
				<Dock class="go-dock" reserve={64}>
					<button class="btn go" onclick={start} data-testid="knight-start">
						{#if phase === 'over'}<RotateCcw size={17} /> {t('knight.again')}{:else}{t(
								'knight.start'
							)}{/if}
					</button>
				</Dock>
			{/if}
		</aside>
	</div>
</div>

<style>
	.wrap {
		max-width: 1100px;
	}

	.back {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font-weight: 600;
		color: var(--text-2);
	}

	.top {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 1rem;
		margin: 0.25rem 0 0.9rem;
	}

	h1 {
		font-size: clamp(1.6rem, 5vw, 2.3rem);
	}

	.rec {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font-size: 0.88rem;
		font-weight: 650;
		color: var(--tile-learn-ink);
	}

	.arena {
		display: grid;
		gap: 1rem;
	}

	.board-col {
		width: 100%;
		max-width: min(600px, calc(100svh - 300px));
		margin: 0 auto;
	}

	@media (min-width: 1000px) {
		.arena {
			grid-template-columns: minmax(0, 1fr) 320px;
			align-items: start;
		}
		.board-col {
			max-width: min(640px, calc(100svh - 240px));
		}
	}

	.hud {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 1rem;
		min-height: 64px;
		padding-bottom: 0.5rem;
	}

	.kicker {
		display: block;
		font-size: 0.82rem;
		font-weight: 650;
		color: var(--tile-learn-ink);
	}

	.goal {
		font-family: var(--font-display);
		font-size: 1.25rem;
		letter-spacing: -0.01em;
	}

	.clock {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		line-height: 1.1;
		font-variant-numeric: tabular-nums;
	}

	.clock b {
		font-family: var(--font-display);
		font-size: 1.6rem;
	}

	.clock span {
		font-size: 0.82rem;
		color: var(--text-2);
	}

	.intro {
		font-size: 0.95rem;
		line-height: 1.45;
		color: var(--text-2);
		max-width: 46ch;
	}

	.steps {
		display: grid;
		grid-template-columns: repeat(10, minmax(0, 1fr));
		gap: 3px;
		list-style: none;
		margin: 0 0 0.5rem;
		padding: 0;
	}

	.steps li {
		display: grid;
		place-items: center;
		height: 18px;
		border-radius: 5px;
		background: var(--surface-2);
		font-family: var(--font-num);
		font-size: 0.7rem;
		font-weight: 700;
		color: var(--tile-learn-ink);
	}

	.steps li.done {
		background: var(--tile-learn);
	}

	.steps li.now {
		box-shadow: inset 0 0 0 2px var(--c-learn);
	}

	.note {
		margin-top: 0.45rem;
		font-size: 0.9rem;
		font-weight: 650;
	}

	.note.good {
		color: var(--good-text);
	}

	.note.bad {
		color: var(--bad-text);
	}

	.panel {
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
		padding: 1.1rem;
	}

	.muted {
		font-size: 0.9rem;
		color: var(--text-2);
	}

	.result {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}

	.big {
		font-family: var(--font-display);
		font-size: 1.9rem;
		letter-spacing: -0.02em;
		font-variant-numeric: tabular-nums;
	}

	.new {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font-weight: 700;
		color: var(--warn-text);
	}

	.stars {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		color: var(--text-2);
	}

	.go {
		width: 100%;
		gap: 0.4rem;
		background: var(--c-learn);
		color: #fff;
	}

	@media (max-width: 767px) {
		.board-col {
			max-width: min(
				100%,
				calc(100svh - var(--dock-h) - var(--tabbar-space) - var(--safe-top) - 190px)
			);
		}
	}
</style>
