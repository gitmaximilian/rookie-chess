<script lang="ts">
	/**
	 * Lern-Sitzung einer Variante: Häppchen für Häppchen in drei Stufen
	 * (Renkl & Atkinson 2003 – ausgearbeitetes Beispiel, dann Hilfe ausblenden):
	 *   Zeigen (Pfeil + Grund gleichzeitig) → Mit Hilfe (Startfeld markiert, Pfeil nach 2 Fehlern) → Frei.
	 * Dazwischen einmal „Warum?“ (Selbsterklärung). Bei einem Fehler im freien Teil kommt sofort der
	 * richtige Zug mit Kursnotiz; Stockfish ergänzt nur und hält nichts auf. Das Häppchen kommt am Ende
	 * der Variante noch einmal.
	 */
	import { onDestroy, onMount, untrack } from 'svelte';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import Check from '@lucide/svelte/icons/check';
	import Board, { type Shape } from '#lib/ui/board/Board.svelte';
	import Dock from '#lib/ui/Dock.svelte';
	import { resetDockReserve } from '#lib/ui/dock.js';
	import CoachCard, { type CardLine } from './CoachCard.svelte';
	import ChunkBar from './ChunkBar.svelte';
	import { Game } from '#lib/chess/game.js';
	import { figurine } from '#lib/chess/notation.js';
	import { autoNote, loc, type Course } from '#lib/openings/courses.js';
	import { coursePlan, type Chunk, type LinePlan } from '#lib/openings/chunks.js';
	import { moveLabel } from '#lib/openings/keys.js';
	import { gradeFor } from '#lib/openings/queue.js';
	import { whyQuestion, notePool, type WhyQuestion } from '#lib/openings/why.js';
	import { lineCardIds, loadCards, recordChunk, recordTrap } from '#lib/openings/learn.js';
	import { feedbackFor } from '#lib/openings/feedback.js';
	import { formatInterval, type Recall } from '#lib/training/srs.js';
	import { bumpActivity } from '#lib/db/db.js';
	import { sound } from '#lib/ui/sound.js';
	import { t } from '#lib/i18n/i18n.svelte.js';

	let {
		course,
		plan,
		startChunk = 0,
		onexit,
		onnext
	}: {
		course: Course;
		plan: LinePlan;
		startChunk?: number;
		onexit: () => void;
		/** nächste Variante (fehlt: keine weitere) */
		onnext?: (() => void) | null;
	} = $props();

	type Stage = 'show' | 'help' | 'why' | 'free' | 'summary' | 'done';
	interface Task {
		chunk: Chunk;
		/** Wiederholung am Ende (nur frei, wird nicht noch einmal bewertet) */
		repeat: boolean;
	}
	interface PlyResult {
		wrong: boolean;
		helped: boolean;
		ms: number;
	}

	// svelte-ignore state_referenced_locally
	const isAvoid = plan.trap?.kind === 'avoid';
	// svelte-ignore state_referenced_locally
	const pool = notePool(coursePlan(course));

	// svelte-ignore state_referenced_locally
	let tasks = $state<Task[]>(
		plan.chunks.slice(startChunk).map((chunk) => ({ chunk, repeat: false }))
	);
	let ti = $state(0);
	let stage = $state<Stage>('show');
	let doneChunks = $state<number[]>([]);
	const task = $derived(tasks[ti]);
	const chunk = $derived(task.chunk);

	let game = $state.raw(new Game());
	let v = $state(0);
	let busy = $state(false);
	let flash = $state<'' | 'good' | 'bad'>('');
	let timers: ReturnType<typeof setTimeout>[] = [];
	let abort: AbortController | null = null;

	// Zeigen
	let stops = $state<number[]>([]);
	let si = $state(0);

	// Spielen (mit Hilfe / frei)
	let misses = $state(0);
	let correcting = $state(false);
	let showArrow = $state(false);
	let lastRight = $state<number | null>(null);
	let engineNote = $state('');
	let awaitSince = 0;
	let results: Record<number, PlyResult> = {};
	let knewIt = false;

	// Warum?
	let why = $state<WhyQuestion | null>(null);
	let picked = $state<number | null>(null);

	// Bilanz
	let summary = $state<{ clean: number; total: number; slip: boolean } | null>(null);
	let nextWhen = $state('');

	const ply = $derived.by(() => {
		void v;
		return game.ply;
	});
	const fen = $derived.by(() => {
		void v;
		return game.fen;
	});
	const lastMove = $derived.by(() => {
		void v;
		return game.lastMove;
	});
	const playing = $derived(stage === 'help' || stage === 'free');
	const awaiting = $derived(
		!busy && ((playing && chunk.own.includes(ply)) || (stage === 'show' && si < stops.length))
	);
	const dests = $derived.by(() => {
		void v;
		return awaiting ? game.dests() : new Map<string, string[]>();
	});
	const expected = $derived(plan.ucis[ply] ?? '');

	const noteAt = (p: number) => loc(plan.notes[p]) || autoNote(plan.fens[p], plan.ucis[p]);
	const label = (p: number) => `${moveLabel(p)} ${figurine(plan.sans[p])}`;
	const isOwn = (p: number) => (plan.color === 'white' ? p % 2 === 0 : p % 2 === 1);

	const shapes = $derived.by((): Shape[] => {
		if (stage === 'show' && si < stops.length) {
			const u = plan.ucis[stops[si]];
			const bad = plan.trap && stops[si] === plan.trap.mistake;
			return [{ orig: u.slice(0, 2), dest: u.slice(2, 4), brush: bad ? 'bad' : 'info' }];
		}
		if (stage === 'why' && why) {
			const u = plan.ucis[why.ply];
			return [{ orig: u.slice(0, 2), dest: u.slice(2, 4), brush: isAvoid ? 'bad' : 'info' }];
		}
		if (!awaiting || !expected) return [];
		if (showArrow || correcting)
			return [{ orig: expected.slice(0, 2), dest: expected.slice(2, 4), brush: 'good' }];
		if (stage === 'help') return [{ orig: expected.slice(0, 2), brush: 'good' }];
		return [];
	});

	/** Schritt der Leiste: 0 Zeigen, 1 Mit Hilfe, 2 Frei, 3 fertig */
	const step = $derived(
		stage === 'show' ? 0 : stage === 'help' || stage === 'why' ? 1 : stage === 'free' ? 2 : 3
	);

	function later(fn: () => void, ms: number) {
		timers.push(setTimeout(fn, ms));
	}

	function clear() {
		for (const x of timers) clearTimeout(x);
		timers = [];
		abort?.abort();
		abort = null;
	}

	onDestroy(clear);
	onMount(() => {
		window.scrollTo({ top: 0 });
		resetDockReserve();
		untrack(startTask);
	});

	function setGame(upto: number) {
		game = Game.fromUciMoves(plan.ucis.slice(0, upto));
		v++;
	}

	function playPly(p: number) {
		const mv = game.play(plan.ucis[p]);
		if (mv) sound.move(!!mv.captured, game.isCheck);
		v++;
	}

	function startTask() {
		clear();
		why = null;
		picked = null;
		summary = null;
		engineNote = '';
		results = {};
		lastRight = null;
		if (task.repeat || knewIt) return startPlay('free');
		stage = 'show';
		// Falle vermeiden: jeder Zug wird gezeigt; sonst hält das Zeigen an den eigenen Zügen
		stops = isAvoid
			? Array.from({ length: chunk.end - chunk.start }, (_, i) => chunk.start + i)
			: [...chunk.own];
		si = 0;
		setGame(stops[0] ?? chunk.start);
	}

	function showNext() {
		if (busy) return;
		if (si >= stops.length) return afterShow();
		const p = stops[si];
		playPly(p);
		const nextStop = stops[si + 1] ?? chunk.end;
		// Gegnerzüge bis zum nächsten Halt laufen von selbst
		let delay = 0;
		for (let q = p + 1; q < nextStop; q++) {
			delay += 550;
			const qq = q;
			later(() => playPly(qq), delay);
		}
		busy = delay > 0;
		later(() => {
			busy = false;
			si++;
		}, delay);
	}

	function showPrev() {
		if (busy || si === 0) return;
		si--;
		setGame(stops[si]);
	}

	function afterShow() {
		if (isAvoid) return askWhy();
		startPlay('help');
	}

	function knowIt() {
		knewIt = true;
		startPlay('free');
	}

	function startPlay(mode: 'help' | 'free') {
		clear();
		stage = mode;
		misses = 0;
		correcting = false;
		showArrow = false;
		lastRight = null;
		engineNote = '';
		if (mode === 'free') results = {};
		setGame(chunk.start);
		advance();
	}

	/** Gegnerzüge selbst spielen, bis ein eigener Zug dran ist oder das Häppchen endet */
	function advance() {
		if (game.ply >= chunk.end) return endPlay();
		if (chunk.own.includes(game.ply)) {
			misses = 0;
			showArrow = false;
			correcting = false;
			awaitSince = performance.now();
			return;
		}
		busy = true;
		later(() => {
			playPly(game.ply);
			busy = false;
			advance();
		}, 550);
	}

	function onMove(uci: string) {
		if (!awaiting) return;
		const p = game.ply;
		const want = plan.ucis[p];
		const right = uci === want || uci + 'q' === want;
		if (stage === 'show') {
			// im Zeigen darf man den gezeigten Zug auch selbst ziehen
			if (right) showNext();
			else v++;
			return;
		}
		if (right) {
			if (!results[p])
				results[p] = {
					wrong: misses > 0 || correcting,
					helped: stage === 'help' || showArrow,
					ms: performance.now() - awaitSince
				};
			playPly(p);
			flash = 'good';
			later(() => (flash = ''), 450);
			lastRight = p;
			correcting = false;
			engineNote = '';
			abort?.abort();
			busy = true;
			later(() => {
				busy = false;
				advance();
			}, 450);
			return;
		}
		// falscher Zug: Brett bleibt, sofort Rückmeldung
		misses++;
		v++;
		sound.bad();
		flash = 'bad';
		later(() => (flash = ''), 450);
		lastRight = null;
		if (stage === 'help') {
			if (misses >= 2) showArrow = true;
			return;
		}
		// frei: richtigen Zug mit Grund zeigen, Stockfish ergänzt ohne zu blockieren
		correcting = true;
		if (!results[p]) results[p] = { wrong: true, helped: false, ms: 0 };
		engineNote = '';
		abort?.abort();
		const ctrl = new AbortController();
		abort = ctrl;
		const before = game.fen;
		void feedbackFor(before, uci, ctrl.signal)
			.then((fb) => {
				if (ctrl.signal.aborted || !fb || game.ply !== p) return;
				engineNote =
					fb.kind === 'playable'
						? t('ol.engineOk')
						: t('ol.engineBad', { text: `${fb.title} ${fb.text}` });
			})
			.catch(() => {});
	}

	function showMove() {
		showArrow = true;
	}

	function dontKnow() {
		const p = game.ply;
		if (!results[p]) results[p] = { wrong: true, helped: false, ms: 0 };
		correcting = true;
	}

	function endPlay() {
		if (stage === 'help') {
			const q = whyQuestion(plan, chunk, pool);
			if (q) return askWhy(q);
			return startPlay('free');
		}
		void finishChunk();
	}

	function askWhy(q = whyQuestion(plan, chunk, pool)) {
		clear();
		if (!q) return isAvoid ? void finishChunk() : startPlay('free');
		why = q;
		picked = null;
		stage = 'why';
		setGame(q.ply);
	}

	function afterWhy() {
		why = null;
		if (isAvoid) return void finishChunk();
		startPlay('free');
	}

	async function finishChunk() {
		clear();
		const own = chunk.own;
		const clean = own.filter((p) => results[p] && !results[p].wrong && !results[p].helped).length;
		const slip = own.some((p) => results[p]?.wrong);
		if (!task.repeat) {
			const grades: Record<number, Recall> = {};
			for (const p of own) {
				const r = results[p] ?? { wrong: false, helped: false, ms: 0 };
				grades[p] = gradeFor({ correct: !r.wrong, ms: r.ms, helped: r.helped });
			}
			if (plan.kind === 'line') await recordChunk(plan, chunk, grades);
			if (slip) tasks = [...tasks, { chunk, repeat: true }];
			void bumpActivity('reviews');
		}
		if (!doneChunks.includes(chunk.index)) doneChunks = [...doneChunks, chunk.index];
		summary = { clean, total: own.length, slip: slip && !task.repeat };
		knewIt = false;
		sound.good();
		if (ti + 1 >= tasks.length) return finishLine();
		stage = 'summary';
	}

	async function finishLine() {
		if (plan.kind === 'trap') await recordTrap(plan.courseId, plan.id);
		else {
			const cards = await loadCards();
			const dues = lineCardIds(plan)
				.map((id) => cards.get(id)?.due)
				.filter((d): d is number => !!d);
			nextWhen = dues.length ? formatInterval(Math.min(...dues)) : '';
		}
		stage = 'done';
		resetDockReserve();
	}

	function nextTask() {
		ti++;
		startTask();
	}

	function onKey(e: KeyboardEvent) {
		const el = e.target as HTMLElement | null;
		if (el && (el.tagName === 'BUTTON' || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA'))
			return;
		if (stage === 'show') {
			if (e.key === 'ArrowRight' || e.key === ' ') {
				e.preventDefault();
				showNext();
			} else if (e.key === 'ArrowLeft') {
				e.preventDefault();
				showPrev();
			}
		} else if (e.key === ' ' || e.key === 'ArrowRight') {
			if (stage === 'summary') {
				e.preventDefault();
				nextTask();
			} else if (stage === 'why' && picked !== null) {
				e.preventDefault();
				afterWhy();
			}
		}
	}

	// ── Coach-Karte: genau eine Aussage, darüber höchstens der letzte Gegnerzug ──
	const contextLine = $derived.by((): CardLine => {
		const n = chunk.start;
		if (n === 0) return { who: 'info', label: t('ol.startPos') };
		const from = Math.max(0, n - 6);
		const moves = plan.sans
			.slice(from, n)
			.map((s, i) => {
				const q = from + i;
				return q % 2 === 0 || i === 0 ? `${moveLabel(q)}${figurine(s)}` : figurine(s);
			})
			.join(' ');
		return { who: 'info', label: t('ol.afterMoves', { moves: (from > 0 ? '… ' : '') + moves }) };
	});

	/** letzter Gegnerzug vor Halbzug p (innerhalb des Häppchens) als Zusatzzeile */
	function oppAside(p: number): CardLine | null {
		const q = p - 1;
		if (q < chunk.start || q < 0 || isOwn(q)) return null;
		return { who: 'opp', label: t('ol.opponent'), move: label(q), text: noteAt(q) };
	}

	const card = $derived.by((): { main: CardLine; aside: CardLine | null; extra?: string } => {
		void v;
		if (stage === 'show') {
			if (si >= stops.length)
				return {
					main: {
						who: 'info',
						label: t('ol.chunkOf', { n: chunk.index + 1, m: plan.chunks.length }),
						text: isAvoid ? '' : t('ol.showDone')
					},
					aside: game.ply > 0 && !isOwn(game.ply - 1) ? oppAside(game.ply) : null
				};
			const p = stops[si];
			const mistake = plan.trap?.mistake === p;
			const own = isOwn(p);
			return {
				main: {
					who: mistake ? 'mistake' : own ? 'you' : 'opp',
					label: mistake ? t('ol.mistake') : own ? t('ol.you') : t('ol.opponent'),
					move: label(p),
					text: noteAt(p)
				},
				aside: isAvoid ? null : (oppAside(p) ?? (si === 0 ? contextLine : null))
			};
		}
		if (stage === 'why' && why) {
			const san = label(why.ply);
			return {
				main: {
					who: 'question',
					// Kicker sagt, was zu tun ist – die Frage selbst steht darunter (keine Doppelung)
					label: t('ol.questionKicker'),
					text: isAvoid ? t('ol.whyTrap', { san }) : t('ol.whyTitle', { san })
				},
				aside: null,
				extra: picked === null ? '' : picked === why.correct ? t('ol.whyRight') : t('ol.whyWrong')
			};
		}
		if (stage === 'summary' && summary)
			return {
				main: {
					who: 'right',
					label: t('ol.summaryTitle', { n: chunk.index + 1 }),
					text: t('ol.summaryText', { n: summary.clean, m: summary.total })
				},
				aside: null,
				extra: summary.slip ? t('ol.summaryRepeat') : ''
			};
		if (stage === 'done')
			return {
				main: {
					who: 'right',
					label: plan.kind === 'trap' ? t('ol.trapDone') : t('ol.lineDone'),
					text:
						plan.kind === 'trap'
							? t('ol.trapDoneText')
							: t('ol.lineDoneText', { name: loc(plan.name), when: nextWhen })
				},
				aside: null
			};
		// spielen
		const p = game.ply;
		if (correcting && expected)
			return {
				main: {
					who: 'mistake',
					label: t('ol.correctWas'),
					move: label(p),
					text: `${noteAt(p)} ${t('ol.wrongText', { san: figurine(plan.sans[p]) })}`
				},
				aside: null,
				extra: engineNote
			};
		if (lastRight !== null && busy)
			return {
				main: { who: 'right', label: t('ol.you'), move: label(lastRight), text: noteAt(lastRight) },
				aside: null
			};
		const prompt =
			stage === 'help'
				? misses >= 2
					? t('ol.helpArrow')
					: misses
						? t('ol.helpRetry')
						: t('ol.helpPrompt')
				: task.repeat
					? t('ol.repeatPrompt')
					: t('ol.freePrompt');
		return {
			main: { who: 'you', label: t('ol.yourTurn'), text: prompt },
			aside: oppAside(p) ?? (p === chunk.start ? contextLine : null)
		};
	});

	/** Ansage für Screenreader: letzter Zug in Worten */
	const announce = $derived.by(() => {
		void v;
		const last = game.moves.at(-1);
		if (!last) return '';
		const own = isOwn(game.ply - 1);
		return t('ol.said', { who: own ? t('ol.you') : t('ol.opponent'), san: last.san });
	});
</script>

<svelte:window onkeydown={onKey} />

<div class="ls" data-stage={stage}>
	<div class="top">
		<button class="back hit44" onclick={onexit}><ChevronLeft size={18} /> {t('ol.toCourse')}</button
		>
		<ChunkBar
			name={loc(plan.name)}
			count={plan.chunks.length}
			current={chunk.index}
			{step}
			done={doneChunks}
		/>
	</div>

	<div class="card-slot">
		<CoachCard main={card.main} aside={card.aside} extra={card.extra ?? ''} {announce}>
			{#if stage === 'why' && why}
				<div class="options" role="group" aria-label={t('ol.question')}>
					{#each why.options as o, i (i)}
						<button
							class="opt"
							class:right={picked !== null && i === why.correct}
							class:wrong={picked === i && i !== why.correct}
							disabled={picked !== null}
							onclick={() => (picked = i)}>{loc(o)}</button
						>
					{/each}
				</div>
			{/if}
		</CoachCard>
	</div>

	<div class="board-col">
		<Board
			{fen}
			orientation={course.color}
			turnColor={game.turn}
			{lastMove}
			{dests}
			movableColor={course.color}
			{shapes}
			{flash}
			isPromotion={(f, to) => game.isPromotion(f as never, to as never)}
			{onMove}
		/>
	</div>

	<div class="acts">
		<Dock>
			<div class="row-btns">
				{#if stage === 'show'}
					<button
						class="btn secondary icon"
						onclick={showPrev}
						disabled={si === 0 || busy}
						aria-label={t('ol.prev')}><ChevronLeft size={20} /></button
					>
					{#if si < stops.length}
						<button class="btn ghost" onclick={knowIt}>{t('ol.knowIt')}</button>
						<button class="btn grow" onclick={showNext} disabled={busy}
							>{t('ol.next')} <ArrowRight size={17} /></button
						>
					{:else}
						<button class="btn grow" onclick={afterShow}
							>{isAvoid ? t('ol.goOn') : t('ol.playIt')} <ArrowRight size={17} /></button
						>
					{/if}
				{:else if stage === 'help'}
					<button class="btn ghost" onclick={knowIt}>{t('ol.knowIt')}</button>
					<button class="btn secondary grow" onclick={showMove} disabled={showArrow || !awaiting}
						>{t('ol.showMove')}</button
					>
				{:else if stage === 'free'}
					<button class="btn secondary grow" onclick={dontKnow} disabled={correcting || !awaiting}
						>{t('ol.dontKnow')}</button
					>
				{:else if stage === 'why'}
					{#if picked === null}
						<button class="btn ghost grow" onclick={afterWhy}>{t('ol.skip')}</button>
					{:else}
						<button class="btn grow" onclick={afterWhy}
							>{t('ol.goOn')} <ArrowRight size={17} /></button
						>
					{/if}
				{:else if stage === 'summary'}
					<div class="stack">
						<button class="btn" onclick={nextTask}
							>{tasks[ti + 1]?.repeat ? t('ol.repeatNow') : t('ol.nextChunk')}
							<ArrowRight size={17} /></button
						>
						<button class="btn ghost" onclick={onexit}>{t('ol.pause')}</button>
					</div>
				{:else if stage === 'done'}
					<div class="stack">
						{#if onnext}
							<button class="btn" onclick={onnext}
								>{t('ol.nextLine')} <ArrowRight size={17} /></button
							>
							<button class="btn ghost" onclick={onexit}>{t('ol.toCourse')}</button>
						{:else}
							<button class="btn" onclick={onexit}><Check size={17} /> {t('ol.toCourse')}</button>
						{/if}
					</div>
				{/if}
			</div>
		</Dock>
	</div>
</div>

<style>
	.ls {
		display: grid;
		gap: 0.6rem;
		max-width: 1100px;
		grid-template-areas: 'top' 'card' 'board' 'acts';
	}

	.top {
		grid-area: top;
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}

	.card-slot {
		grid-area: card;
	}

	.board-col {
		grid-area: board;
		width: 100%;
		max-width: min(620px, calc(100svh - 200px));
		margin: 0 auto;
	}

	.acts {
		grid-area: acts;
	}

	@media (min-width: 1000px) {
		.ls {
			grid-template-columns: minmax(0, 1fr) 360px;
			grid-template-areas: 'board top' 'board card' 'board acts' 'board .';
			grid-template-rows: auto auto auto 1fr;
			column-gap: 1.25rem;
			align-items: start;
		}
	}

	.back {
		align-self: flex-start;
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		border: none;
		background: none;
		padding: 0;
		font: inherit;
		font-weight: 600;
		color: var(--text-2);
		cursor: pointer;
	}

	.row-btns {
		display: flex;
		gap: 0.5rem;
		align-items: center;
	}

	.grow {
		flex: 1;
	}

	/* Bilanz und Ende: Hauptknopf oben, Pause darunter – beide in voller Breite lesbar */
	.stack {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
	}

	.btn.icon {
		flex: none;
		width: 48px;
		padding: 0;
	}

	.btn.ghost {
		background: none;
		box-shadow: none;
		color: var(--text-2);
		padding: 0 0.7rem;
	}

	.options {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		margin-top: 0.35rem;
	}

	.opt {
		min-height: 44px;
		padding: 0.55rem 0.8rem;
		border-radius: 14px;
		border: 1px solid var(--line-strong);
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-size: 0.9rem;
		line-height: 1.35;
		text-align: left;
		cursor: pointer;
		transition:
			background-color var(--dur) var(--ease-out),
			border-color var(--dur) var(--ease-out);
	}

	.opt:disabled {
		cursor: default;
		opacity: 0.75;
	}

	.opt.right {
		opacity: 1;
		border-color: var(--good);
		background: color-mix(in srgb, var(--good) 14%, var(--surface));
	}

	.opt.wrong {
		opacity: 1;
		border-color: var(--bad);
		background: color-mix(in srgb, var(--bad) 10%, var(--surface));
	}

	/* Handy: Karte über dem Brett, Brett so groß, dass alles ohne Scrollen sichtbar bleibt */
	@media (max-width: 767px) {
		.ls {
			gap: 0.5rem;
			--cc-h: 8.25rem;
		}
		.ls[data-stage='why'] {
			--cc-h: auto;
		}
		/* bei der Frage braucht die Karte Platz für drei Antworten – das Brett wird kleiner */
		.ls[data-stage='why'] .board-col {
			max-width: min(
				100%,
				calc(100svh - var(--dock-h) - var(--tabbar-space) - var(--safe-top) - 31rem)
			);
		}
		.board-col {
			max-width: min(
				100%,
				calc(100svh - var(--dock-h) - var(--tabbar-space) - var(--safe-top) - 8.25rem - 7.5rem)
			);
		}
	}
</style>
