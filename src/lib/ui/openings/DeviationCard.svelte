<script lang="ts">
	/**
	 * Eine Abweichung aus einer echten Partie: Transfer ins Spiel. Eigener Fehler → „Stelle üben“
	 * (Karte sofort fällig). Neuer Gegnerzug → „Antwort ergänzen“ mit Stockfish, dann üben.
	 */
	import Target from '@lucide/svelte/icons/target';
	import Plus from '@lucide/svelte/icons/plus';
	import type { Deviation } from '#lib/openings/deviation.js';
	import { moveLabel, type Side } from '#lib/openings/keys.js';
	import { Game } from '#lib/chess/game.js';
	import { figurine } from '#lib/chess/notation.js';
	import { addReply, makeDue } from '#lib/openings/learn.js';
	import { lineOfNode } from '#lib/openings/chunks.js';
	import { courseById, loc } from '#lib/openings/courses.js';
	import { bestReply } from '#lib/openings/feedback.js';
	import { openingFor, onOpeningsLoaded } from '#lib/data/openings.js';
	import { onMount } from 'svelte';
	import { t } from '#lib/i18n/i18n.svelte.js';

	let {
		dev,
		color,
		count = 1,
		reached = 1,
		onpractise
	}: {
		dev: Deviation;
		color: Side;
		count?: number;
		reached?: number;
		onpractise: (cardIds: string[]) => void;
	} = $props();

	let busy = $state(false);
	// Eröffnungsbuch lädt nach – Name danach neu bestimmen
	let book = $state(0);
	onMount(() => onOpeningsLoaded(() => book++));
	let added = $state<{ nodeId: string; san: string } | null>(null);
	let failed = $state(false);

	// Kursname, wenn die Stelle aus einem Kurs stammt – sonst der Name aus dem Eröffnungsbuch
	const name = $derived.by(() => {
		void book;
		const ref = dev.expected.map((e) => lineOfNode(e.nodeId)).find(Boolean);
		const course = ref ? courseById(ref.courseId) : null;
		return (
			(course && loc(course.name)) ??
			openingFor(dev.moves)?.name ??
			(color === 'white' ? t('ol.repWhite') : t('common.black'))
		);
	});
	const mv = (san: string) => `${dev.label}${figurine(san)}`;
	const title = $derived(
		count > 1
			? t('ol.devCount', { name, n: count, m: Math.max(reached, count), move: dev.label })
			: t('ol.devOne', { name, move: dev.label })
	);
	const text = $derived(
		dev.kind === 'mine'
			? t('ol.devMine', {
					played: mv(dev.played.san),
					expected: dev.expected.map((e) => mv(e.san)).join(' / ')
				})
			: t('ol.devTheirs', { played: mv(dev.played.san) })
	);

	async function practise() {
		const ids = added ? [added.nodeId] : dev.expected.map((e) => e.nodeId);
		onpractise(await Promise.all(ids.map(makeDue)));
	}

	async function addAnswer() {
		busy = true;
		failed = false;
		try {
			const after = Game.fromUciMoves([...dev.moves, dev.played.uci]);
			const best = await bestReply(after.fen);
			added = best
				? await addReply(color, [...dev.moves, dev.played.uci], best, t('ol.engineNote'))
				: null;
			failed = !added;
		} catch {
			failed = true;
		} finally {
			busy = false;
		}
	}
</script>

<article class="dev card" data-testid="deviation">
	<span class="tag {dev.kind}">{dev.kind === 'mine' ? '!' : '?'}</span>
	<div class="body">
		<h3>{title}</h3>
		<p>{text}</p>
		{#if added}
			<p class="ok" role="status">
				{t('ol.added', { san: moveLabel(dev.ply + 1) + figurine(added.san) })}
			</p>
		{/if}
		<div class="acts">
			{#if dev.kind === 'mine' || added}
				<button class="btn small secondary" onclick={practise}
					><Target size={16} /> {t('ol.practiseSpot')}</button
				>
			{:else}
				<button class="btn small secondary" onclick={addAnswer} disabled={busy} aria-busy={busy}
					><Plus size={16} /> {busy ? t('ol.adding') : t('ol.addAnswer')}</button
				>
				{#if failed}<span class="muted" role="status">{t('ol.addFailed')}</span>{/if}
			{/if}
		</div>
	</div>
</article>

<style>
	.dev {
		display: flex;
		gap: 0.8rem;
		padding: 0.9rem 1rem;
		align-items: flex-start;
	}

	.tag {
		flex: none;
		display: grid;
		place-items: center;
		width: 30px;
		height: 30px;
		border-radius: 999px;
		font-weight: 800;
		font-family: var(--font-num);
	}

	.tag.mine {
		background: color-mix(in srgb, var(--warn) 22%, transparent);
		color: var(--warn-text);
	}

	.tag.theirs {
		background: var(--c-learn-soft);
		color: var(--c-learn);
	}

	.body {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}

	h3 {
		font-size: 0.98rem;
		line-height: 1.3;
	}

	p {
		color: var(--text-2);
		font-size: 0.9rem;
		line-height: 1.4;
	}

	.ok {
		color: var(--good-text);
		font-weight: 600;
	}

	.acts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		margin-top: 0.3rem;
	}

	.muted {
		font-size: 0.85rem;
		color: var(--text-2);
	}
</style>
