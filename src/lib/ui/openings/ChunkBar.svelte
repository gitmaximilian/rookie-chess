<script lang="ts">
	/**
	 * Fortschritt der Lern-Sitzung: ein beschriftetes Segment je Häppchen.
	 * Das aktuelle Segment füllt sich mit den Schritten Zeigen → Mit Hilfe → Frei.
	 */
	import { t } from '#lib/i18n/i18n.svelte.js';

	let {
		name,
		count,
		current,
		step,
		done
	}: {
		name: string;
		count: number;
		current: number;
		/** 0 = Zeigen, 1 = Mit Hilfe, 2 = Frei, 3 = fertig */
		step: number;
		/** fertige Häppchen (Index) */
		done: number[];
	} = $props();

	const STEPS = ['ol.stageShow', 'ol.stageHelp', 'ol.stageFree'];
	const stage = $derived(t(STEPS[Math.min(step, 2)]));
</script>

<div class="cb">
	<div class="row">
		<h1 class="name">{name}</h1>
		<span class="stage" aria-label={t('ol.progressLabel', { n: current + 1, m: count, stage })}>
			{#each STEPS as s, i (s)}
				<span class="st" class:on={i === Math.min(step, 2)} class:past={i < step}>{t(s)}</span>
			{/each}
		</span>
	</div>
	<ol class="segs" style:--n={count} aria-hidden="true">
		{#each Array.from({ length: count }, (_, i) => i) as i (i)}
			{@const fill = done.includes(i) ? 1 : i === current ? Math.min(1, (step + 0.5) / 3) : 0}
			<li class:cur={i === current} class:ok={done.includes(i)}>
				<span class="bar"><span style:width="{fill * 100}%"></span></span>
				<span class="lbl">{t('ol.chunk', { n: i + 1 })}</span>
			</li>
		{/each}
	</ol>
</div>

<style>
	.cb {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.2rem 0.75rem;
	}

	.name {
		font-size: 1.1rem;
		line-height: 1.2;
	}

	.stage {
		display: inline-flex;
		gap: 0.15rem;
		font-size: 0.78rem;
		font-weight: 600;
		color: var(--text-3);
	}

	.st + .st::before {
		content: '›';
		margin: 0 0.25rem;
		color: var(--text-3);
	}

	.st.past {
		color: var(--text-2);
	}

	.st.on {
		color: var(--c-learn);
	}

	.segs {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(var(--n), minmax(0, 1fr));
		gap: 0.35rem;
	}

	.segs li {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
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
		border-radius: inherit;
		background: var(--c-learn);
		transition: width 380ms var(--ease-out);
	}

	.ok .bar span {
		background: var(--good);
	}

	.lbl {
		font-size: 0.72rem;
		font-weight: 600;
		color: var(--text-3);
	}

	.cur .lbl {
		color: var(--text);
	}
</style>
