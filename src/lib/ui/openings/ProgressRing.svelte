<script lang="ts">
	/** Fortschrittsring eines Kurses: Anteil gelernter eigener Züge */
	import { t } from '#lib/i18n/i18n.svelte.js';

	let { value, size = 64 }: { value: number; size?: number } = $props();
	const pct = $derived(Math.round(Math.max(0, Math.min(1, value)) * 100));
	const r = 26;
	const c = 2 * Math.PI * r;
</script>

<span class="ring" style:--s="{size}px" role="img" aria-label={t('ol.ringLabel', { n: pct })}>
	<svg viewBox="0 0 64 64" aria-hidden="true">
		<circle class="track" cx="32" cy="32" {r} />
		<circle
			class="fill"
			cx="32"
			cy="32"
			{r}
			stroke-dasharray={c}
			stroke-dashoffset={c * (1 - pct / 100)}
		/>
	</svg>
	<b class="num">{pct}<small>%</small></b>
</span>

<style>
	.ring {
		position: relative;
		flex: none;
		display: grid;
		place-items: center;
		width: var(--s);
		height: var(--s);
	}

	svg {
		position: absolute;
		inset: 0;
		transform: rotate(-90deg);
	}

	circle {
		fill: none;
		stroke-width: 6;
	}

	.track {
		stroke: var(--surface-2);
	}

	.fill {
		stroke: var(--c-learn);
		stroke-linecap: round;
		transition: stroke-dashoffset 600ms var(--ease-out);
	}

	b {
		font-size: calc(var(--s) * 0.27);
		font-weight: 650;
	}

	small {
		font-size: 0.6em;
		margin-left: 1px;
		color: var(--text-2);
	}
</style>
