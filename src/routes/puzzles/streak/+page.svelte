<script lang="ts">
	/**
	 * Puzzle-Serie (wie Lichess „Streak“): keine Uhr, jedes Puzzle etwas schwerer, ein Fehler beendet die
	 * Serie. Einmal darf man überspringen. Ergänzt den Puzzle-Sturm für alle, die unter Zeitdruck raten.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import Trophy from '@lucide/svelte/icons/trophy';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import SkipForward from '@lucide/svelte/icons/skip-forward';
	import Board, { type Shape } from '#lib/ui/board/Board.svelte';
	import Dock from '#lib/ui/Dock.svelte';
	import { pickPuzzle, PuzzleRun, type Puzzle } from '#lib/training/puzzles.js';
	import { sanForUci } from '#lib/chess/game.js';
	import { figurine } from '#lib/chess/notation.js';
	import { getSetting, setSetting, bumpActivity } from '#lib/db/db.js';
	import { sound } from '#lib/ui/sound.js';
	import { t } from '#lib/i18n/i18n.svelte.js';

	const START_RATING = 500;
	const STEP = 35;

	let phase = $state<'intro' | 'running' | 'over'>('intro');
	let run = $state.raw<PuzzleRun | null>(null);
	let v = $state(0);
	let score = $state(0);
	let best = $state(0);
	let newBest = $state(false);
	let skipped = $state(false);
	let flash = $state<'' | 'good' | 'bad'>('');
	let shapes = $state<Shape[]>([]);
	let solution = $state('');
	let busy = $state(false);
	let next: Promise<Puzzle> | null = null;
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- nur intern für pickPuzzle
	const seen = new Set<string>();

	const fen = $derived.by(() => {
		void v;
		return run?.game.fen ?? 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
	});
	const lastMove = $derived.by(() => {
		void v;
		return run?.game.lastMove;
	});
	const check = $derived.by(() => {
		void v;
		return run?.game.isCheck ?? false;
	});
	const dests = $derived.by(() => {
		void v;
		return phase === 'running' && run && !busy && run.game.turn === run.playerColor
			? run.game.dests()
			: new Map<string, string[]>();
	});

	onMount(async () => {
		best = await getSetting<number>('streakBest', 0);
	});

	const rating = () => START_RATING + score * STEP;

	function prefetch() {
		next = pickPuzzle({ rating: rating() + STEP, exclude: seen });
	}

	async function load(p?: Puzzle) {
		const puzzle = p ?? (await pickPuzzle({ rating: rating(), exclude: seen }));
		seen.add(puzzle.id);
		const r = new PuzzleRun(puzzle);
		run = r;
		shapes = [];
		v++;
		busy = true;
		// der Gegnerzug kommt sichtbar – so ist klar, was gerade passiert ist
		await new Promise((res) => setTimeout(res, 450));
		if (run !== r) return;
		r.playIntro();
		sound.move(!!r.game.moves.at(-1)?.captured, r.game.isCheck);
		v++;
		busy = false;
		prefetch();
	}

	async function start() {
		score = 0;
		newBest = false;
		skipped = false;
		solution = '';
		seen.clear();
		phase = 'running';
		await load();
	}

	async function advance() {
		const p = next ? await next.catch(() => undefined) : undefined;
		await load(p);
	}

	function blink(k: 'good' | 'bad') {
		flash = k;
		setTimeout(() => (flash = ''), 350);
	}

	async function onMove(uci: string) {
		if (phase !== 'running' || !run || busy) return;
		const before = run.game.fen;
		const expected = run.expected ?? '';
		const res = run.try(uci);
		if (res.result === 'wrong') {
			v++;
			blink('bad');
			sound.bad();
			solution = figurine(sanForUci(before, expected));
			shapes = [{ orig: expected.slice(0, 2), dest: expected.slice(2, 4), brush: 'good' }];
			return finish();
		}
		sound.move(!!run.game.moves.at(-1)?.captured, run.game.isCheck);
		v++;
		if (res.done) {
			score++;
			blink('good');
			await advance();
			return;
		}
		busy = true;
		setTimeout(() => {
			if (!run) return;
			run.playReply();
			sound.move(!!run.game.moves.at(-1)?.captured, run.game.isCheck);
			v++;
			busy = false;
		}, 300);
	}

	async function skip() {
		if (skipped || phase !== 'running' || busy) return;
		skipped = true;
		await advance();
	}

	async function finish() {
		if (phase !== 'running') return;
		phase = 'over';
		if (score > best) {
			newBest = best > 0;
			best = score;
			await setSetting('streakBest', score);
		}
		if (score > 0) await bumpActivity('puzzles', score);
	}

	const sideName = $derived(run?.playerColor === 'black' ? t('common.black') : t('common.white'));
</script>

<svelte:head><title>{t('streak.title')} – Rookie</title></svelte:head>

<div class="wrap">
	<a class="back hit44" href={resolve('/puzzles')}><ArrowLeft size={18} /> {t('nav.puzzles')}</a>
	<header class="top">
		<h1>{t('streak.title')}</h1>
		{#if best}<span class="rec"><Trophy size={15} /> {t('streak.best', { n: best })}</span>{/if}
	</header>

	<div class="arena">
		<div class="board-col">
			<div class="hud" aria-live="polite">
				{#if phase === 'intro'}
					<p class="intro">{t('streak.intro')}</p>
				{:else}
					<span class="side">{t('streak.find', { side: sideName })}</span>
					<b class="count" data-testid="streak-score">{score}</b>
				{/if}
			</div>
			<Board
				{fen}
				orientation={run?.playerColor ?? 'white'}
				turnColor={run?.game.turn}
				{lastMove}
				{check}
				{dests}
				movableColor={run?.playerColor}
				{shapes}
				{flash}
				isPromotion={(f, to) => run?.game.isPromotion(f as never, to as never) ?? false}
				onMove={(u) => void onMove(u)}
				label={t('streak.board')}
			/>
		</div>

		<aside class="panel card" class:running={phase === 'running'}>
			{#if phase === 'running'}
				<p class="muted">{t('streak.score', { n: score })}</p>
				<Dock class="go-dock" reserve={64}>
					<button class="btn secondary" onclick={() => void skip()} disabled={skipped || busy}>
						<SkipForward size={17} />
						{skipped ? t('streak.skipUsed') : t('streak.skip')}
					</button>
				</Dock>
			{:else}
				{#if phase === 'over'}
					<div class="result" data-testid="streak-result">
						<b class="big">{t('streak.over')}</b>
						<span class="score-line">{t('streak.score', { n: score })}</span>
						{#if newBest}<span class="new"><Trophy size={15} /> {t('streak.newBest')}</span>{/if}
						{#if solution}<p class="muted">{t('streak.overText', { move: solution })}</p>{/if}
					</div>
				{/if}
				<Dock class="go-dock" reserve={64}>
					<button class="btn go" onclick={() => void start()} data-testid="streak-start">
						{#if phase === 'over'}<RotateCcw size={17} /> {t('streak.again')}{:else}{t(
								'streak.start'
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
		color: var(--tile-puzzle-ink);
	}

	.arena {
		display: grid;
		gap: 1rem;
	}

	.board-col {
		width: 100%;
		max-width: min(600px, calc(100svh - 280px));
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
		min-height: 56px;
		padding-bottom: 0.5rem;
	}

	.side {
		font-weight: 650;
		color: var(--text-2);
	}

	/* die Serie als große Zahl: sie ist das Spiel */
	.count {
		font-family: var(--font-display);
		font-size: 2.6rem;
		font-weight: 800;
		line-height: 0.9;
		letter-spacing: -0.03em;
		color: var(--c-puzzle);
		font-variant-numeric: tabular-nums;
	}

	.intro {
		font-size: 0.95rem;
		line-height: 1.45;
		color: var(--text-2);
		max-width: 46ch;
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
		line-height: 1.45;
	}

	.result {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}

	.big {
		font-family: var(--font-display);
		font-size: 1.7rem;
		letter-spacing: -0.02em;
	}

	.score-line {
		font-weight: 650;
	}

	.new {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font-weight: 700;
		color: var(--warn-text);
	}

	.go {
		width: 100%;
		gap: 0.4rem;
		background: var(--c-puzzle);
		color: #fff;
	}

	.secondary {
		width: 100%;
		gap: 0.4rem;
	}

	.btn:disabled {
		opacity: 0.5;
	}

	@media (max-width: 767px) {
		/* während der Serie: Zahl oben, Überspringen in der Leiste unten */
		.panel.running {
			display: none;
		}
		.board-col {
			max-width: min(
				100%,
				calc(100svh - var(--dock-h) - var(--tabbar-space) - var(--safe-top) - 190px)
			);
		}
	}
</style>
