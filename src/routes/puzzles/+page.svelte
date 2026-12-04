<script lang="ts">
	/**
	 * Puzzle-Übersicht (seit 0.15.0): oben das nächste Puzzle als Vorschau – ein Tipp, und genau dieses
	 * kommt –, darunter Training (des Tages, Wiederholen, eigene Fehler, Motive) und die Minispiele,
	 * gruppiert nach dem, was sie trainieren. Der Löser selbst liegt unter /puzzles/train; alte Links mit
	 * ?mode= oder ?theme= leiten dorthin weiter.
	 */
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import Repeat from '@lucide/svelte/icons/repeat';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import Check from '@lucide/svelte/icons/check';
	import ChessKnight from '@lucide/svelte/icons/chess-knight';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import ScanEye from '@lucide/svelte/icons/scan-eye';
	import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right';
	import type { Component } from 'svelte';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import AvatarButton from '#lib/ui/AvatarButton.svelte';
	import MiniBoard from '#lib/ui/MiniBoard.svelte';
	import { NEXT_PUZZLE_KEY, PuzzleRun, pickPuzzle, type Puzzle } from '#lib/training/puzzles.js';
	import { getPuzzleRating, isProvisional, recentPuzzleResults } from '#lib/training/rating.js';
	import { puzzleTarget } from '#lib/training/difficulty.js';
	import { dueCards } from '#lib/training/srs.js';
	import { dailyGoal } from '#lib/training/planData.js';
	import { THEMES, themeName } from '#lib/data/themes.js';
	import { topBest, type CoordsBest } from '#lib/training/coords.js';
	import { db, getSetting, today } from '#lib/db/db.js';
	import { t } from '#lib/i18n/i18n.svelte.js';
	import type { Rating } from '#lib/training/glicko2.js';

	interface Preview {
		puzzle: Puzzle;
		fen: string;
		color: 'white' | 'black';
	}

	let rating = $state<Rating | null>(null);
	let solvedToday = $state(0);
	let goal = $state(5);
	let dailyDone = $state(false);
	let dueCount = $state(0);
	let mistakeCount = $state(0);
	let preview = $state.raw<Preview | null>(null);
	let previewFailed = $state(false);
	let records = $state<{
		storm: number;
		streak: number;
		coords: number;
		knight: number | null;
		safety: number;
	}>({ storm: 0, streak: 0, coords: 0, knight: null, safety: 0 });

	const coreThemes = THEMES.filter((th) => th.core);

	onMount(() => {
		// alte Links (Tagesplan, Coach, Lesezeichen) auf den Löser weiterleiten
		const q = page.url.searchParams;
		if (q.has('mode') || q.has('theme')) {
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- Pfad ist aufgelöst, nur die Suche hängt dran
			void goto(`${resolve('/puzzles/train')}${page.url.search}`, { replaceState: true });
			return;
		}
		void load();
	});

	async function load() {
		const [r, act, g, dd, due, mist] = await Promise.all([
			getPuzzleRating(),
			db.activity.get(today()),
			dailyGoal(),
			getSetting<string>('dailyDone', ''),
			dueCards('puzzle'),
			dueCards('mistake')
		]);
		rating = r;
		solvedToday = act?.puzzles ?? 0;
		goal = g;
		dailyDone = dd === today();
		dueCount = due.length;
		mistakeCount = mist.length;
		void loadPreview(r);
		void loadRecords();
	}

	async function loadRecords() {
		const now = new Date(Date.now());
		const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
		const [storm, streak, coords, knight, safety] = await Promise.all([
			getSetting<number>('stormBest', 0),
			getSetting<number>('streakBest', 0),
			getSetting<CoordsBest>('coordsBest', {}),
			getSetting<number | null>('knightBest', null),
			db.puzzleAttempts
				.where('date')
				.aboveOrEqual(start.getTime())
				.filter((a) => a.source === 'safety')
				.count()
		]);
		records = { storm, streak, coords: topBest(coords), knight, safety };
	}

	/** das nächste Puzzle schon hier auswählen – der Löser übernimmt genau dieses (NEXT_PUZZLE_KEY) */
	async function loadPreview(r: Rating) {
		try {
			const recent = await db.puzzleAttempts.orderBy('date').reverse().limit(3000).toArray();
			const puzzle = await pickPuzzle({
				rating: puzzleTarget(r.rating, await recentPuzzleResults()),
				exclude: new Set(recent.map((a) => a.puzzleId))
			});
			const run = new PuzzleRun(puzzle);
			run.playIntro();
			preview = { puzzle, fen: run.game.fen, color: run.playerColor };
			sessionStorage.setItem(NEXT_PUZZLE_KEY, JSON.stringify(puzzle));
		} catch {
			// offline ohne Pakete: die Karte bleibt ein Knopf ohne Vorschau
			previewFailed = true;
		}
	}

	const fmtTime = (ms: number) => {
		const s = Math.round(ms / 1000);
		return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
	};

	interface GameTile {
		key: string;
		href: string;
		title: string;
		desc: string;
		/** Kennzeichen: kurzer Text (c3, 3:00) oder Symbol */
		glyph?: string;
		icon?: Component;
		tone: 'coach' | 'learn' | 'puzzle' | 'play' | 'games' | 'stars';
		meta: string;
		fresh?: boolean;
		testid?: string;
	}

	const groups = $derived<{ key: string; title: string; tiles: GameTile[] }[]>([
		{
			key: 'see',
			title: t('hub.groups.see'),
			tiles: [
				{
					key: 'coords',
					href: resolve('/puzzles/coords'),
					title: t('coords.title'),
					desc: t('hub.desc.coords'),
					glyph: 'c3',
					tone: 'coach',
					meta: records.coords ? t('hub.record', { n: records.coords }) : t('hub.fresh'),
					fresh: !records.coords,
					testid: 'tile-coords'
				},
				{
					key: 'knight',
					href: resolve('/puzzles/knight'),
					title: t('knight.title'),
					desc: t('hub.desc.knight'),
					icon: ChessKnight,
					tone: 'learn',
					meta:
						records.knight !== null
							? t('hub.bestTime', { t: fmtTime(records.knight) })
							: t('hub.fresh'),
					fresh: records.knight === null,
					testid: 'tile-knight'
				},
				{
					key: 'scan',
					href: resolve('/puzzles/scan'),
					title: t('scan.title'),
					desc: t('hub.desc.scan'),
					icon: ScanEye,
					tone: 'puzzle',
					meta: '',
					testid: 'chip-scan'
				}
			]
		},
		{
			key: 'safe',
			title: t('hub.groups.safe'),
			tiles: [
				{
					key: 'safety',
					href: resolve('/puzzles/safety'),
					title: t('safety.eyebrow'),
					desc: t('hub.desc.safety'),
					icon: ShieldCheck,
					tone: 'games',
					meta: records.safety ? t('hub.todayN', { n: records.safety }) : '',
					testid: 'chip-safety'
				},
				{
					key: 'decision',
					href: resolve('/puzzles/decision'),
					title: t('decision.title'),
					desc: t('hub.desc.decision'),
					icon: ArrowLeftRight,
					tone: 'play',
					meta: ''
				}
			]
		},
		{
			key: 'speed',
			title: t('hub.groups.speed'),
			tiles: [
				{
					key: 'storm',
					href: resolve('/puzzles/storm'),
					title: t('storm.title'),
					desc: t('hub.desc.storm'),
					glyph: '3:00',
					tone: 'stars',
					meta: records.storm ? t('hub.record', { n: records.storm }) : ''
				},
				{
					key: 'streak',
					href: resolve('/puzzles/streak'),
					title: t('streak.title'),
					desc: t('hub.desc.streak'),
					glyph: '1+1',
					tone: 'puzzle',
					meta: records.streak ? t('hub.record', { n: records.streak }) : t('hub.fresh'),
					fresh: !records.streak,
					testid: 'tile-streak'
				}
			]
		}
	]);

	const sideName = $derived(
		preview ? t(preview.color === 'white' ? 'common.white' : 'common.black') : ''
	);
	const goalPct = $derived(Math.min(100, goal ? (solvedToday / goal) * 100 : 0));
</script>

<svelte:head><title>{t('puzzles.title')} – Rookie</title></svelte:head>

<PageHeader eyebrow={t('puzzles.eyebrow')} title={t('puzzles.title')}>
	{#snippet action()}
		<div class="head-right">
			<span class="rating-pill" title={t('puzzles.ratingTitle')}>
				<span>{t('puzzles.rating')}</span>
				<b
					>{rating ? Math.round(rating.rating) : '–'}{#if rating && isProvisional(rating)}?{/if}</b
				>
			</span>
			<AvatarButton />
		</div>
	{/snippet}
</PageHeader>

<div class="hub">
	<!-- Das nächste Puzzle: die Stellung selbst ist der Einstieg -->
	<a class="next pressable" href={resolve('/puzzles/train')} data-testid="hub-next">
		<div class="next-board" class:empty={!preview}>
			{#if preview}
				<MiniBoard fen={preview.fen} orientation={preview.color} size={148} />
			{:else if !previewFailed}
				<span class="skeleton board-skel"></span>
			{/if}
		</div>
		<div class="next-text">
			<span class="next-kicker">{t('hub.next')}</span>
			<b class="next-title">
				{#if preview}
					{t('hub.nextFor', { side: sideName, r: preview.puzzle.rating })}
				{:else if previewFailed}
					{t('puzzles.forYou')}
				{:else}
					{t('hub.loading')}
				{/if}
			</b>
			<div
				class="goal"
				role="progressbar"
				aria-valuemin={0}
				aria-valuemax={goal}
				aria-valuenow={Math.min(solvedToday, goal)}
				aria-label={t('puzzles.todayGoal')}
			>
				<span class="goal-track"><span style:width="{goalPct}%"></span></span>
				<span class="goal-n">{Math.min(solvedToday, goal)}/{goal}</span>
			</div>
			<span class="btn next-go">{t('hub.solve')} <ArrowRight size={17} /></span>
		</div>
	</a>

	<section class="training" aria-labelledby="hub-training">
		<h2 id="hub-training">{t('hub.training')}</h2>
		<ul class="rows">
			<li>
				<a class="row" href={resolve('/puzzles/train?mode=daily')}>
					<span class="row-ico"><CalendarDays size={19} /></span>
					<span class="row-name">{t('puzzles.dailyTitle')}</span>
					<span class="row-meta" class:done={dailyDone}>
						{#if dailyDone}<Check size={15} strokeWidth={3} /> {t('hub.dailyDone')}{/if}
					</span>
				</a>
			</li>
			<li>
				<a class="row" href={resolve('/puzzles/train?mode=review')}>
					<span class="row-ico"><Repeat size={19} /></span>
					<span class="row-name">{t('puzzles.review')}</span>
					<span class="row-meta" class:hot={dueCount > 0}
						>{dueCount ? t('hub.due', { n: dueCount }) : t('hub.nothingDue')}</span
					>
				</a>
			</li>
			<li>
				<a class="row" href={resolve('/puzzles/train?mode=mistakes')}>
					<span class="row-ico"><Sparkles size={19} /></span>
					<span class="row-name">{t('puzzles.mistakes')}</span>
					<span class="row-meta" class:hot={mistakeCount > 0}
						>{mistakeCount ? t('hub.due', { n: mistakeCount }) : t('hub.nothingDue')}</span
					>
				</a>
			</li>
		</ul>
		<h3>{t('hub.themes')}</h3>
		<div class="themes">
			{#each coreThemes as th (th.key)}
				<a class="theme" href={resolve(`/puzzles/train?theme=${th.key}`)}>{themeName(th.key)}</a>
			{/each}
		</div>
	</section>

	<section class="games" aria-labelledby="hub-games">
		<h2 id="hub-games">{t('hub.games')}</h2>
		{#each groups as g (g.key)}
			<div class="group">
				<h3>{g.title}</h3>
				<div class="tiles">
					{#each g.tiles as tile (tile.key)}
						<!-- eslint-disable svelte/no-navigation-without-resolve -- href ist bereits aufgelöst -->
						<a
							class="tile pressable"
							href={tile.href}
							style:--tone="var(--tile-{tile.tone})"
							style:--ink="var(--tile-{tile.tone}-ink)"
							data-testid={tile.testid}
						>
							<span class="stamp" aria-hidden="true">
								{#if tile.glyph}<span class="glyph">{tile.glyph}</span
									>{:else if tile.icon}<tile.icon size={24} strokeWidth={2.2} />{/if}
							</span>
							<span class="tile-title">{tile.title}</span>
							<span class="tile-desc">{tile.desc}</span>
							{#if tile.meta}<span class="tile-meta" class:fresh={tile.fresh}>{tile.meta}</span
								>{/if}
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					{/each}
				</div>
			</div>
		{/each}
	</section>
</div>

<style>
	.hub {
		display: grid;
		gap: 1.6rem;
		max-width: 1000px;
	}

	@media (min-width: 900px) {
		.hub {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr);
			align-items: start;
			column-gap: 2rem;
		}
		.next {
			grid-column: 1;
		}
		.training {
			grid-column: 1;
		}
		.games {
			grid-column: 2;
			grid-row: 1 / span 2;
		}
	}

	h2 {
		font-size: 1.2rem;
		letter-spacing: -0.01em;
		margin-bottom: 0.6rem;
	}

	h3 {
		font-size: 0.85rem;
		font-weight: 650;
		color: var(--text-2);
		margin: 1rem 0 0.5rem;
	}

	.group:first-of-type h3 {
		margin-top: 0;
	}

	.head-right {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.rating-pill {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		line-height: 1.1;
		padding: 0.3rem 0.75rem;
		border-radius: 14px;
		background: var(--surface);
		border: 1px solid var(--line);
	}

	.rating-pill span {
		font-size: 0.68rem;
		color: var(--text-3);
	}

	.rating-pill b {
		font-family: var(--font-num);
		font-weight: 600;
		font-size: 1.15rem;
		color: var(--c-puzzle);
		font-variant-numeric: tabular-nums;
	}

	/* ── nächstes Puzzle: die Stellung ist der Held ── */
	.next {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 1rem;
		align-items: center;
		padding: 0.9rem;
		border-radius: var(--radius-tile);
		background: var(--tile-puzzle);
		color: var(--tile-text);
	}

	.next-board {
		width: 148px;
		height: 148px;
		border-radius: 10px;
		overflow: hidden;
		box-shadow:
			0 0 0 3px color-mix(in srgb, var(--tile-puzzle-ink) 18%, transparent),
			0 10px 22px -14px rgb(0 0 0 / 0.5);
	}

	.next-board.empty {
		background: color-mix(in srgb, var(--tile-puzzle-ink) 10%, transparent);
	}

	.board-skel {
		display: block;
		width: 100%;
		height: 100%;
	}

	.next-text {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		min-width: 0;
	}

	.next-kicker {
		font-size: 0.82rem;
		font-weight: 650;
		color: var(--tile-puzzle-ink);
	}

	.next-title {
		font-family: var(--font-display);
		font-size: 1.2rem;
		line-height: 1.2;
		letter-spacing: -0.01em;
	}

	.goal {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.goal-track {
		flex: 1;
		height: 6px;
		border-radius: 999px;
		background: color-mix(in srgb, var(--tile-puzzle-ink) 15%, transparent);
		overflow: hidden;
	}

	.goal-track span {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: var(--tile-puzzle-ink);
		transition: width var(--dur) var(--ease-out);
	}

	.goal-n {
		font-family: var(--font-num);
		font-size: 0.85rem;
		font-weight: 600;
		color: var(--tile-text-2);
		font-variant-numeric: tabular-nums;
	}

	.next-go {
		align-self: flex-start;
		gap: 0.35rem;
		background: var(--c-puzzle);
		color: #fff;
	}

	@media (max-width: 380px) {
		.next {
			grid-template-columns: 1fr;
		}
		.next-board {
			width: 100%;
			height: auto;
			aspect-ratio: 1;
		}
		.next-board :global(*) {
			max-width: 100%;
		}
	}

	/* ── Training: ruhige Liste ── */
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
		border-radius: var(--radius-l);
		background: var(--surface);
		border: 1px solid var(--line);
		overflow: hidden;
	}

	.rows li + li {
		border-top: 1px solid var(--line);
	}

	.row {
		display: grid;
		grid-template-columns: 36px 1fr auto;
		align-items: center;
		gap: 0.75rem;
		min-height: 56px;
		padding: 0.35rem 1rem 0.35rem 0.75rem;
		color: var(--text);
		transition: background-color var(--dur-fast) var(--ease-out);
	}

	.row:hover {
		background: var(--surface-2);
	}

	.row-ico {
		display: grid;
		place-items: center;
		width: 36px;
		height: 36px;
		border-radius: 11px;
		background: var(--tile-puzzle);
		color: var(--tile-puzzle-ink);
	}

	.row-name {
		font-weight: 650;
	}

	.row-meta {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		font-size: 0.85rem;
		color: var(--text-3);
		font-variant-numeric: tabular-nums;
	}

	.row-meta.hot {
		color: var(--accent);
		font-weight: 650;
	}

	.row-meta.done {
		color: var(--good-text);
		font-weight: 650;
	}

	.themes {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	.theme {
		display: inline-flex;
		align-items: center;
		min-height: 40px;
		padding: 0 0.9rem;
		border-radius: 999px;
		background: var(--surface);
		border: 1px solid var(--line-strong);
		color: var(--text);
		font-size: 0.88rem;
		font-weight: 600;
	}

	.theme:hover {
		border-color: var(--c-puzzle);
		color: var(--c-puzzle);
	}

	/* ── Minispiele: Kacheln mit einem Stempel, der das Spiel zeigt ── */
	.tiles {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--bento-gap);
	}

	.tile {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		min-height: 150px;
		padding: 0.95rem;
		border-radius: 22px;
		background: var(--tone);
		color: var(--tile-text);
	}

	.stamp {
		display: grid;
		place-items: center;
		width: 52px;
		height: 52px;
		margin-bottom: 0.45rem;
		border-radius: 14px;
		color: var(--ink);
		/* ein Schachfeld: hell mit einer dunklen Ecke – das Kennzeichen sitzt darauf */
		background:
			linear-gradient(135deg, transparent 62%, color-mix(in srgb, var(--ink) 14%, transparent) 62%),
			color-mix(in srgb, var(--surface) 70%, transparent);
	}

	.glyph {
		font-family: var(--font-display);
		font-size: 1.3rem;
		font-weight: 750;
		letter-spacing: -0.03em;
		font-variant-numeric: tabular-nums;
	}

	.tile-title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 1.02rem;
		line-height: 1.2;
	}

	.tile-desc {
		font-size: 0.82rem;
		line-height: 1.35;
		color: var(--tile-text-2);
	}

	.tile-meta {
		margin-top: auto;
		padding-top: 0.5rem;
		font-size: 0.8rem;
		font-weight: 650;
		color: var(--ink);
		font-variant-numeric: tabular-nums;
	}

	.tile-meta.fresh {
		align-self: flex-start;
		padding: 0.15rem 0.55rem;
		margin-top: auto;
		border-radius: 999px;
		background: var(--ink);
		color: var(--tone);
	}

	@media (min-width: 560px) and (max-width: 899px) {
		.tiles {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
</style>
