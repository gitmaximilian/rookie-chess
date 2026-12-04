<script lang="ts">
	/**
	 * Koordinaten-Training (lib/training/coords.ts): 30 Sekunden Felder finden oder benennen.
	 *
	 * Gestaltung: Im Mittelpunkt steht die Feld-Plakette – das gesuchte Feld groß, auf der Farbe dieses
	 * Feldes (helles/dunkles Holz wie auf dem Brett). Die Farbe ist ein Lernhinweis, die Zeit läuft an ihrer
	 * Unterkante ab. Einstellungen stehen vor dem Start über dem Brett (das Brett zeigt die Wahl sofort),
	 * Start und Tastenfeld liegen auf dem Handy in der festen Leiste unten.
	 */
	import { onDestroy, onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Trophy from '@lucide/svelte/icons/trophy';
	import Play from '@lucide/svelte/icons/play';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import Board from '#lib/ui/board/Board.svelte';
	import Dock from '#lib/ui/Dock.svelte';
	import {
		FILES,
		RANKS,
		ROUND_MS,
		coordsLevel,
		isDark,
		randomSquare,
		updateBest,
		type CoordsBest,
		type CoordsMode,
		type CoordsSide
	} from '#lib/training/coords.js';
	import { bumpActivity, getSetting, setSetting } from '#lib/db/db.js';
	import { sound } from '#lib/ui/sound.js';
	import { t } from '#lib/i18n/i18n.svelte.js';

	const EMPTY = '8/8/8/8/8/8/8/8 w - - 0 1';

	let phase = $state<'intro' | 'running' | 'over'>('intro');
	let mode = $state<CoordsMode>('find');
	let side = $state<CoordsSide>('white');
	let labels = $state(true);
	let orientation = $state<'white' | 'black'>('white');
	let current = $state<string | null>(null);
	let upcoming = $state<string | null>(null);
	let score = $state(0);
	let misses = $state(0);
	let left = $state(ROUND_MS);
	let best = $state<CoordsBest>({});
	let newBest = $state(false);
	let flash = $state<'' | 'good' | 'bad'>('');
	let shake = $state(false);
	let wrongAt = $state<string | null>(null);
	let pickFile = $state<string | null>(null);
	let pickRank = $state<string | null>(null);
	let timer: ReturnType<typeof setInterval> | null = null;
	let wrongTimer: ReturnType<typeof setTimeout> | null = null;
	let deadline = 0;

	const record = $derived(best[`${mode}-${orientation}`] ?? 0);

	onMount(async () => {
		best = await getSetting<CoordsBest>('coordsBest', {});
		const prefs = await getSetting<{ mode: CoordsMode; side: CoordsSide; labels: boolean } | null>(
			'coordsPrefs',
			null
		);
		if (prefs) ({ mode, side, labels } = prefs);
		orientation = side === 'black' ? 'black' : 'white';
	});

	onDestroy(() => {
		if (timer) clearInterval(timer);
		if (wrongTimer) clearTimeout(wrongTimer);
	});

	function chooseSide(sd: CoordsSide) {
		side = sd;
		if (sd !== 'random') orientation = sd;
	}

	function start() {
		void setSetting('coordsPrefs', { mode, side, labels });
		orientation = side === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : side;
		score = 0;
		misses = 0;
		newBest = false;
		wrongAt = null;
		pickFile = null;
		pickRank = null;
		current = randomSquare(null);
		upcoming = randomSquare(current);
		phase = 'running';
		deadline = Date.now() + ROUND_MS;
		left = ROUND_MS;
		timer = setInterval(() => {
			left = Math.max(0, deadline - Date.now());
			if (left === 0) void finish();
		}, 50);
	}

	async function finish() {
		if (phase !== 'running') return;
		if (timer) clearInterval(timer);
		timer = null;
		phase = 'over';
		current = null;
		wrongAt = null;
		const res = updateBest(best, { mode, side: orientation, score, misses, date: Date.now() });
		newBest = res.isNew && score > 0;
		if (res.best !== best) {
			best = res.best;
			await setSetting('coordsBest', best);
		}
		if (score > 0) await bumpActivity('reviews');
		if (newBest) sound.good();
	}

	function blink(k: 'good' | 'bad') {
		flash = k;
		setTimeout(() => (flash = ''), 220);
	}

	function answer(square: string) {
		if (phase !== 'running' || !current) return;
		if (square === current) {
			score++;
			wrongAt = null;
			blink('good');
			current = upcoming;
			upcoming = randomSquare(current);
			return;
		}
		misses++;
		// das angetippte Feld nennt kurz seinen Namen – auch ein Fehler lehrt ein Feld
		wrongAt = square;
		if (wrongTimer) clearTimeout(wrongTimer);
		wrongTimer = setTimeout(() => (wrongAt = null), 900);
		shake = true;
		setTimeout(() => (shake = false), 300);
		blink('bad');
		sound.bad();
	}

	function onSquare(square: string) {
		if (mode === 'find') answer(square);
	}

	function pick(kind: 'file' | 'rank', v: string) {
		if (phase !== 'running' || mode !== 'name') return;
		if (kind === 'file') pickFile = v;
		else pickRank = v;
		if (pickFile && pickRank) {
			const sq = pickFile + pickRank;
			pickFile = null;
			pickRank = null;
			answer(sq);
		}
	}

	function onKey(e: KeyboardEvent) {
		if (phase !== 'running' && e.key === 'Enter') return start();
		if (phase !== 'running' || mode !== 'name') return;
		const k = e.key.toLowerCase();
		if ((FILES as readonly string[]).includes(k)) pick('file', k);
		else if ((RANKS as readonly string[]).includes(k)) pick('rank', k);
	}

	/** benennen: das Feld flächig färben – ein Kreis allein ist auf dem Handy zu blass */
	const markSquare = $derived<[string, string] | undefined>(
		phase === 'running' && mode === 'name' && current ? [current, current] : undefined
	);
	const badge = $derived(
		wrongAt && phase === 'running'
			? {
					square: wrongAt,
					text: wrongAt,
					color: 'var(--bad)',
					label: t('coords.wrong', { sq: wrongAt })
				}
			: null
	);
	const secs = $derived(Math.ceil(left / 1000));
	const level = $derived(coordsLevel(score));
	/** was in der Plakette steht: beim Finden das Feld, beim Benennen die bisherige Eingabe */
	const plateText = $derived(
		mode === 'find' ? (current ?? '') : `${pickFile ?? '?'}${pickRank ?? '?'}`
	);
	/** Plakette in der Farbe des Feldes – beim Benennen neutral (die Farbe würde die Antwort halb verraten) */
	const plateTone = $derived(
		mode === 'find' && current ? (isDark(current) ? 'dark' : 'light') : 'neutral'
	);
</script>

<svelte:head><title>{t('coords.title')} – Rookie</title></svelte:head>
<svelte:window onkeydown={onKey} />

<div class="wrap">
	<header class="top">
		<a class="back" href={resolve('/puzzles')} aria-label={t('puzzles.toHub')}
			><ArrowLeft size={20} /></a
		>
		<h1>{t('coords.title')}</h1>
		{#if record}<span class="rec" title={t('coords.best', { n: record })}
				><Trophy size={14} /> {record}</span
			>{/if}
	</header>

	<div class="arena">
		<div class="board-col">
			<!-- feste Höhe für alle drei Zustände: das Brett springt nie -->
			<div class="stage">
				{#if phase === 'running'}
					<div class="plate" class:shake aria-live="polite">
						<span class="chip {plateTone}" data-testid="coords-target">{plateText}</span>
						<span class="plate-mid">
							<span class="plate-ask"
								>{mode === 'find' ? t('coords.findPrompt') : t('coords.namePrompt')}</span
							>
							{#if mode === 'find' && upcoming}<span class="plate-next"
									>{t('coords.then', { sq: upcoming })}</span
								>{/if}
						</span>
						<span class="plate-score">
							<b data-testid="coords-score">{score}</b>
							<span class:low={secs <= 5}>{secs} s</span>
						</span>
						<span class="plate-time" style:transform="scaleX({left / ROUND_MS})"></span>
					</div>
				{:else if phase === 'over'}
					<div class="plate result" data-testid="coords-result">
						<span class="chip score-chip">{score}</span>
						<span class="plate-mid">
							<b class="result-title"
								>{#if newBest}<Trophy size={16} /> {t('coords.newBest')}{:else}{t('coords.score', {
										n: score
									})}{/if}</b
							>
							<span class="plate-ask"
								>{t(`coords.level.${level}`)}{misses
									? ` ${t('coords.missesShort', { n: misses })}`
									: ''}</span
							>
						</span>
					</div>
				{:else}
					<div class="setup">
						<div class="seg big" role="radiogroup" aria-label={t('coords.modeLabel')}>
							{#each ['find', 'name'] as const as m (m)}
								<button role="radio" aria-checked={mode === m} onclick={() => (mode = m)}
									>{t(`coords.mode.${m}`)}</button
								>
							{/each}
						</div>
						<div class="setup-row">
							<div class="seg" role="radiogroup" aria-label={t('coords.sideLabel')}>
								{#each ['white', 'black', 'random'] as const as sd (sd)}
									<button role="radio" aria-checked={side === sd} onclick={() => chooseSide(sd)}>
										<span class="dot {sd}" aria-hidden="true"></span>
										{t(`coords.side.${sd}`)}
									</button>
								{/each}
							</div>
							<button
								class="labels"
								aria-pressed={labels}
								onclick={() => (labels = !labels)}
								title={t('coords.labels')}
								aria-label={t('coords.labels')}>a1</button
							>
						</div>
					</div>
				{/if}
			</div>

			<Board
				fen={EMPTY}
				{orientation}
				coordinates={labels}
				{flash}
				{onSquare}
				{badge}
				lastMove={markSquare}
				tint={markSquare ? 'rgb(47 111 208 / 0.82)' : null}
				label={t('coords.board')}
			/>
		</div>

		<aside class="side">
			{#if phase === 'running' && mode === 'name'}
				<Dock class="pad-dock" reserve={124}>
					<div class="pad" data-testid="coords-pad">
						<div class="keys" role="group" aria-label={t('coords.file')}>
							{#each FILES as f (f)}
								<button class="key" class:on={pickFile === f} onclick={() => pick('file', f)}
									>{f}</button
								>
							{/each}
						</div>
						<div class="keys" role="group" aria-label={t('coords.rank')}>
							{#each RANKS as r (r)}
								<button class="key" class:on={pickRank === r} onclick={() => pick('rank', r)}
									>{r}</button
								>
							{/each}
						</div>
					</div>
				</Dock>
			{:else if phase !== 'running'}
				{#if phase === 'intro'}<p class="intro">{t('coords.intro')}</p>{/if}
				<Dock class="go-dock" reserve={64}>
					<div class="go-row">
						{#if phase === 'over'}
							<button
								class="btn change"
								onclick={() => (phase = 'intro')}
								aria-label={t('coords.change')}
								title={t('coords.change')}
								data-testid="coords-change"><SlidersHorizontal size={19} /></button
							>
						{/if}
						<button class="btn go" onclick={start} data-testid="coords-start">
							{#if phase === 'over'}<RotateCcw size={18} />
								{t('coords.again')}{:else}<Play size={18} />
								{t('coords.start')}{/if}
						</button>
					</div>
				</Dock>
			{/if}
		</aside>
	</div>
</div>

<style>
	.wrap {
		max-width: 1100px;
	}

	/* ── Kopf: zurück, Titel, Rekord in einer Zeile ── */
	.top {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		margin: 0 0 0.6rem;
	}

	.back {
		display: grid;
		place-items: center;
		flex: none;
		width: 44px;
		height: 44px;
		margin-left: -0.6rem;
		border-radius: 50%;
		color: var(--text-2);
	}

	.back:hover {
		background: var(--surface-2);
	}

	h1 {
		flex: 1;
		font-size: clamp(1.5rem, 5vw, 2.2rem);
		letter-spacing: -0.02em;
	}

	.rec {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.25rem 0.65rem;
		border-radius: 999px;
		background: var(--tile-coach);
		color: var(--tile-coach-ink);
		font-size: 0.9rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	.arena {
		display: grid;
		gap: 1rem;
	}

	.board-col {
		width: 100%;
		max-width: min(600px, calc(100svh - 260px));
		margin: 0 auto;
	}

	/* ── Bühne über dem Brett: Einstellungen, Plakette oder Ergebnis – immer gleich hoch ── */
	.stage {
		height: 92px;
		margin-bottom: 0.6rem;
	}

	/* ── die Feld-Plakette ── */
	.plate {
		position: relative;
		display: grid;
		grid-template-columns: auto 1fr auto;
		align-items: center;
		gap: 0.85rem;
		height: 100%;
		padding: 0.5rem 0.9rem 0.5rem 0.5rem;
		border-radius: 20px;
		background: var(--surface);
		border: 1px solid var(--line);
		overflow: hidden;
	}

	.plate.shake {
		animation: shake 280ms ease-out;
	}

	.chip {
		display: grid;
		place-items: center;
		width: 74px;
		height: 74px;
		border-radius: 14px;
		font-family: var(--font-display);
		font-size: 2.3rem;
		font-weight: 800;
		letter-spacing: -0.04em;
		line-height: 1;
		font-variant-numeric: tabular-nums;
		transition:
			background-color 120ms ease-out,
			color 120ms ease-out;
	}

	/* gleiche Holztöne wie das Brett (board.css) – die Farbe verrät, ob das Feld hell oder dunkel ist */
	.chip.light {
		background: var(--sq-light);
		color: var(--sq-coord-light);
		box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.08);
	}

	.chip.dark {
		background: var(--sq-dark);
		color: var(--sq-coord-dark);
	}

	.chip.neutral {
		background: rgb(47 111 208 / 0.14);
		color: #2f6fd0;
	}

	.plate-mid {
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		min-width: 0;
	}

	.plate-ask {
		font-size: 0.88rem;
		font-weight: 600;
		line-height: 1.3;
		color: var(--text-2);
	}

	.plate-next {
		font-size: 0.82rem;
		color: var(--text-3);
		font-variant-numeric: tabular-nums;
	}

	.plate-score {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		line-height: 1;
		font-variant-numeric: tabular-nums;
	}

	.plate-score b {
		font-family: var(--font-display);
		font-size: 2.1rem;
		font-weight: 750;
		letter-spacing: -0.03em;
	}

	.plate-score span {
		margin-top: 0.2rem;
		font-size: 0.85rem;
		font-weight: 600;
		color: var(--text-2);
	}

	.plate-score span.low {
		color: var(--bad-text);
	}

	/* die Zeit läuft an der Unterkante der Plakette ab */
	.plate-time {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		height: 5px;
		background: var(--c-coach);
		transform-origin: left;
	}

	/* Ergebnis: dieselbe Plakette, die Zahl im Feld */
	.plate.result {
		grid-template-columns: auto 1fr;
		background: var(--tile-coach);
		border-color: transparent;
	}

	.score-chip {
		background: var(--surface);
		color: var(--tile-coach-ink);
	}

	.result-title {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		font-family: var(--font-display);
		font-size: 1.15rem;
		letter-spacing: -0.01em;
		color: var(--tile-coach-ink);
	}

	.result .plate-ask {
		color: var(--text);
		font-weight: 500;
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	/* ── Einstellungen vor dem Start ── */
	.setup {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		height: 100%;
	}

	.setup-row {
		display: flex;
		gap: 0.4rem;
	}

	.seg {
		flex: 1;
		display: flex;
		gap: 2px;
		padding: 3px;
		border-radius: 14px;
		background: var(--surface-2);
	}

	.seg button {
		flex: 1;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.35rem;
		min-height: 36px;
		border: 0;
		border-radius: 11px;
		background: transparent;
		color: var(--text-2);
		font: inherit;
		font-size: 0.86rem;
		font-weight: 600;
		cursor: pointer;
	}

	.seg.big button {
		font-size: 0.92rem;
	}

	.seg button[aria-checked='true'] {
		background: var(--surface);
		color: var(--text);
		box-shadow: 0 1px 3px rgb(0 0 0 / 0.12);
	}

	.dot {
		width: 11px;
		height: 11px;
		border-radius: 50%;
		border: 1.5px solid var(--text-2);
	}

	.dot.white {
		background: #fff;
	}

	.dot.black {
		background: #1c1a17;
		border-color: #1c1a17;
	}

	.dot.random {
		background: linear-gradient(90deg, #fff 50%, #1c1a17 50%);
	}

	/* Beschriftung an/aus: eine Taste mit „a1“, so wie es am Brettrand steht */
	.labels {
		flex: none;
		width: 52px;
		border: 0;
		border-radius: 14px;
		background: var(--surface-2);
		color: var(--text-3);
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 0.95rem;
		cursor: pointer;
		text-decoration: line-through;
	}

	.labels[aria-pressed='true'] {
		background: var(--tile-coach);
		color: var(--tile-coach-ink);
		text-decoration: none;
	}

	button:focus-visible {
		outline: 2px solid var(--c-coach);
		outline-offset: 2px;
	}

	/* ── Seite/Leiste ── */
	.intro {
		font-size: 0.92rem;
		line-height: 1.45;
		color: var(--text-2);
	}

	.go-row {
		display: flex;
		gap: 0.5rem;
	}

	.change {
		flex: none;
		width: 56px;
		padding: 0;
		background: var(--surface-2);
		color: var(--text);
	}

	.go {
		flex: 1;
		gap: 0.45rem;
		background: var(--c-coach);
		color: #fff;
	}

	.pad {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.keys {
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		gap: 5px;
	}

	.key {
		min-height: 46px;
		border: 0;
		border-radius: 11px;
		background: var(--surface-2);
		color: var(--text);
		font-family: var(--font-display);
		font-size: 1.2rem;
		font-weight: 700;
		cursor: pointer;
		box-shadow: inset 0 -3px 0 rgb(0 0 0 / 0.08);
	}

	.key.on {
		background: #2f6fd0;
		color: #fff;
		box-shadow: inset 0 -3px 0 rgb(0 0 0 / 0.2);
	}

	.key:active {
		transform: translateY(1px);
		box-shadow: none;
	}

	@keyframes shake {
		25% {
			transform: translateX(-5px);
		}
		75% {
			transform: translateX(5px);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.plate.shake {
			animation: none;
		}
	}

	@media (min-width: 1000px) {
		.arena {
			grid-template-columns: minmax(0, 1fr) 300px;
			align-items: start;
		}
		.board-col {
			max-width: min(640px, calc(100svh - 230px));
		}
		.side {
			display: flex;
			flex-direction: column;
			gap: 1rem;
			padding-top: 102px;
		}
	}

	@media (max-width: 999px) {
		/* unter dem Brett: die Erklärung nur, solange noch keine Runde lief */
		.intro {
			max-width: 46ch;
			margin: 0 auto;
			text-align: center;
		}
	}

	@media (max-width: 767px) {
		.board-col {
			max-width: min(
				100%,
				calc(100svh - var(--dock-h) - var(--tabbar-space) - var(--safe-top) - 170px)
			);
		}
	}
</style>
