<script lang="ts">
	// Win rate against share of the field: the decks to fear are high and to the right, the ones that win only
	// because few play them high and to the left. A bubble's area is its decks, its colour its tier, and the line
	// through it the 95% range its win rate could really be in; a long line is a short record. Only a deck with
	// MIN_DECKS decks is drawn. The chart is a glance; the tiers list holds the same numbers for a screen reader.
	import { MediaQuery, SvelteSet } from 'svelte/reactivity';
	import { cn } from '#lib/cn.js';
	import { MIN_DECKS, type GroupStat, type Tier } from '#lib/tournaments/meta.js';
	import { winShare } from '#lib/tournaments/plot.js';
	import { ramLabel, ramShorthand } from '#lib/tournaments/ram.js';
	import { legendNames, RAM_PER_LEGEND } from '#lib/tournaments/present.js';

	let {
		groups,
		by,
		labelled = 8
	}: {
		groups: readonly GroupStat[];
		by: 'ram' | 'line' | 'legend';
		/** How many of the biggest decks are named on the chart; the rest are named on hover. */
		labelled?: number;
	} = $props();

	const plot = $derived(winShare(groups));
	/** A phone gets a chart drawn at its own size, not a wide one shrunk until its labels can't be read. */
	const phone = new MediaQuery('max-width: 639px');
	const WIDTH = $derived(phone.current ? 360 : 720);
	const HEIGHT = $derived(phone.current ? 400 : 440);
	const MARGIN = $derived(
		phone.current
			? { top: 12, right: 16, bottom: 40, left: 40 }
			: { top: 16, right: 24, bottom: 40, left: 48 }
	);
	const MAX_RADIUS = $derived(phone.current ? 18 : 26);
	/** Names of Legends are too long for a phone's chart; a RAM's is three letters. */
	const limit = $derived(phone.current ? (by === 'ram' ? Math.min(labelled, 5) : 0) : labelled);

	const scaleX = (x: number) => {
		const [low, high] = plot.domain.x;
		return MARGIN.left + ((x - low) / (high - low)) * (WIDTH - MARGIN.left - MARGIN.right);
	};
	const scaleY = (y: number) => {
		const [low, high] = plot.domain.y;
		return (
			HEIGHT - MARGIN.bottom - ((y - low) / (high - low)) * (HEIGHT - MARGIN.top - MARGIN.bottom)
		);
	};

	/** Gridlines: every decade of share, and every 5% of win rate. */
	const xTicks = $derived(
		Array.from(
			{ length: Math.floor(plot.domain.x[1]) - Math.ceil(plot.domain.x[0]) + 1 },
			(_, i) => Math.ceil(plot.domain.x[0]) + i
		)
	);
	const yTicks = $derived(
		Array.from(
			{ length: Math.round((plot.domain.y[1] - plot.domain.y[0]) / 0.05) + 1 },
			(_, i) => Math.round((plot.domain.y[0] + i * 0.05) * 100) / 100
		)
	);

	/** A tier's bubble, S solid down to D faint, as whole class names for Tailwind. */
	const FILL: Record<Tier | 'none', string> = {
		S: cn('fill-neon stroke-neon'),
		A: cn('fill-neon/70 stroke-neon'),
		B: cn('fill-neon/45 stroke-neon'),
		C: cn('fill-neon/25 stroke-neon'),
		D: cn('fill-neon/10 stroke-neon'),
		none: cn('fill-muted/20 stroke-muted')
	};

	const name = (group: GroupStat) =>
		by === 'ram'
			? (ramShorthand(group.key, RAM_PER_LEGEND) ?? ramLabel(group.key))
			: legendNames(group.legends);
	/**
	 * The keys of the biggest decks that get a name on the chart: not one so close to a named deck that the two names would
	 * print over each other (the name is left to hover).
	 */
	const named = $derived.by(() => {
		const keys = new SvelteSet<string>();
		const placed: { x: number; y: number }[] = [];
		for (const point of plot.points) {
			if (keys.size === limit) break;
			const at = { x: scaleX(point.x), y: scaleY(point.y) };
			if (
				placed.some(
					(p) => Math.abs(p.x - at.x) < (phone.current ? 80 : 56) && Math.abs(p.y - at.y) < 14
				)
			)
				continue;
			placed.push(at);
			keys.add(point.group.key);
		}
		return keys;
	});
	const percent = (n: number) => `${Math.round(n * 100)}%`;
	const share = (n: number) => `${Math.round(n * 1000) / 10}%`;
</script>

{#if plot.points.length === 0}
	<p class="p-6 text-center text-sm text-muted">
		No deck has {MIN_DECKS} decks and a played match yet.
	</p>
{:else}
	<figure class="mx-auto max-w-4xl">
		<svg
			viewBox="0 0 {WIDTH} {HEIGHT}"
			class="w-full"
			role="img"
			aria-label="Win rate against share"
		>
			{#each yTicks as tick (tick)}
				<line
					x1={MARGIN.left}
					x2={WIDTH - MARGIN.right}
					y1={scaleY(tick)}
					y2={scaleY(tick)}
					class={tick === 0.5 ? 'stroke-muted' : 'stroke-edge/60'}
					stroke-dasharray={tick === 0.5 ? undefined : '2 4'}
				/>
				<text
					x={MARGIN.left - 8}
					y={scaleY(tick) + 3}
					text-anchor="end"
					class="fill-muted font-mono text-[11px]">{percent(tick)}</text
				>
			{/each}
			{#each xTicks as tick (tick)}
				<line
					x1={scaleX(tick)}
					x2={scaleX(tick)}
					y1={MARGIN.top}
					y2={HEIGHT - MARGIN.bottom}
					class="stroke-edge/60"
					stroke-dasharray="2 4"
				/>
				<text
					x={scaleX(tick)}
					y={HEIGHT - MARGIN.bottom + 16}
					text-anchor="middle"
					class="fill-muted font-mono text-[11px]">{share(10 ** tick)}</text
				>
			{/each}
			<text
				x={(MARGIN.left + WIDTH - MARGIN.right) / 2}
				y={HEIGHT - 4}
				text-anchor="middle"
				class="fill-muted font-mono text-[11px] uppercase">Share of the field</text
			>
			<text
				transform="rotate(-90)"
				x={-(MARGIN.top + HEIGHT - MARGIN.bottom) / 2}
				y={12}
				text-anchor="middle"
				class="fill-muted font-mono text-[11px] uppercase">Win rate</text
			>

			{#each plot.points as point (point.group.key)}
				<g>
					<title
						>{name(point.group)}: {percent(point.y)} win ({percent(point.lo)} to {percent(point.hi)}
						at 95%) over {point.group.matches} matches · {share(point.group.share)} of the field, {point
							.group.decks} decks</title
					>
					<line
						x1={scaleX(point.x)}
						x2={scaleX(point.x)}
						y1={scaleY(point.lo)}
						y2={scaleY(point.hi)}
						class="stroke-body/50"
					/>
					<circle
						cx={scaleX(point.x)}
						cy={scaleY(point.y)}
						r={Math.max(3, point.radius * MAX_RADIUS)}
						class="{FILL[point.group.tier ?? 'none']} hover:stroke-2"
					/>
					{#if named.has(point.group.key)}
						<!-- A name that would run off the right edge goes on the bubble's left. -->
						{@const left = scaleX(point.x) > WIDTH * 0.75}
						{@const gap = Math.max(3, point.radius * MAX_RADIUS) + 4}
						<text
							x={scaleX(point.x) + (left ? -gap : gap)}
							y={scaleY(point.y) + 3}
							text-anchor={left ? 'end' : 'start'}
							class="fill-bright font-mono text-[11px]">{name(point.group)}</text
						>
					{/if}
				</g>
			{/each}
		</svg>
		<figcaption class="mt-2 text-xs text-muted">
			Bubble area is how many decks; colour is the tier. The line through it is where its win rate
			could really sit (95%): a long line is a short record.
			{#if plot.hidden > 0}
				{plot.hidden}
				{plot.hidden === 1 ? 'deck has' : 'decks have'} too few decks to plot.
			{/if}
		</figcaption>
	</figure>
{/if}
