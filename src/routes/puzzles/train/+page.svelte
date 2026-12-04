<script lang="ts">
	import DailyTaskProgress from '#lib/ui/DailyTaskProgress.svelte';
	import CommentBar from '#lib/ui/CommentBar.svelte';
	import Dock from '#lib/ui/Dock.svelte';
	import { onMount } from 'svelte';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Lightbulb from '@lucide/svelte/icons/lightbulb';
	import Eye from '@lucide/svelte/icons/eye';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Flame from '@lucide/svelte/icons/flame';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import Trophy from '@lucide/svelte/icons/trophy';
	import Repeat from '@lucide/svelte/icons/repeat';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';
	import Target from '@lucide/svelte/icons/target';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Check from '@lucide/svelte/icons/check';
	import PuzzleIcon from '@lucide/svelte/icons/puzzle';
	import X from '@lucide/svelte/icons/x';
	import Info from '@lucide/svelte/icons/info';
	import Board, { type Shape } from '#lib/ui/board/Board.svelte';
	import {
		PuzzleRun,
		pickPuzzle,
		dailyPuzzle,
		NEXT_PUZZLE_KEY,
		type Puzzle
	} from '#lib/training/puzzles.js';
	import { Game, sanForUci } from '#lib/chess/game.js';
	import { figurine } from '#lib/chess/notation.js';
	import {
		applyPuzzleResult,
		getPuzzleRating,
		isProvisional,
		recentPuzzleResults
	} from '#lib/training/rating.js';
	import { puzzleScore, puzzleTarget } from '#lib/training/difficulty.js';
	import { review, dueCards, formatInterval } from '#lib/training/srs.js';
	import { THEMES, themeName, themeAbout } from '#lib/data/themes.js';
	import { t } from '#lib/i18n/i18n.svelte.js';
	import { db, bumpActivity, today, getSetting, setSetting } from '#lib/db/db.js';
	import { dailyGoal } from '#lib/training/planData.js';
	import { sound } from '#lib/ui/sound.js';
	import { engine } from '#lib/engine/engine.js';
	import { scoreToCp } from '#lib/engine/uci.js';
	import type { Rating } from '#lib/training/glicko2.js';

	type Mode = 'rated' | 'review' | 'daily' | 'mistakes' | 'theme';

	let mode = $state<Mode>('rated');
	/** Schwerpunkt-Puzzles mit beigemischten anderen Themen (aus dem Tagesplan) */
	let mixFocus = false;
	let mixCount = 0;
	let theme = $state<string | null>(null);
	let showAllThemes = $state(false);
	// Themen-Chips eingeklappt, außer ein Thema ist gerade gewählt (z. B. aus dem Tagesplan)
	let themesOpen = $state(false);
	$effect(() => {
		if (mode === 'theme') themesOpen = true;
	});

	let rating = $state<Rating | null>(null);
	let delta = $state<number | null>(null);
	let dueCount = $state(0);
	let mistakeCount = $state(0);
	let streak = $state(0);
	let solvedToday = $state(0);
	let goal = $state(5);
	let planTask = $state(false);
	/** Tagesziel genau mit diesem Puzzle erreicht → nächste Aktion zeigen */
	let goalJustReached = $state(false);

	let run = $state.raw<PuzzleRun | null>(null);
	let v = $state(0);
	let status = $state<'loading' | 'intro' | 'solving' | 'solved' | 'failed' | 'empty' | 'error'>(
		'loading'
	);
	let feedback = $state<'' | 'good' | 'bad'>('');
	let shapes = $state<Shape[]>([]);
	let usedHint = $state(false);
	let usedSolution = $state(false);
	let nextReview = $state<string | null>(null);
	let errorMsg = $state('');
	let dailyDone = $state(false);
	let praiseIdx = $state(0);

	/** eigener Fehler: dein damaliger Zug (UCI) – wird erst gezeigt, dann suchst du den besseren */
	let played = $state<string | null>(null);
	/** kurz die Stellung nach deinem damaligen Zug zeigen */
	let preview = $state<{ fen: string; lastMove: [string, string] } | null>(null);
	const playedSan = $derived(played && run ? figurine(sanForUci(run.puzzle.fen, played)) : '');

	const fen = $derived.by(() => {
		void v;
		return preview?.fen ?? run?.game.fen ?? '8/8/8/8/8/8/8/8 w - - 0 1';
	});
	const lastMove = $derived.by(() => {
		void v;
		return preview?.lastMove ?? run?.game.lastMove;
	});
	const turn = $derived.by(() => {
		void v;
		return run?.game.turn ?? 'white';
	});
	const check = $derived.by(() => {
		void v;
		return run?.game.isCheck ?? false;
	});
	const dests = $derived.by(() => {
		void v;
		return status === 'solving' && run ? run.game.dests() : new Map<string, string[]>();
	});
	const orientation = $derived(run?.playerColor ?? 'white');
	const puzzle = $derived(run?.puzzle ?? null);

	onMount(async () => {
		const q = page.url.searchParams;
		const m = q.get('mode') as Mode | null;
		if (q.get('theme')) {
			mode = 'theme';
			theme = q.get('theme');
			mixFocus = q.get('mix') === '1';
		} else if (m && ['rated', 'review', 'daily', 'mistakes'].includes(m)) mode = m;
		rating = await getPuzzleRating();
		await refreshCounts();
		next();
	});

	async function refreshCounts() {
		dueCount = (await dueCards('puzzle')).length;
		mistakeCount = (await dueCards('mistake')).length;
		const act = await db.activity.get(today());
		const before = solvedToday;
		solvedToday = act?.puzzles ?? 0;
		goal = await dailyGoal();
		goalJustReached = before > 0 && before < goal && solvedToday >= goal;
		dailyDone = (await getSetting<string>('dailyDone', '')) === today();
	}

	/** Vorschau-Puzzle der Übersicht (einmalig, nur im Modus „Für dich“) */
	function takeHandoff(): Puzzle | null {
		try {
			const raw = sessionStorage.getItem(NEXT_PUZZLE_KEY);
			sessionStorage.removeItem(NEXT_PUZZLE_KEY);
			return raw ? (JSON.parse(raw) as Puzzle) : null;
		} catch {
			return null;
		}
	}

	async function seenIds(): Promise<Set<string>> {
		const recent = await db.puzzleAttempts.orderBy('date').reverse().limit(3000).toArray();
		return new Set(recent.map((a) => a.puzzleId));
	}

	async function loadPuzzle(): Promise<Puzzle | null> {
		if (mode === 'review') {
			const due = await dueCards('puzzle');
			return (due[0]?.data as Puzzle) ?? null;
		}
		if (mode === 'mistakes') {
			// Nicht dieselbe Aufgabe direkt noch einmal; ist nichts fällig, die als Nächstes fällige vorziehen
			const current = run?.puzzle.id;
			const other = (r: { data?: unknown }) => (r.data as Puzzle | undefined)?.id !== current;
			const due = await dueCards('mistake');
			const all = due.length
				? due
				: await db.reviewCards.where('kind').equals('mistake').sortBy('due');
			const pick = all.find(other) ?? all[0];
			return (pick?.data as Puzzle) ?? null;
		}
		if (mode === 'daily') return dailyPuzzle(today());
		// die Übersicht zeigt das nächste Puzzle schon als Vorschau – genau dieses kommt dann auch
		const handoff = takeHandoff();
		if (mode === 'rated' && handoff) return handoff;
		// Ziel ca. 80 % Erfolg: etwas unter der eigenen Wertung, nachgeregelt nach den letzten Ergebnissen
		return pickPuzzle({
			rating: puzzleTarget(rating?.rating ?? 800, await recentPuzzleResults()),
			// Schwerpunkt aus dem Tagesplan gemischt: jedes dritte Puzzle aus allen Themen –
			// im Spiel steht auch nicht dran, welches Motiv kommt (gemischtes Üben, Rohrer et al.)
			theme: mode === 'theme' && !(mixFocus && ++mixCount % 3 === 0) ? theme : null,
			exclude: await seenIds()
		});
	}

	/**
	 * Eigener Fehler: erst zeigen, was du damals gespielt hast (Zug kurz vorspielen, dann zurück),
	 * danach bleibt ein roter Pfeil stehen – so ist klar, welchen Zug du verbessern sollst.
	 */
	async function showPlayed(p: Puzzle) {
		played = null;
		preview = null;
		const row = await db.mistakes.get(p.id);
		if (!row?.played || run?.puzzle.id !== p.id) return;
		const g = new Game(p.fen);
		if (!g.play(row.played)) return;
		played = row.played;
		status = 'intro';
		preview = { fen: g.fen, lastMove: [row.played.slice(0, 2), row.played.slice(2, 4)] };
		shapes = [];
		await new Promise((r) => setTimeout(r, 1400));
		if (run?.puzzle.id !== p.id) return;
		preview = null;
		shapes = [{ orig: row.played.slice(0, 2), dest: row.played.slice(2, 4), brush: 'bad' }];
	}

	let countedForPlan = false;

	let loadToken = 0;
	async function next() {
		const token = ++loadToken;
		countedForPlan = false;
		failureRecorded = false;
		status = 'loading';
		feedback = '';
		shapes = [];
		usedHint = false;
		usedSolution = false;
		nextReview = null;
		delta = null;
		try {
			const p = await loadPuzzle();
			if (token !== loadToken) return;
			if (!p) {
				run = null;
				status = 'empty';
				return;
			}
			run = new PuzzleRun(p);
			v++;
			if (p.source === 'mistake') {
				await showPlayed(p);
				if (token === loadToken) status = 'solving';
				return;
			}
			status = 'intro';
			await new Promise((r) => setTimeout(r, 650));
			if (token !== loadToken || !run) return;
			run.playIntro();
			sound.move(!!run.game.moves.at(-1)?.captured, run.game.isCheck);
			v++;
			status = 'solving';
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Error';
			status = 'error';
		}
	}

	async function onMove(uci: string) {
		if (!run || status !== 'solving') return;
		// Eigene Fehler: auch andere gute Züge gelten (Engine prüft)
		if (
			run.puzzle.source === 'mistake' &&
			uci !== run.expected &&
			!(run.expected ?? '').startsWith(uci)
		) {
			const active = run;
			status = 'intro';
			const ok = await isGoodAlternative(active.game.fen, uci, active.expected ?? '');
			// inzwischen eine andere Aufgabe geladen → Zug verwerfen
			if (run !== active) return;
			status = 'solving';
			if (ok && run.acceptAlternative(uci)) {
				sound.move(!!run.game.moves.at(-1)?.captured, run.game.isCheck);
				v++;
				return finish(true);
			}
		}
		const res = run.try(uci);
		shapes = [];
		if (res.result === 'wrong') {
			v++;
			feedback = 'bad';
			sound.bad();
			setTimeout(() => (feedback = ''), 600);
			// Erster Fehler → Puzzle zählt als verfehlt (Rating), aber man darf weiter probieren
			if (run.mistakes === 1) recordFailure();
			return;
		}
		sound.move(!!run.game.moves.at(-1)?.captured, run.game.isCheck);
		v++;
		if (res.done) return finish(true);
		feedback = 'good';
		setTimeout(() => (feedback = ''), 500);
		// Gegnerantwort nach kurzer Pause
		status = 'intro';
		const active = run;
		setTimeout(() => {
			if (run !== active) return;
			run.playReply();
			sound.move(!!run.game.moves.at(-1)?.captured, run.game.isCheck);
			v++;
			status = 'solving';
		}, 450);
	}

	async function isGoodAlternative(fen: string, uci: string, best: string): Promise<boolean> {
		try {
			const res = await engine.analyse({ fen, depth: 10, multipv: 4 });
			const top = res.lines[0];
			const mine = res.lines.find((l) => l.pv[0] === uci);
			if (!top || !mine || !best) return false;
			return scoreToCp(top) - scoreToCp(mine) <= 60;
		} catch {
			return false;
		}
	}

	let failureRecorded = false;
	async function recordFailure() {
		if (failureRecorded || !run) return;
		failureRecorded = true;
		await recordResult(false);
	}

	async function recordResult(solved: boolean) {
		if (!run) return;
		const p = run.puzzle;
		const rated = (mode === 'rated' || mode === 'theme') && p.source === 'lichess';
		let ratingAfter = rating?.rating ?? 0;
		// mit Hinweis gelöst zählt halb – selbst gefunden ist es dann nicht
		const hinted = solved && usedHint;
		if (rated) {
			const r = await applyPuzzleResult(p.rating, puzzleScore(solved, hinted));
			rating = r.after;
			ratingAfter = r.after.rating;
			delta = Math.round(r.after.rating - r.before.rating);
		}
		await db.puzzleAttempts.add({
			puzzleId: p.id,
			date: Date.now(),
			solved,
			ratingAfter: Math.round(ratingAfter),
			themes: p.themes,
			source: p.source,
			...(hinted ? { hinted: true } : {})
		});
		// Wiederholung planen
		const kind = p.source === 'mistake' ? 'mistake' : 'puzzle';
		const id = `${kind}:${p.id}`;
		const existing = await db.reviewCards.get(id);
		// verfehlt oder nur mit Hinweis gelöst → kommt wieder (in Tagen, siehe srs.ts)
		if (!solved || hinted || existing) {
			const row = await review(id, kind, solved ? (usedHint ? 'hard' : 'good') : 'again', p);
			nextReview = formatInterval(row.due);
		}
	}

	async function finish(solved: boolean) {
		if (!run || (status !== 'solving' && status !== 'intro')) return;
		const daily = mode === 'daily';
		const count = !countedForPlan && (solved || usedSolution);
		if (count) countedForPlan = true;
		const alreadyRecorded = failureRecorded;
		failureRecorded = false;
		const clean = solved && run.mistakes === 0 && !usedSolution;
		praiseIdx = Math.floor(Math.random() * 4);
		status = clean ? 'solved' : 'failed';
		if (clean) {
			feedback = 'good';
			sound.good();
			streak++;
			await recordResult(true);
		} else {
			streak = 0;
			if (!alreadyRecorded) await recordResult(false);
		}
		if (count) {
			await bumpActivity('puzzles');
			if (daily) await setSetting('dailyDone', today());
		}
		await refreshCounts();
		setTimeout(() => (feedback = ''), 900);
	}

	function hint() {
		if (!run || status !== 'solving' || !run.expected) return;
		const exp = run.expected;
		if (!usedHint) {
			shapes = [{ orig: exp.slice(0, 2), brush: 'hint' }];
			usedHint = true;
		} else {
			shapes = [{ orig: exp.slice(0, 2), dest: exp.slice(2, 4), brush: 'hint' }];
		}
	}

	async function showSolution() {
		if (!run || status !== 'solving') return;
		const active = run;
		usedSolution = true;
		status = 'intro';
		if (!failureRecorded) await recordFailure();
		while (run === active && !run.done) {
			const mv = run.showNext();
			if (mv) shapes = [{ orig: mv.slice(0, 2), dest: mv.slice(2, 4), brush: 'good' }];
			sound.move(false, run.game.isCheck);
			v++;
			await new Promise((r) => setTimeout(r, 700));
		}
		if (run === active) void finish(false);
	}

	function retry() {
		if (!run) return;
		const p = run.puzzle;
		run = new PuzzleRun(p);
		if (p.source !== 'mistake') run.playIntro();
		v++;
		shapes = [];
		usedHint = false;
		usedSolution = false;
		status = 'solving';
	}

	function setMode(m: Mode, t: string | null = null) {
		mixFocus = false;
		mode = m;
		theme = t;
		streak = 0;
		next();
	}

	const coreThemes = THEMES.filter((t) => t.core);
	/** Überschrift: der gewählte Modus (die Übersicht /puzzles zeigt alle Arten) */
	const modeTitle = $derived(
		mode === 'theme' && theme
			? themeName(theme)
			: mode === 'daily'
				? t('puzzles.dailyTitle')
				: mode === 'review'
					? t('puzzles.review')
					: mode === 'mistakes'
						? t('puzzles.mistakes')
						: t('puzzles.forYou')
	);
	const prompt = $derived(
		status === 'intro'
			? t('puzzles.opponentMoves')
			: status === 'solved'
				? t('puzzles.solved')
				: status === 'failed'
					? t('puzzles.failed')
					: orientation === 'white'
						? t('puzzles.whiteToMove')
						: t('puzzles.blackToMove')
	);

	// ── Kommentar über dem Brett (Handy): Aufgabe und Rückmeldung ──
	const puzzleBar = $derived.by(() => {
		if (!puzzle || status === 'empty' || status === 'error') return null;
		const kicker =
			puzzle.source === 'mistake'
				? t('puzzles.fromGame')
				: t('puzzles.puzzleRating', { r: puzzle.rating });
		if (status === 'solved')
			return {
				kicker: `${kicker} · ${prompt}`,
				title: usedHint ? t('puzzles.withHint') : t('puzzles.praise').split('|')[praiseIdx],
				text: nextReview ? t('puzzles.reviewIn', { when: nextReview }) : '',
				color: 'var(--k-best)'
			};
		if (status === 'failed')
			return {
				kicker: `${kicker} · ${prompt}`,
				title: t('puzzles.noProblem'),
				text: nextReview ? t('puzzles.reviewIn', { when: nextReview }) : '',
				color: 'var(--k-mistake)'
			};
		return {
			kicker,
			title: prompt,
			text:
				run && run.mistakes > 0
					? t('puzzles.tryAgain')
					: puzzle.source === 'mistake'
						? played
							? t('puzzles.youPlayed', { move: playedSan })
							: (puzzle.note ?? '')
						: '',
			color: run && run.mistakes > 0 ? 'var(--k-inaccuracy)' : 'var(--c-puzzle)'
		};
	});

	function onKey(e: KeyboardEvent) {
		if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
		if (
			(e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') &&
			(status === 'solved' || status === 'failed')
		) {
			e.preventDefault();
			next();
		}
		if (e.key === 'h') hint();
	}
</script>

<svelte:head><title>{t('puzzles.title')} – Rookie</title></svelte:head>
<svelte:window onkeydown={onKey} />

<div class="wrap">
	<header class="top">
		<div class="title">
			<a class="back" href={resolve('/puzzles')} aria-label={t('puzzles.toHub')}
				><ArrowLeft size={20} /></a
			>
			<h1>{modeTitle}</h1>
		</div>
		<div class="stats">
			<div class="rating card" title={t('puzzles.ratingTitle')}>
				<span class="r-label">{t('puzzles.rating')}</span>
				<span class="r-val">
					{rating ? Math.round(rating.rating) : '–'}{#if rating && isProvisional(rating)}<span
							class="prov">?</span
						>{/if}
				</span>
				{#if delta !== null}
					<span class="delta" class:up={delta > 0} class:down={delta < 0}
						>{delta > 0 ? '+' : ''}{delta}</span
					>
				{/if}
			</div>
			<div class="mini card" title={t('puzzles.streakTitle')}>
				<Flame size={16} /><b>{streak}</b>
			</div>
		</div>
	</header>

	<nav class="modes" aria-label={t('puzzles.modes')}>
		<button class="chip" class:on={mode === 'rated'} onclick={() => setMode('rated')}
			><Target size={15} /> {t('puzzles.forYou')}</button
		>
		<button class="chip" class:on={mode === 'daily'} onclick={() => setMode('daily')}>
			<CalendarDays size={15} />
			{t('puzzles.daily')}
			{#if dailyDone}<Check size={14} />{/if}
		</button>
		<button class="chip" class:on={mode === 'review'} onclick={() => setMode('review')}>
			<Repeat size={15} />
			{t('puzzles.review')}
			{#if dueCount}<span class="count">{dueCount}</span>{/if}
		</button>
		<button class="chip" class:on={mode === 'mistakes'} onclick={() => setMode('mistakes')}>
			<Sparkles size={15} />
			{t('puzzles.mistakes')}
			{#if mistakeCount}<span class="count">{mistakeCount}</span>{/if}
		</button>
		<span class="sep" aria-hidden="true"></span>
		<!-- Themen erst auf Wunsch: „Für dich“ wählt für Einsteiger schon passende Puzzles -->
		{#if !themesOpen}
			<button class="chip ghost" aria-expanded="false" onclick={() => (themesOpen = true)}>
				{t('puzzles.themes')}
				<ChevronDown size={14} />
			</button>
		{:else}
			{#each showAllThemes ? THEMES : coreThemes as th (th.key)}
				<button
					class="chip theme"
					class:on={mode === 'theme' && theme === th.key}
					onclick={() => setMode('theme', th.key)}
					title={themeAbout(th.key)}
				>
					{themeName(th.key)}
				</button>
			{/each}
			<button class="chip ghost" onclick={() => (showAllThemes = !showAllThemes)}>
				{showAllThemes ? t('puzzles.fewer') : t('puzzles.allThemes')}
			</button>
		{/if}
	</nav>

	<DailyTaskProgress
		kind={mode === 'review' ? 'review' : mode === 'mistakes' ? 'mistakes' : 'puzzles'}
		bind:active={planTask}
	/>

	{#if puzzleBar}
		<CommentBar
			kicker={puzzleBar.kicker}
			title={puzzleBar.title}
			text={puzzleBar.text}
			color={puzzleBar.color}
			testid="puzzle-bar"
		>
			{#snippet icon()}{#if status === 'solved'}<Check
						size={16}
						strokeWidth={3}
					/>{:else if status === 'failed'}<Info size={16} />{:else}<PuzzleIcon
						size={16}
					/>{/if}{/snippet}
		</CommentBar>
	{/if}

	<div class="arena">
		<div class="board-col" class:with-bar={!!puzzleBar}>
			<Board
				{fen}
				{orientation}
				turnColor={turn}
				{lastMove}
				{check}
				{dests}
				movableColor={orientation}
				{shapes}
				flash={feedback}
				isPromotion={(f, t) => run?.game.isPromotion(f as never, t as never) ?? false}
				{onMove}
				label={t('puzzles.board')}
			/>
		</div>

		<aside class="panel card">
			{#if status === 'empty'}
				<div class="empty">
					<Check size={28} />
					<h2>{mode === 'review' ? t('puzzles.allDone') : t('puzzles.nothing')}</h2>
					<p>
						{mode === 'review' ? t('puzzles.allDoneText') : t('puzzles.nothingText')}
					</p>
					<button class="btn" onclick={() => setMode('rated')}>{t('puzzles.newPuzzles')}</button>
				</div>
			{:else if status === 'error'}
				<div class="empty">
					<X size={28} />
					<h2>{t('puzzles.loadError')}</h2>
					<p>{t('puzzles.loadErrorText', { msg: errorMsg })}</p>
					<button class="btn" onclick={next}>{t('common.retry')}</button>
				</div>
			{:else}
				<div
					class="turn-pill {orientation}"
					class:solved={status === 'solved'}
					class:failed={status === 'failed'}
				>
					{#if status === 'solved'}<Check size={18} />{:else if status === 'failed'}<Info
							size={18}
						/>{:else}<span class="dot"></span>{/if}
					<span>{prompt}</span>
				</div>

				{#if puzzle}
					<div class="meta">
						{#if puzzle.source === 'mistake'}
							<span class="tag mistake">{t('puzzles.fromGame')}</span>
							{#if puzzle.note}<p class="note">{puzzle.note}</p>{/if}
						{:else}
							<span class="tag">{t('puzzles.puzzleRating', { r: puzzle.rating })}</span>
						{/if}
						{#if status === 'solved' || status === 'failed'}
							<div class="themes">
								{#each puzzle.themes.filter( (k) => THEMES.some((x) => x.key === k && !['short', 'long', 'crushing', 'middlegame'].includes(k)) ) as k (k)}
									<button class="theme-tag" onclick={() => setMode('theme', k)}
										>{themeName(k)}</button
									>
								{/each}
							</div>
						{/if}
					</div>
				{/if}

				{#if status === 'solved' || status === 'failed'}
					<Dock class="pz-dock" reserve={72}>
						<div class="result" class:good={status === 'solved'}>
							{#if status === 'solved'}
								<p class="big">
									{usedHint ? t('puzzles.withHint') : t('puzzles.praise').split('|')[praiseIdx]}
								</p>
							{:else}
								<p class="big">{t('puzzles.noProblem')}</p>
							{/if}
							{#if goalJustReached}
								<a class="goal-done" href={resolve('/')}
									><Trophy size={16} />
									{t('puzzles.goalReached')}
									<ArrowRight size={15} /></a
								>
							{/if}
							{#if nextReview}
								<p class="sub">
									<Repeat size={14} />
									{t('puzzles.reviewIn', { when: nextReview })}
								</p>
							{/if}
						</div>
						<div class="actions">
							<button class="btn grow" onclick={next}
								>{t('common.next')} <ArrowRight size={18} /></button
							>
							{#if status === 'failed'}
								<button class="btn secondary" onclick={retry} title={t('common.retry')}
									><RotateCcw size={18} /></button
								>
							{/if}
						</div>
					</Dock>
					<p class="kbd">{t('common.enterNext')}</p>
				{:else}
					<Dock class="pz-dock" reserve={72}>
						{#if run && run.mistakes > 0}
							<p class="try-again">{t('puzzles.tryAgain')}</p>
						{/if}
						<div class="actions">
							<button class="btn secondary grow" onclick={hint} disabled={status !== 'solving'}>
								<Lightbulb size={18} />
								{usedHint ? t('common.moreHint') : t('common.hint')}
							</button>
							<button
								class="btn secondary grow"
								onclick={showSolution}
								disabled={status !== 'solving'}
							>
								<Eye size={18} />
								{t('common.solution')}
							</button>
						</div>
					</Dock>
				{/if}

				<!-- nur ein Tagesziel: steht die Aufgabe im Tagesplan, zählt oben dessen Zahl -->
				{#if !planTask}
					<div class="today">
						<span>{t('puzzles.todayGoal')}</span>
						<b>{solvedToday}/{goal}</b>
						<span
							class="goal-track"
							role="progressbar"
							aria-label={t('puzzles.todayGoal')}
							aria-valuemin={0}
							aria-valuemax={goal}
							aria-valuenow={Math.min(solvedToday, goal)}
							><span style:width="{Math.min(1, solvedToday / Math.max(1, goal)) * 100}%"
							></span></span
						>
					</div>
				{/if}
			{/if}
		</aside>
	</div>
</div>

<style>
	.wrap {
		max-width: 1100px;
	}

	.top {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 1rem;
		margin: 0.5rem 0 1rem;
	}

	h1 {
		font-size: clamp(1.7rem, 5vw, 2.4rem);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.title {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
	}

	/* zurück zur Übersicht: runde Taste links vom Titel (44 px Tippfläche) */
	.back {
		display: grid;
		place-items: center;
		flex: none;
		width: 44px;
		height: 44px;
		margin-left: -0.5rem;
		border-radius: 50%;
		color: var(--text-2);
		transition: background-color var(--dur-fast) var(--ease-out);
	}

	.back:hover {
		background: var(--surface-2);
	}

	.stats {
		display: flex;
		gap: 0.5rem;
	}

	.rating {
		position: relative;
		display: flex;
		flex-direction: column;
		padding: 0.45rem 0.95rem;
		min-width: 92px;
		border-radius: 18px;
	}

	.r-label {
		font-family: var(--font-num);
		font-size: 0.68rem;
		font-weight: 500;
		letter-spacing: 0;
		color: var(--text-3);
	}

	.r-val {
		font-family: var(--font-num);
		font-size: 1.5rem;
		font-weight: 500;
		line-height: 1.1;
		color: var(--c-puzzle);
		font-variant-numeric: tabular-nums;
		letter-spacing: -0.02em;
	}

	.prov {
		font-size: 0.9rem;
		color: var(--text-3);
		margin-left: 1px;
	}

	.delta {
		position: absolute;
		top: -8px;
		right: -8px;
		font-size: 0.75rem;
		font-weight: 750;
		padding: 0.1rem 0.45rem;
		border-radius: 999px;
		background: var(--surface-2);
		animation: pop 420ms var(--ease-spring);
	}

	.delta.up {
		background: var(--good);
		color: #fff;
	}

	.delta.down {
		background: var(--bad);
		color: #fff;
	}

	.mini {
		display: flex;
		align-items: center;
		border-radius: 18px;
		gap: 0.35rem;
		padding: 0 0.85rem;
		color: var(--accent);
		font-family: var(--font-num);
		font-size: 1.1rem;
		font-variant-numeric: tabular-nums;
		letter-spacing: -0.02em;
	}

	.modes {
		display: flex;
		gap: 0.4rem;
		overflow-x: auto;
		padding: 2px 2px 0.75rem;
		margin: 0 -1.1rem 0.5rem;
		padding-inline: 1.1rem;
		scrollbar-width: none;
		flex-wrap: nowrap;
		/* weiche Kante rechts: zeigt, dass die Leiste weiterscrollt */
		mask-image: linear-gradient(90deg, #000 calc(100% - 2.5rem), transparent);
	}

	@media (min-width: 768px) {
		.modes {
			flex-wrap: wrap;
			mask-image: none;
			margin-inline: 0;
			padding-inline: 2px;
		}
	}

	.chip.on {
		--chip-on: var(--c-puzzle);
		--chip-on-text: var(--on-accent);
	}

	.chip.theme.on {
		background: var(--text);
		border-color: var(--text);
		color: var(--bg);
	}

	.chip.storm {
		color: var(--c-puzzle);
		border-color: color-mix(in srgb, var(--c-puzzle) 40%, transparent);
		text-decoration: none;
	}

	.chip.ghost {
		border-style: dashed;
	}

	.count {
		font-size: 0.72rem;
		font-weight: 750;
		padding: 0 0.4rem;
		border-radius: 999px;
		background: var(--accent);
		color: var(--on-accent);
		line-height: 1.5;
	}

	.sep {
		flex: none;
		width: 1px;
		height: 22px;
		align-self: center;
		background: var(--line-strong);
		margin: 0 0.2rem;
	}

	.arena {
		display: grid;
		gap: 1rem;
	}

	.board-col {
		width: 100%;
		max-width: min(640px, calc(100svh - 260px));
		margin: 0 auto;
	}

	@media (min-width: 1000px) {
		.arena {
			grid-template-columns: minmax(0, 1fr) 320px;
			align-items: start;
		}
		.board-col {
			max-width: min(680px, calc(100svh - 220px));
		}
		.panel {
			position: sticky;
			top: 2rem;
		}
	}

	.panel {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		padding: 1.15rem;
	}

	.turn-pill {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		padding: 0.85rem 1rem;
		border-radius: 14px;
		background: var(--surface-2);
		font-weight: 650;
		font-size: 1.02rem;
		line-height: 1.3;
		transition: background-color var(--dur) var(--ease-out);
	}

	.dot {
		flex: none;
		width: 16px;
		height: 16px;
		border-radius: 50%;
		border: 2px solid var(--line-strong);
	}

	.turn-pill.white .dot {
		background: #fff;
	}

	.turn-pill.black .dot {
		background: #222;
	}

	.turn-pill.solved {
		background: color-mix(in srgb, var(--good) 15%, transparent);
		color: var(--good-text);
	}

	.turn-pill.failed {
		background: color-mix(in srgb, var(--warn) 18%, transparent);
		color: var(--warn-text);
	}

	.meta {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.tag {
		align-self: flex-start;
		font-size: 0.78rem;
		font-weight: 650;
		color: var(--text-3);
	}

	.tag.mistake {
		color: var(--accent);
	}

	.note {
		font-size: 0.9rem;
		color: var(--text-2);
	}

	.themes {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}

	.theme-tag {
		font-size: 0.8rem;
		font-weight: 600;
		padding: 0.25rem 0.6rem;
		border-radius: 999px;
		border: none;
		background: var(--c-puzzle-soft);
		color: var(--c-puzzle);
		cursor: pointer;
	}

	.result {
		animation: rise 360ms var(--ease-out);
	}

	.big {
		font-family: var(--font-display);
		font-size: 1.3rem;
		font-weight: 680;
		letter-spacing: -0.01em;
	}

	.result.good .big {
		color: var(--good-text);
	}

	.sub {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		margin-top: 0.35rem;
		font-size: 0.88rem;
		color: var(--text-2);
	}

	.actions {
		display: flex;
		gap: 0.5rem;
	}

	.grow {
		flex: 1;
	}

	.btn:disabled {
		opacity: 0.45;
		cursor: default;
	}

	.kbd {
		font-size: 0.78rem;
		color: var(--text-3);
		text-align: center;
		margin-top: -0.4rem;
	}

	@media (hover: none) {
		.kbd {
			display: none;
		}
	}

	.try-again {
		color: var(--bad);
		font-weight: 600;
		font-size: 0.92rem;
		animation: rise 260ms var(--ease-out);
	}

	.today {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		row-gap: 0.4rem;
		padding-top: 0.85rem;
		border-top: 1px solid var(--line);
		font-size: 0.9rem;
		color: var(--text-2);
	}

	.goal-track {
		flex-basis: 100%;
		height: 6px;
		border-radius: 999px;
		background: var(--surface-2);
		overflow: hidden;
	}

	.goal-track span {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: var(--c-puzzle);
		transition: width 500ms var(--ease-out);
	}

	.goal-done {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		margin-top: 0.15rem;
		font-size: 0.9rem;
		font-weight: 700;
		color: var(--accent);
	}

	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 0.6rem;
		padding: 1rem 0.5rem;
		color: var(--text-2);
	}

	.empty h2 {
		color: var(--text);
		font-size: 1.3rem;
	}

	@keyframes pop {
		from {
			transform: scale(0.4);
			opacity: 0;
		}
	}

	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(6px);
		}
	}
	/* Handy: Brett so groß, dass es neben der Aktionsleiste ganz sichtbar bleibt */
	@media (max-width: 767px) {
		/* kompakte Kopfzeile: jede Zeile hier fehlt dem Brett */
		.top {
			margin: 0 0 0.5rem;
			align-items: center;
		}
		h1 {
			font-size: 1.45rem;
		}
		.rating {
			padding: 0.2rem 0.7rem;
			min-width: 0;
			border-radius: 14px;
		}
		.r-val {
			font-size: 1.15rem;
		}
		.mini {
			border-radius: 14px;
			font-size: 1rem;
		}
		.modes {
			padding-bottom: 0.4rem;
			margin-bottom: 0.25rem;
		}
		.board-col {
			/* über dem Auslauf-Verlauf (body::after, z 39), aber unter der Aktionsleiste (z 45):
			   sonst verschwindet die unterste Brettreihe im Verlauf */
			position: relative;
			z-index: 40;
			max-width: min(
				100%,
				calc(100svh - var(--dock-h) - var(--tabbar-space) - var(--safe-top) - 118px)
			);
		}
		/* Aufgabe und Rückmeldung stehen über dem Brett (feste Höhe) */
		.board-col.with-bar {
			max-width: min(
				100%,
				calc(
					100svh - var(--dock-h) - var(--tabbar-space) - var(--safe-top) - 118px -
						var(--comment-h) - 0.5rem
				)
			);
		}
		/* nichts Sichtbares im Panel (Aufgabe steht über dem Brett): keine leere Karte */
		.panel:not(:has(.themes, .result, .empty, .today, .note, button, a)) {
			display: none;
		}
		.turn-pill,
		.meta .tag,
		.result .big,
		.result .sub,
		.try-again {
			display: none;
		}
	}
</style>
