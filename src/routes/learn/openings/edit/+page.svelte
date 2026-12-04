<script lang="ts">
	/**
	 * Eigene Züge: Repertoire frei bearbeiten. Der Variantenbaum zeigt, was ab der Stellung
	 * schon da ist; Löschen geht sofort und lässt sich rückgängig machen (keine Rückfrage vorher).
	 */
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { replaceState } from '$app/navigation';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronsLeft from '@lucide/svelte/icons/chevrons-left';
	import BookOpen from '@lucide/svelte/icons/book-open';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import CornerDownRight from '@lucide/svelte/icons/corner-down-right';
	import Board from '#lib/ui/board/Board.svelte';
	import { Game, INITIAL_FEN } from '#lib/chess/game.js';
	import { figurine } from '#lib/chess/notation.js';
	import { db, type RepertoireNodeRow } from '#lib/db/db.js';
	import {
		addLine,
		movesAt,
		removeNodeUndoable,
		restoreRemoved,
		setComment,
		variantTree,
		type Removed,
		type TreeRow
	} from '#lib/openings/repertoire.js';
	import { fenKey, type Side } from '#lib/openings/keys.js';
	import { openingFor, continuations, onOpeningsLoaded } from '#lib/data/openings.js';
	import { sound } from '#lib/ui/sound.js';
	import { t } from '#lib/i18n/i18n.svelte.js';

	const SIDES: Side[] = ['white', 'black'];
	let color = $state<Side>('white');
	let game = $state.raw(new Game());
	let v = $state(0);
	let here = $state.raw<RepertoireNodeRow[]>([]);
	let all = $state.raw<RepertoireNodeRow[]>([]);
	let openingsReady = $state(0);
	// für Tests: Seite ist hydriert und hat das Repertoire geladen
	let loaded = $state(false);
	// raw: Zeilen gehen unverändert zurück in die Datenbank (Proxys lassen sich nicht speichern)
	let undo = $state.raw<{ removed: Removed; san: string } | null>(null);
	let undoTimer: ReturnType<typeof setTimeout> | undefined;

	const fen = $derived.by(() => (void v, game.fen));
	const lastMove = $derived.by(() => (void v, game.lastMove));
	const turn = $derived.by(() => (void v, game.turn));
	const dests = $derived.by(() => (void v, game.dests()));
	const plies = $derived.by(() => (void v, game.ply));
	const ucis = $derived.by(() => (void v, game.moves.map((m) => m.uci)));
	const pathMoves = $derived.by(() => (void v, [...game.moves]));
	const opening = $derived.by(() => (void openingsReady, openingFor(ucis)));
	const book = $derived.by(() => {
		void openingsReady;
		const known = new Set(here.map((n) => n.uci));
		return continuations(ucis)
			.filter((c) => !known.has(c.uci))
			.slice(0, 5)
			.map((c) => ({ ...c, san: sanOf(c.uci) }));
	});

	/**
	 * Variantenbaum des ganzen Repertoires dieser Farbe – Überblick bleibt, egal wo man gerade
	 * steht; Zeilen auf dem aktuellen Weg sind markiert.
	 */
	const tree = $derived.by(() => {
		void v;
		const cur = game.moves.map((m) => m.uci);
		return variantTree(all, fenKey(INITIAL_FEN)).map((r) => {
			const n = Math.min(cur.length, r.ucis.length);
			return {
				...r,
				on: cur.length > r.at && cur.slice(0, n).join() === r.ucis.slice(0, n).join(),
				text: r.moves
					.map((m, i) => {
						const p = r.at + i;
						const no = p % 2 === 0 ? `${p / 2 + 1}.` : i === 0 ? `${(p + 1) / 2}…` : '';
						return no + figurine(m.san);
					})
					.join(' ')
			};
		});
	});

	function sanOf(uci: string): string {
		return Game.fromUciMoves(ucis, game.startFen).play(uci)?.san ?? uci;
	}

	// Speichern nacheinander; nur das jüngste Laden zählt (schnelles Ziehen überholt sonst)
	let saving: Promise<void> = Promise.resolve();
	let seq = 0;

	async function load() {
		const my = ++seq;
		const a = await db.repertoire.filter((n) => n.color === color).toArray();
		const h = await movesAt(color, game.fen);
		if (my !== seq) return;
		all = a;
		here = h;
		loaded = true;
		v++;
	}

	function setColor(c: Side) {
		if (c === color) return;
		color = c;
		game = new Game();
		// Seite merken, damit Zurück/Neuladen dieselbe Seite zeigt
		replaceState(resolve(`/learn/openings/edit?side=${c}`), {});
		void load();
	}

	async function play(uci: string) {
		const mv = game.play(uci);
		if (!mv) return void v++;
		sound.move(!!mv.captured, game.isCheck);
		v++;
		// Zugfolge direkt aus der Partie: abgeleitete Werte folgen erst nach dem nächsten Takt
		const line = game.moves.map((m) => m.uci);
		saving = saving.then(() => addLine(color, line)).then(load);
		await saving;
	}

	function back(n = 1) {
		if (!game.ply) return;
		game.undo(Math.min(n, game.ply));
		void load();
	}

	function jump(row: TreeRow) {
		game = Game.fromUciMoves(row.ucis);
		void load();
	}

	async function remove(n: RepertoireNodeRow) {
		const removed = await removeNodeUndoable(n);
		clearTimeout(undoTimer);
		undo = { removed, san: figurine(n.san) };
		// lang genug zum Lesen und Tippen, dann verschwindet der Hinweis von selbst
		undoTimer = setTimeout(() => (undo = null), 8000);
		await load();
	}

	async function restore() {
		if (!undo) return;
		clearTimeout(undoTimer);
		await restoreRemoved(undo.removed);
		undo = null;
		await load();
	}

	function onKey(e: KeyboardEvent) {
		const el = e.target as HTMLElement;
		if (el.closest('input, textarea')) return;
		if (e.key === 'ArrowLeft') {
			e.preventDefault();
			back(1);
		}
	}

	onMount(() => {
		color = page.url.searchParams.get('side') === 'black' ? 'black' : 'white';
		void load();
		const off = onOpeningsLoaded(() => openingsReady++);
		return () => {
			off();
			clearTimeout(undoTimer);
		};
	});
</script>

<svelte:head><title>{t('ol.ownMoves')} – Rookie</title></svelte:head>
<svelte:window onkeydown={onKey} />

<a class="back hit44" href={resolve('/learn/openings')}
	><ArrowLeft size={18} /> {t('openings.title')}</a
>

<div class="arena" data-ready={loaded || undefined}>
	<div class="board-col">
		<Board
			{fen}
			orientation={color}
			turnColor={turn}
			{lastMove}
			{dests}
			movableColor="both"
			isPromotion={(f, to) => game.isPromotion(f as never, to as never)}
			onMove={play}
		/>
		<div class="nav">
			<button
				class="hit44"
				onclick={() => back(game.ply)}
				disabled={!plies}
				aria-label={t('openings.toStart')}><ChevronsLeft size={20} /></button
			>
			<button class="hit44" onclick={() => back(1)} disabled={!plies} aria-label={t('common.back')}
				><ChevronLeft size={20} /></button
			>
			<p class="path" aria-live="polite">
				{#each pathMoves as m, i (i)}{#if i % 2 === 0}<span class="no">{i / 2 + 1}.</span
						>{/if}{figurine(m.san)}
				{/each}
			</p>
		</div>
	</div>

	<aside class="panel card">
		<div class="head">
			<h1>{t('ol.ownMoves')}</h1>
			<div class="seg" role="group" aria-label={t('ol.ownMoves')}>
				{#each SIDES as c (c)}
					<button aria-pressed={color === c} onclick={() => setColor(c)}
						>{c === 'white' ? t('common.white') : t('common.black')}</button
					>
				{/each}
			</div>
		</div>
		{#if opening}<p class="opening"><BookOpen size={15} /> {opening.name}</p>{/if}

		{#if all.length === 0}
			<p class="hint">{t('ol.editorEmpty')}</p>
		{:else if here.length === 0}
			<p class="hint">{t('openings.noMoves')}</p>
		{/if}

		{#if here.length}
			<ul class="here">
				{#each here as n (n.id)}
					<li class="node" class:mine={n.mine}>
						<div class="node-row">
							<button class="follow" onclick={() => play(n.uci)}>
								<b>{figurine(n.san)}</b>
								<span>{n.mine ? t('openings.yourMove') : t('openings.theirMove')}</span>
							</button>
							<button
								class="del hit44"
								onclick={() => remove(n)}
								aria-label={t('ol.deleteMove', { san: figurine(n.san) })}
								><Trash2 size={16} /></button
							>
						</div>
						{#if n.mine}
							<input
								class="note"
								value={n.comment ?? ''}
								placeholder={t('ol.commentPlaceholder')}
								aria-label={t('ol.commentLabel', { san: figurine(n.san) })}
								onchange={(e) => setComment(n.id, e.currentTarget.value)}
							/>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}

		{#if tree.length}
			<section class="tree">
				<h2>{t('ol.tree')}</h2>
				<ul>
					{#each tree as r, i (i)}
						<li style:--d={r.depth}>
							<button
								class="row"
								class:on={r.on}
								aria-current={r.on ? 'step' : undefined}
								onclick={() => jump(r)}
								aria-label={t('ol.goTo', { san: r.text })}
							>
								{#if r.depth}<CornerDownRight size={14} aria-hidden="true" />{/if}
								<span>{r.text}</span>
							</button>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#if book.length}
			<section class="book">
				<h2>{t('openings.explorer')}</h2>
				{#each book as b (b.uci)}
					<button class="book-move" onclick={() => play(b.uci)}>
						<b>{figurine(b.san)}</b>
						<span>{b.name}</span>
					</button>
				{/each}
			</section>
		{/if}
	</aside>
</div>

{#if undo}
	<div class="toast" role="status">
		<span>{t('ol.removed', { san: undo.san })}</span>
		<button class="btn small secondary" onclick={restore}>{t('ol.undo')}</button>
	</div>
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

	.arena {
		display: grid;
		gap: 1rem;
		max-width: 1100px;
	}

	.board-col {
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
		width: 100%;
		max-width: min(620px, calc(100svh - 220px));
		margin: 0 auto;
	}

	@media (min-width: 1000px) {
		.arena {
			grid-template-columns: minmax(0, 1fr) 360px;
			align-items: start;
		}
		.panel {
			position: sticky;
			top: 2rem;
		}
	}

	.nav {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}

	.nav button {
		display: grid;
		place-items: center;
		width: 52px;
		height: 44px;
		flex: none;
		border: none;
		border-radius: 12px;
		background: var(--surface);
		box-shadow: var(--shadow-1);
		color: var(--text);
		cursor: pointer;
	}

	.nav button:disabled {
		opacity: 0.4;
		cursor: default;
	}

	.path {
		flex: 1;
		min-width: 0;
		font-weight: 600;
		line-height: 1.5;
		overflow-wrap: anywhere;
	}

	.path .no {
		color: var(--text-3);
		margin: 0 0.15rem 0 0.3rem;
	}

	.panel {
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
		padding: 1.15rem;
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
	}

	.head h1 {
		font-size: 1.35rem;
	}

	.seg {
		display: inline-flex;
		padding: 3px;
		border-radius: 999px;
		background: var(--surface-2);
	}

	.seg button {
		min-height: 44px;
		padding: 0 1rem;
		border: none;
		border-radius: 999px;
		background: none;
		color: var(--text-2);
		font-weight: 650;
		cursor: pointer;
	}

	.seg button[aria-pressed='true'] {
		background: var(--surface);
		color: var(--text);
		box-shadow: var(--shadow-1);
	}

	.hint {
		color: var(--text-2);
		font-size: 0.92rem;
		line-height: 1.45;
	}

	.opening {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		align-self: flex-start;
		font-size: 0.85rem;
		font-weight: 650;
		color: var(--c-learn);
		background: var(--c-learn-soft);
		padding: 0.25rem 0.7rem;
		border-radius: 999px;
	}

	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.here {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}

	.node {
		border-radius: 12px;
		background: var(--surface-2);
	}

	.node.mine {
		background: var(--c-learn-soft);
	}

	.node-row {
		display: flex;
		align-items: center;
	}

	.follow {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-height: 48px;
		padding: 0 0.85rem;
		border: none;
		background: none;
		color: var(--text);
		cursor: pointer;
		text-align: left;
	}

	.follow b {
		font-size: 1.08rem;
	}

	.follow span {
		font-size: 0.8rem;
		color: var(--text-2);
		font-weight: 600;
	}

	.node.mine .follow span {
		color: var(--c-learn);
	}

	.del {
		display: grid;
		place-items: center;
		border: none;
		background: none;
		color: var(--text-2);
		cursor: pointer;
		border-radius: 10px;
	}

	.del:hover {
		color: var(--bad);
	}

	.note {
		display: block;
		width: calc(100% - 1.2rem);
		margin: 0 0.6rem 0.6rem;
		min-height: 44px;
		padding: 0 0.7rem;
		border: 1px solid var(--line);
		border-radius: 10px;
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-size: 0.9rem;
	}

	.tree,
	.book {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		padding-top: 0.7rem;
		border-top: 1px solid var(--line);
	}

	.tree h2,
	.book h2 {
		font-size: 0.88rem;
		color: var(--text-2);
		margin-bottom: 0.2rem;
	}

	.tree li {
		padding-left: calc(var(--d) * 0.9rem);
	}

	.row {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		width: 100%;
		min-height: 44px;
		padding: 0.3rem 0.5rem;
		border: none;
		border-radius: 9px;
		background: none;
		color: var(--text);
		font-weight: 600;
		text-align: left;
		cursor: pointer;
	}

	/* Zeilen auf dem aktuellen Weg */
	.row.on {
		background: var(--c-learn-soft);
		color: var(--c-learn);
	}

	.row :global(svg) {
		flex: none;
		color: var(--text-3);
	}

	.row:hover,
	.book-move:hover {
		background: var(--surface-2);
	}

	.book-move {
		display: flex;
		gap: 0.6rem;
		align-items: center;
		min-height: 44px;
		padding: 0.3rem 0.5rem;
		border: none;
		border-radius: 9px;
		background: none;
		color: var(--text);
		cursor: pointer;
		text-align: left;
	}

	.book-move span {
		font-size: 0.82rem;
		color: var(--text-2);
	}

	/* über Dock und Tab-Leiste, damit „Rückgängig“ immer erreichbar ist */
	.toast {
		position: fixed;
		left: 50%;
		bottom: calc(var(--tabbar-space, 0px) + var(--dock-h, 0px) + 1rem);
		transform: translateX(-50%);
		z-index: 40;
		display: flex;
		align-items: center;
		gap: 0.9rem;
		max-width: calc(100vw - 2rem);
		padding: 0.5rem 0.6rem 0.5rem 1rem;
		border-radius: 14px;
		background: var(--text);
		color: var(--bg);
		box-shadow: var(--shadow-2, var(--shadow-1));
		font-weight: 600;
		animation: pop 200ms var(--ease-out) both;
	}

	.toast span {
		white-space: nowrap;
	}

	@keyframes pop {
		from {
			opacity: 0;
			transform: translate(-50%, 8px);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.toast {
			animation: none;
		}
	}
</style>
