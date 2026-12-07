<script lang="ts">
	import SettingsPanel from '#lib/components/settings/SettingsPanel.svelte';
	import LegendTrio from '#lib/components/tournaments/LegendTrio.svelte';
	import LinkSelect from '#lib/components/tournaments/LinkSelect.svelte';
	import TeamResultRow from '#lib/components/teams/TeamResultRow.svelte';
	import { recordText } from '#lib/teams/tournaments.js';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const base = $derived(`/teams/${data.team.code}/tournaments`);
	const periodOptions = $derived(
		data.periods.map((choice) => ({
			value: choice.param ?? 'current',
			label: choice.name,
			href: choice.param ? `${base}?period=${choice.param}` : base
		}))
	);
	const LINES_SHOWN = 10;
	const nobody = $derived(data.coverage.linked === 0);

	const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' });
	const pct = (share: number) => `${Math.round(share * 100)}%`;
	const events = (n: number) => `${n} ${n === 1 ? 'event' : 'events'}`;

	/** A link to another page of results, keeping the period. */
	function pageHref(n: number) {
		const query = [
			data.period.param && `period=${encodeURIComponent(data.period.param)}`,
			n > 1 && `page=${n}`
		]
			.filter(Boolean)
			.join('&');
		return `${base}${query ? `?${query}` : ''}`;
	}
</script>

<div class="flex flex-wrap items-end justify-between gap-4">
	<div class="max-w-2xl text-sm text-muted">
		<p>
			Results at Melee events for the team’s Owners and Competitors who have linked a Melee username
			({data.coverage.linked} of {data.coverage.runners} have). Viewers never appear.
		</p>
		<p class="mt-1">
			Only events with published decklists are on Novastack, so an event where nobody shared a list
			isn’t counted. Where some did and a member didn’t, they show with no list.
		</p>
	</div>
	<LinkSelect label="Period" value={data.period.param ?? 'current'} options={periodOptions} />
</div>

{#if nobody}
	<div class="rounded-xl border border-dashed border-edge p-8 text-center">
		<p class="text-body">Nobody on this team has linked a Melee username yet.</p>
		<p class="mt-1 text-sm text-muted">
			Owners and Competitors can link theirs under
			<a href="/account#melee" class="text-neon hover:underline">Melee usernames on Account</a>.
			Their results from the events we hold appear here straight away.
		</p>
	</div>
{:else if data.paging.total === 0}
	<div class="rounded-xl border border-dashed border-edge p-8 text-center">
		<p class="text-body">No results for {data.period.name.toLowerCase()}.</p>
		<p class="mt-1 text-sm text-muted">
			Linked members have no events we hold in this period. Try another period.
		</p>
	</div>
{:else}
	<SettingsPanel
		id="members"
		title="Members"
		description="Each linked member’s results in this period."
	>
		<div class="overflow-x-auto">
			<table class="w-full text-left text-sm">
				<thead class="text-xs text-muted">
					<tr>
						<th class="py-3 pr-4 font-medium">Member</th>
						<th class="px-3 py-3 text-right font-medium">Events</th>
						<th class="px-3 py-3 text-right font-medium">Record</th>
						<th class="px-3 py-3 text-right font-medium">Top 8</th>
						<th class="px-3 py-3 text-right font-medium">Wins</th>
						<th class="py-3 pl-3 text-right font-medium">Best</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-edge/60">
					{#each data.members as member (member.memberId)}
						<tr>
							<td class="py-3 pr-4 text-bright">{member.member}</td>
							<td class="px-3 py-3 text-right tabular-nums">{member.events}</td>
							<td class="px-3 py-3 text-right tabular-nums"
								>{recordText({
									wins: member.matchWins,
									losses: member.matchLosses,
									draws: member.matchDraws
								})}</td
							>
							<td class="px-3 py-3 text-right tabular-nums">{member.top8}</td>
							<td class="px-3 py-3 text-right tabular-nums">{member.wins}</td>
							<td class="py-3 pl-3 text-right tabular-nums">{member.best}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</SettingsPanel>

	{#if data.lines.length > 0}
		<SettingsPanel
			id="meta"
			title="What the team plays"
			description="The team’s Legend lines against the whole field in this period."
		>
			<div class="overflow-x-auto">
				<table class="w-full text-left text-sm">
					<thead class="text-xs text-muted">
						<tr>
							<th class="py-3 pr-4 font-medium">Legends</th>
							<th class="px-3 py-3 text-right font-medium">Team</th>
							<th class="px-3 py-3 text-right font-medium">Field</th>
							<th class="py-3 pl-3 text-right font-medium">Record</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-edge/60">
						{#each data.lines.slice(0, LINES_SHOWN) as line (line.key)}
							<tr>
								<td class="py-3 pr-4"><LegendTrio legends={line.legends} /></td>
								<td class="px-3 py-3 text-right tabular-nums">
									{line.decks}
									<span class="text-muted">({pct(line.share)})</span>
								</td>
								<td class="px-3 py-3 text-right text-muted tabular-nums">{pct(line.fieldShare)}</td>
								<td class="py-3 pl-3 text-right tabular-nums">
									{#if line.winRate === null}
										<span class="text-muted">—</span>
									{:else}
										{pct(line.winRate)}
										<span class="text-muted">of {line.matches}</span>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			{#if data.lines.length > LINES_SHOWN}
				<p class="border-t border-edge/60 py-3 text-xs text-muted">
					and {data.lines.length - LINES_SHOWN} more Legend lines, each played less.
				</p>
			{/if}
			<p class="border-t border-edge/60 py-3 text-xs text-muted">
				A team plays too few decks for these records to say what is strong. For that, see the
				<a href="/meta" class="text-neon hover:underline">meta</a>. This is what the team plays.
			</p>
		</SettingsPanel>
	{/if}

	<SettingsPanel
		id="results"
		title="Results"
		description="{data.paging.total} {data.paging.total === 1
			? 'result'
			: 'results'}, newest event first."
	>
		{#each data.events as event (event.eventId)}
			<section class="py-4" aria-labelledby="event-{event.eventId}">
				<h3 id="event-{event.eventId}" class="text-sm">
					<a href="{base}/{event.eventId}" class="font-medium text-bright hover:text-neon"
						>{event.eventName}</a
					>
					<span class="text-muted">
						· {date.format(event.startsAt)} · {event.playerCount} players</span
					>
				</h3>
				<ul class="mt-1 divide-y divide-edge/40">
					{#each event.results as result (result.memberId + result.deckGuid + result.rank)}
						<TeamResultRow {result} />
					{/each}
				</ul>
			</section>
		{/each}

		{#if data.paging.pages > 1}
			<nav aria-label="Result pages" class="flex items-center justify-between py-4 text-sm">
				{#if data.paging.page > 1}
					<a href={pageHref(data.paging.page - 1)} class="text-neon hover:underline">← Newer</a>
				{:else}
					<span></span>
				{/if}
				<span class="text-muted">Page {data.paging.page} of {data.paging.pages}</span>
				{#if data.paging.page < data.paging.pages}
					<a href={pageHref(data.paging.page + 1)} class="text-neon hover:underline">Older →</a>
				{:else}
					<span></span>
				{/if}
			</nav>
		{/if}
	</SettingsPanel>
{/if}

<p class="text-xs text-muted">
	{events(data.members.reduce((n, member) => n + member.events, 0))} played in total. Names are matched
	to Melee by username, not by event registration, so a result under an old name counts only if that name
	is still linked.
</p>
