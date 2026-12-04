<script lang="ts">
	/**
	 * Wiederholung: höchstens 10 Karten aus allen Kursen. Jede Karte spielt erst die Züge davor vor
	 * und nennt die Variante – man erinnert sich im Zusammenhang statt zu raten.
	 * Bewertung automatisch: zügig richtig = good, langsam = hard, falsch = again (sofort korrigieren,
	 * am Ende noch einmal – zählt nicht doppelt).
	 */
	import { onDestroy, onMount } from 'svelte';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import Check from '@lucide/svelte/icons/check';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Board, { type Shape } from '#lib/ui/board/Board.svelte';
	import Dock from '#lib/ui/Dock.svelte';
	import { resetDockReserve } from '#lib/ui/dock.js';
	import CoachCard, { type CardLine } from './CoachCard.svelte';
	import { Game } from '#lib/chess/game.js';
	import { figurine } from '#lib/chess/notation.js';
	import { courseById, loc, noteFor } from '#lib/openings/courses.js';
	import { moveLabel } from '#lib/openings/keys.js';
	import {
		gradeFor,
		judge,
		summarize,
		type QueueCard,
		type SessionResult
	} from '#lib/openings/queue.js';
	import { nextRepertoireDue, ownMovesAt, recordReview } from '#lib/openings/learn.js';
	import { formatInterval } from '#lib/training/srs.js';
	import { bumpActivity } from '#lib/db/db.js';
	import { sound } from '#lib/ui/sound.js';
	import { t } from '#lib/i18n/i18n.svelte.js';

	let {
		queue: initial,
		onexit,
		onmore
	}: {
		queue: QueueCard[];
		onexit: () => void;
		/** weitere fällige Karten laden (fehlt: Knopf ausblenden) */
		onmore?: (() => void) | null;
	} = $props();

	// svelte-ignore state_referenced_locally
	let queue = $state<QueueCard[]>([...initial]);
	// Anzahl ohne Wiederholungsrunde – die Sitzung zählt nur neue Karten im Fortschritt
	// svelte-ignore state_referenced_locally
	const firstCount = initial.length;
	let qi = $state(0);
	let phase = $state<'context' | 'await' | 'right' | 'alt' | 'wrong' | 'summary'>('context');
	let game = $state.raw(new Game());
	let v = $state(0);
	let flash = $state<'' | 'good' | 'bad'>('');
	let slow = $state(false);
	let results = $state<SessionResult[]>([]);
	let nextDue = $state<number | null>(null);
	let timers: ReturnType<typeof setTimeout>[] = [];
	let since = 0;
	let ownHere: string[] = [];

	const card = $derived(queue[qi]);
	const fen = $derived.by(() => {
		void v;
		return game.fen;
	});
	const lastMove = $derived.by(() => {
		void v;
		return game.lastMove;
	});
	const dests = $derived.by(() => {
		void v;
		return phase === 'await' || phase === 'wrong' || phase === 'alt'
			? game.dests()
			: new Map<string, string[]>();
	});
	const shapes = $derived.by((): Shape[] =>
		phase === 'wrong' && card
			? [{ orig: card.uci.slice(0, 2), dest: card.uci.slice(2, 4), brush: 'good' }]
			: []
	);

	function later(fn: () => void, ms: number) {
		timers.push(setTimeout(fn, ms));
	}
	function clear() {
		for (const x of timers) clearTimeout(x);
		timers = [];
	}
	onDestroy(clear);
	onMount(() => {
		window.scrollTo({ top: 0 });
		resetDockReserve();
		void present();
	});

	/** Variante als Name: Kurs · Variante, sonst Eröffnungsname oder „Eigene Züge“ */
	function nameOf(c: QueueCard): string {
		if (c.courseId && c.lineId) {
			const course = courseById(c.courseId);
			const line = course?.lines.find((l) => l.id === c.lineId);
			if (course && line) return `${loc(course.name)} · ${loc(line.name)}`;
		}
		return c.label || t('ol.ownLine');
	}

	const label = (c: QueueCard) =>
		c.ply === null ? figurine(c.san) : `${moveLabel(c.ply)} ${figurine(c.san)}`;

	async function present() {
		clear();
		if (!card) return finish();
		phase = 'context';
		slow = false;
		game = new Game(card.contextFen);
		v++;
		ownHere = await ownMovesAt(card.color, card.fen);
		// Vorzüge zügig nachspielen, damit man weiß, wo man ist
		card.context.forEach((u, i) =>
			later(
				() => {
					const mv = game.play(u);
					if (mv) sound.move(!!mv.captured, game.isCheck);
					v++;
				},
				380 * (i + 1)
			)
		);
		later(
			() => {
				phase = 'await';
				since = performance.now();
			},
			380 * (card.context.length + 1)
		);
	}

	async function onMove(uci: string) {
		if (!card) return;
		if (phase === 'wrong') {
			// nach dem Fehler: den richtigen Zug selbst nachspielen
			if (judge(card, uci, []) !== 'correct') return void v++;
			const mv = game.play(card.uci);
			if (mv) sound.move(!!mv.captured, game.isCheck);
			v++;
			later(next, 700);
			return;
		}
		if (phase !== 'await' && phase !== 'alt') return;
		const a = judge(card, uci, ownHere);
		if (a === 'alt') {
			phase = 'alt';
			v++;
			return;
		}
		if (a === 'correct') {
			const ms = performance.now() - since;
			const mv = game.play(card.uci);
			if (mv) sound.move(!!mv.captured, game.isCheck);
			v++;
			flash = 'good';
			later(() => (flash = ''), 450);
			if (!card.retry) {
				const recall = gradeFor({ correct: true, ms });
				slow = recall === 'hard';
				results = [...results, { cardId: card.cardId, recall }];
				await recordReview(card, recall);
			}
			phase = 'right';
			later(next, slow ? 1600 : 1100);
			return;
		}
		wrong();
	}

	async function wrong() {
		if (!card) return;
		sound.bad();
		flash = 'bad';
		later(() => (flash = ''), 450);
		phase = 'wrong';
		v++;
		if (!card.retry) {
			results = [...results, { cardId: card.cardId, recall: 'again' }];
			await recordReview(card, 'again');
			// am Ende noch einmal, ohne neue Bewertung
			queue = [...queue, { ...card, retry: true }];
		}
	}

	function next() {
		qi++;
		void present();
	}

	async function finish() {
		phase = 'summary';
		nextDue = await nextRepertoireDue();
		void bumpActivity('reviews', results.length);
		sound.good();
		resetDockReserve();
	}

	const sum = $derived(summarize(results, nextDue));

	const view = $derived.by((): { main: CardLine; aside: CardLine | null } => {
		if (phase === 'summary')
			return {
				main: {
					who: 'right',
					label: t('ol.summary'),
					text: [
						t('ol.summaryRight', { n: sum.right }),
						// „0 wackelig“ ist Rauschen – nur nennen, wenn es etwas zu sagen gibt
						sum.shaky ? t('ol.summaryShaky', { n: sum.shaky }) : ''
					]
						.filter(Boolean)
						.join(' · ')
				},
				aside: null
			};
		if (!card) return { main: { who: 'info', label: '' }, aside: null };
		const aside: CardLine = {
			who: 'info',
			label: card.retry ? `${t('ol.retryTag')} · ${nameOf(card)}` : nameOf(card)
		};
		if (phase === 'context') return { main: { who: 'opp', label: t('ol.reviewWatch') }, aside };
		if (phase === 'right')
			return {
				main: {
					who: 'right',
					label: slow ? t('ol.rightSlow') : t('ol.right'),
					move: label(card),
					text: noteFor(card.fen, card.uci)
				},
				aside
			};
		if (phase === 'wrong')
			return {
				main: {
					who: 'mistake',
					label: t('ol.correctWas'),
					move: label(card),
					text: `${noteFor(card.fen, card.uci)} ${t('ol.wrongReplay')}`
				},
				aside
			};
		if (phase === 'alt')
			return { main: { who: 'info', label: t('ol.yourTurn'), text: t('ol.alt') }, aside };
		return { main: { who: 'you', label: t('ol.yourTurn'), text: t('ol.reviewPrompt') }, aside };
	});

	const announce = $derived.by(() => {
		void v;
		const last = game.moves.at(-1);
		if (!last || !card) return '';
		const mover = game.turn === 'white' ? 'black' : 'white';
		return t('ol.said', {
			who: mover === card.color ? t('ol.you') : t('ol.opponent'),
			san: last.san
		});
	});
</script>

<div class="rs" data-phase={phase}>
	<div class="top">
		<button class="back hit44" onclick={onexit}
			><ChevronLeft size={18} /> {t('openings.title')}</button
		>
		<div class="row">
			<h1>{t('ol.reviewTitle')}</h1>
			{#if phase !== 'summary'}
				<span class="count num"
					>{t('ol.reviewOf', { n: Math.min(qi + 1, firstCount), m: firstCount })}</span
				>
			{/if}
		</div>
		<span class="bar" aria-hidden="true"
			><span style:width="{(Math.min(qi, firstCount) / Math.max(1, firstCount)) * 100}%"
			></span></span
		>
	</div>

	<div class="card-slot">
		<CoachCard main={view.main} aside={view.aside} {announce} testid="review-card">
			{#if phase === 'summary'}
				<p class="next-due">
					{sum.nextDue
						? t('ol.summaryNext', { when: formatInterval(sum.nextDue) })
						: t('ol.summaryNone')}
				</p>
			{/if}
		</CoachCard>
	</div>

	<div class="board-col">
		<Board
			{fen}
			orientation={card?.color ?? 'white'}
			turnColor={game.turn}
			{lastMove}
			{dests}
			movableColor={card?.color ?? 'white'}
			{shapes}
			{flash}
			isPromotion={(f, to) => game.isPromotion(f as never, to as never)}
			onMove={(u) => void onMove(u)}
		/>
	</div>

	<div class="acts">
		<Dock>
			<div class="row-btns">
				{#if phase === 'summary'}
					<div class="stack">
						<button class="btn" onclick={onexit}><Check size={17} /> {t('ol.backHub')}</button>
						{#if onmore && sum.nextDue !== null && sum.nextDue <= Date.now()}
							<button class="btn ghost" onclick={onmore}
								><RotateCcw size={16} /> {t('ol.again')}</button
							>
						{/if}
					</div>
				{:else}
					<button
						class="btn secondary grow"
						onclick={() => void wrong()}
						disabled={phase !== 'await' && phase !== 'alt'}>{t('ol.dontKnow')}</button
					>
				{/if}
			</div>
		</Dock>
	</div>
</div>

<style>
	.rs {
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

	.row {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.row h1 {
		font-size: 1.1rem;
	}

	.count {
		font-size: 0.85rem;
		color: var(--text-2);
	}

	.bar {
		display: block;
		height: 6px;
		border-radius: 999px;
		background: var(--surface-2);
		overflow: hidden;
	}

	.bar span {
		display: block;
		height: 100%;
		background: var(--c-learn);
		border-radius: inherit;
		transition: width 380ms var(--ease-out);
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
		.rs {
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
	}

	.grow {
		flex: 1;
	}

	.stack {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
	}

	.btn.ghost {
		background: none;
		box-shadow: none;
		color: var(--text-2);
	}

	.next-due {
		font-size: 0.88rem;
		color: var(--text-2);
	}

	@media (max-width: 767px) {
		.rs {
			gap: 0.5rem;
			--cc-h: 8.25rem;
		}
		.board-col {
			max-width: min(
				100%,
				calc(100svh - var(--dock-h) - var(--tabbar-space) - var(--safe-top) - 8.25rem - 7.5rem)
			);
		}
	}
</style>
