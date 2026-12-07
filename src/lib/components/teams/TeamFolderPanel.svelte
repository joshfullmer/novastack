<script lang="ts">
	/**
	 * One Team Folder on the team's Decks page: its name and audience, what Owners and Competitors may do to
	 * it, and the decks filed in it. Which controls show is `can()` / `canDeleteFolder()` / `canSetAudience()`
	 * (`#lib/teams/permissions.ts`), the same functions the server asks again before it writes anything.
	 */
	import { enhance } from '$app/forms';
	import { deckPath } from '#lib/decks/links.js';
	import { can, canDeleteFolder, canFileDeck, canSetAudience } from '#lib/teams/permissions.js';
	import {
		AUDIENCE_LABEL,
		FOLDER_AUDIENCES,
		type FolderAudience,
		type TeamRole
	} from '#lib/teams/roles.js';
	import ConfirmAction from './ConfirmAction.svelte';
	import LegendStrip from './LegendStrip.svelte';
	import type { LegendRef } from '#lib/decks/schema.js';

	type FolderDeck = {
		id: string;
		shareCode: string | null;
		name: string;
		ownerId: string;
		ownerName: string;
		cardCount: number;
		legends: LegendRef[];
		savedAt: Date | null;
	};

	let {
		folder,
		decks,
		role,
		userId,
		unfiled
	}: {
		folder: { id: string; name: string; audience: FolderAudience };
		decks: FolderDeck[];
		role: TeamRole;
		userId: string;
		/** Your decks that are not in any Team Folder, to offer here. */
		unfiled: { id: string; name: string }[];
	} = $props();

	const manages = $derived(can(role, 'rename-folder'));
	const mayDelete = $derived(canDeleteFolder(role, decks.length));
	const mayAim = $derived(canSetAudience(role, decks.length));
	const mayFile = $derived(canFileDeck(role, { isCreator: true, into: 'team-folder' }));
	const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });
</script>

<section
	aria-labelledby="folder-{folder.id}"
	class="rounded-xl border border-edge bg-shell"
	data-folder={folder.id}
>
	<header
		class="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-edge/60 px-5 py-4 sm:px-6"
	>
		<div class="min-w-0 flex-1">
			<h2 id="folder-{folder.id}" class="truncate text-base font-semibold text-bright">
				{folder.name}
				<span class="font-normal text-muted tabular-nums">({decks.length})</span>
			</h2>
			<p class="text-sm text-muted">Shown to {AUDIENCE_LABEL[folder.audience].toLowerCase()}</p>
		</div>

		{#if manages}
			<details class="relative">
				<summary
					class="inline-block cursor-pointer list-none rounded-md border border-edge px-2.5 py-1 text-xs
						font-medium text-muted transition-colors marker:hidden hover:border-neon-dim
						hover:text-bright [&::-webkit-details-marker]:hidden">Edit</summary
				>
				<div
					class="absolute top-full right-0 z-10 mt-2 flex w-72 flex-col gap-3 rounded-md border border-edge
						bg-surface p-3 text-sm shadow-lg"
				>
					<form method="post" action="?/renameFolder" use:enhance class="flex gap-2">
						<input type="hidden" name="folderId" value={folder.id} />
						<label class="sr-only" for="rename-{folder.id}">Folder name</label>
						<input
							id="rename-{folder.id}"
							name="name"
							value={folder.name}
							required
							class="min-w-0 flex-1 rounded-md border border-edge bg-void px-2 py-1 text-sm text-body focus:border-neon focus:outline-none"
						/>
						<button
							type="submit"
							class="rounded-md border border-edge px-2.5 py-1 text-xs text-body hover:border-neon-dim hover:text-bright"
							>Rename</button
						>
					</form>

					<form method="post" action="?/setAudience" use:enhance class="flex flex-col gap-1">
						<input type="hidden" name="folderId" value={folder.id} />
						<label class="flex items-center justify-between gap-2 text-body">
							Shown to
							<select
								name="audience"
								value={folder.audience}
								disabled={!mayAim}
								onchange={(event) => event.currentTarget.form?.requestSubmit()}
								class="rounded border border-edge bg-void px-1 py-0.5 text-xs disabled:opacity-50"
							>
								{#each FOLDER_AUDIENCES as audience (audience)}
									<option value={audience}>{AUDIENCE_LABEL[audience]}</option>
								{/each}
							</select>
						</label>
						{#if !mayAim}
							<p class="text-xs text-muted">
								Only an Owner can change this once there are decks in the folder.
							</p>
						{/if}
					</form>

					{#if mayDelete}
						<ConfirmAction
							align="start"
							label="Delete folder"
							confirmLabel="Delete {folder.name}"
							action="?/deleteFolder"
							fields={{ folderId: folder.id }}
						>
							Delete {folder.name}?
							{#if decks.length > 0}
								Its {decks.length}
								{decks.length === 1 ? 'deck goes' : 'decks go'} back to {decks.length === 1
									? 'its creator'
									: 'their creators'}, unfiled.
							{:else}
								It’s empty.
							{/if}
						</ConfirmAction>
					{:else}
						<p class="text-xs text-muted">
							Only an Owner can delete a folder that has decks in it.
						</p>
					{/if}
				</div>
			</details>
		{/if}
	</header>

	<div class="px-5 sm:px-6">
		{#if decks.length === 0}
			<p class="py-4 text-sm text-muted">Nothing filed here yet.</p>
		{:else}
			<ul class="divide-y divide-edge/60">
				{#each decks as deck (deck.id)}
					<li class="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
						<LegendStrip legends={deck.legends} />
						<a href={deckPath(deck)} class="min-w-0 flex-1">
							<p class="truncate text-sm font-medium text-bright hover:text-neon">{deck.name}</p>
							<p class="truncate text-xs text-muted">
								by {deck.ownerName}{deck.ownerId === userId ? ' (you)' : ''} · {deck.cardCount} cards{deck.savedAt
									? ` · ${date.format(deck.savedAt)}`
									: ''}
							</p>
						</a>
						{#if deck.ownerId === userId}
							<form method="post" action="?/unfileDeck" use:enhance>
								<input type="hidden" name="deckId" value={deck.id} />
								<button
									type="submit"
									class="rounded-md border border-edge px-2.5 py-1 text-xs font-medium text-muted transition-colors
										hover:border-neon-dim hover:text-bright">Take out</button
								>
							</form>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}

		{#if mayFile}
			<form
				method="post"
				action="?/fileDeck"
				use:enhance
				class="flex flex-wrap items-center gap-2 border-t border-edge/60 py-3"
			>
				<input type="hidden" name="folderId" value={folder.id} />
				<label class="sr-only" for="file-{folder.id}">Deck to file</label>
				<select
					id="file-{folder.id}"
					name="deckId"
					required
					disabled={unfiled.length === 0}
					class="min-w-0 flex-1 rounded-md border border-edge bg-surface px-2 py-1.5 text-sm text-body disabled:opacity-50"
				>
					{#if unfiled.length === 0}
						<option value="">You have no unfiled decks</option>
					{:else}
						<option value="" disabled selected>File one of your decks here…</option>
						{#each unfiled as deck (deck.id)}
							<option value={deck.id}>{deck.name}</option>
						{/each}
					{/if}
				</select>
				<button
					type="submit"
					disabled={unfiled.length === 0}
					class="rounded-md border border-edge px-3 py-1.5 text-sm text-body hover:border-neon-dim
						hover:text-bright disabled:opacity-50">File deck</button
				>
			</form>
		{/if}
	</div>
</section>
