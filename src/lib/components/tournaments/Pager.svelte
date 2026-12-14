<script lang="ts">
	// Previous / next with where you are. Plain links (`?page=`), so a page is a URL and works without script.
	let {
		page,
		pages,
		href,
		previous = '← Previous',
		next = 'Next →',
		class: className = ''
	}: {
		page: number;
		pages: number;
		/** The URL of page `n`. */
		href: (n: number) => string;
		previous?: string;
		next?: string;
		class?: string;
	} = $props();
</script>

{#if pages > 1}
	<nav class="flex items-center justify-between font-mono text-xs {className}" aria-label="Pages">
		{#if page > 1}
			<a
				rel="nofollow"
				href={href(page - 1)}
				class="rounded border border-edge px-3 py-1.5 hover:text-bright">{previous}</a
			>
		{:else}
			<span></span>
		{/if}
		<span class="text-muted">Page {page} of {pages}</span>
		{#if page < pages}
			<a
				rel="nofollow"
				href={href(page + 1)}
				class="rounded border border-edge px-3 py-1.5 hover:text-bright">{next}</a
			>
		{:else}
			<span></span>
		{/if}
	</nav>
{/if}
