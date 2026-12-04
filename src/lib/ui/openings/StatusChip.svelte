<script lang="ts">
	/** Status einer Variante oder eines Häppchens – Farbe und Wort, nie nur Farbe */
	import type { Status } from '#lib/openings/status.js';
	import { t } from '#lib/i18n/i18n.svelte.js';

	let { status }: { status: Status } = $props();
</script>

<span class="sc {status}">{t(`ol.lineStatus.${status}`)}</span>

<style>
	.sc {
		flex: none;
		display: inline-flex;
		align-items: center;
		padding: 0.12rem 0.55rem;
		border-radius: 999px;
		font-size: 0.74rem;
		font-weight: 700;
		white-space: nowrap;
	}

	.new {
		background: var(--surface-2);
		color: var(--text-2);
	}

	.learning {
		background: var(--c-learn-soft);
		color: var(--c-learn);
	}

	.solid {
		background: color-mix(in srgb, var(--good) 16%, transparent);
		color: var(--good-text);
	}

	.shaky {
		background: color-mix(in srgb, var(--warn) 20%, transparent);
		color: var(--warn-text);
	}
</style>
