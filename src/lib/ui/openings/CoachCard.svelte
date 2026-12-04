<script lang="ts" module>
	export type Speaker = 'you' | 'opp' | 'mistake' | 'right' | 'question' | 'info';

	export interface CardLine {
		who: Speaker;
		/** Sprecher als Wort („Du“, „Gegner“ …) */
		label: string;
		/** Zug in Figurenschrift, z. B. „4.♙c3“ */
		move?: string;
		text?: string;
	}
</script>

<script lang="ts">
	/**
	 * Die eine Coach-Karte am Brett: wer spricht, welcher Zug, ein bis zwei Sätze.
	 * Darüber optional eine Zeile zum letzten Gegnerzug, darunter ein Zusatz (z. B. Stockfish).
	 * Am Handy feste Höhe, damit das Brett nicht springt; längerer Text scrollt in der Karte.
	 */
	import type { Snippet } from 'svelte';

	let {
		main,
		aside = null,
		extra = '',
		announce = '',
		testid = 'coach-card',
		children
	}: {
		main: CardLine;
		aside?: CardLine | null;
		extra?: string;
		/** Ansage für Screenreader (Züge in Worten statt Symbolen) */
		announce?: string;
		testid?: string;
		children?: Snippet;
	} = $props();

	const COLOR: Record<Speaker, string> = {
		you: 'var(--c-learn)',
		opp: 'var(--text-3)',
		mistake: 'var(--bad)',
		right: 'var(--good)',
		question: 'var(--c-puzzle)',
		info: 'var(--c-learn)'
	};
</script>

<section class="cc" style:--cc={COLOR[main.who]} data-testid={testid} data-who={main.who}>
	{#if aside}
		<p class="aside" style:--ca={COLOR[aside.who]}>
			<span class="who">{aside.label}</span>
			{#if aside.move}<b class="mv">{aside.move}</b>{/if}
			{#if aside.text}<span class="at">{aside.text}</span>{/if}
		</p>
	{/if}
	<div class="main">
		<p class="head">
			<span class="who">{main.label}</span>
			{#if main.move}<b class="mv big">{main.move}</b>{/if}
		</p>
		{#if main.text}<p class="text">{main.text}</p>{/if}
		{#if extra}<p class="extra">{extra}</p>{/if}
		{#if children}{@render children()}{/if}
	</div>
	<p class="sr-only" aria-live="polite">{announce}</p>
</section>

<style>
	.cc {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		padding: 0.75rem 0.9rem;
		border-radius: 20px;
		background: color-mix(in srgb, var(--cc) 8%, var(--surface));
		border: 1px solid color-mix(in srgb, var(--cc) 26%, transparent);
		line-height: 1.4;
		overflow-wrap: anywhere;
		transition:
			background-color var(--dur) var(--ease-out),
			border-color var(--dur) var(--ease-out);
	}

	.aside {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.15rem 0.4rem;
		padding-bottom: 0.4rem;
		border-bottom: 1px solid var(--line);
		font-size: 0.84rem;
		color: var(--text-2);
	}

	.aside .who {
		color: color-mix(in srgb, var(--ca) 75%, var(--text));
	}

	.main {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		min-height: 0;
	}

	.head {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
	}

	.who {
		flex: none;
		font-size: 0.78rem;
		font-weight: 700;
		color: color-mix(in srgb, var(--cc) 72%, var(--text));
	}

	.mv {
		font-family: var(--font-display);
		font-weight: 700;
	}

	.mv.big {
		font-size: 1.2rem;
		line-height: 1.1;
	}

	.text {
		font-size: 0.95rem;
	}

	.extra {
		font-size: 0.85rem;
		color: var(--text-2);
		padding-left: 0.6rem;
		border-left: 2px solid var(--line-strong);
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}

	/* Handy: feste Höhe – das Brett darunter bleibt ruhig, langer Text scrollt in der Karte */
	@media (max-width: 767px) {
		.cc {
			height: var(--cc-h, 8.25rem);
			overflow-y: auto;
			padding: 0.6rem 0.8rem;
			gap: 0.3rem;
		}
		.aside {
			padding-bottom: 0.3rem;
			font-size: 0.8rem;
		}
		.text {
			font-size: 0.9rem;
		}
	}
</style>
