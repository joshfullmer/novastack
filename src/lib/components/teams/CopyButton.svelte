<script lang="ts">
	/** Copies `text` to the clipboard and says so for a moment. Needs JavaScript; the text is always on the
	 * page beside it to select by hand, which is why nothing depends on this working. */
	let { text, label = 'Copy' }: { text: string; label?: string } = $props();
	let copied = $state(false);

	async function copy() {
		try {
			await navigator.clipboard.writeText(text);
		} catch {
			return;
		}
		copied = true;
		setTimeout(() => (copied = false), 1500);
	}
</script>

<button
	type="button"
	onclick={copy}
	class="rounded-md border border-edge px-2.5 py-1 text-xs font-medium text-muted transition-colors
		hover:border-neon-dim hover:text-bright"
	aria-live="polite">{copied ? 'Copied' : label}</button
>
