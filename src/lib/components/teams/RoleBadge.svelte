<script lang="ts">
	import { cn } from '#lib/cn.js';
	import { ROLE_LABEL, type TeamRole } from '#lib/teams/roles.js';

	let { role, class: className }: { role: TeamRole; class?: string } = $props();
</script>

<span
	class={cn(
		'inline-block rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
		role === 'owner' && 'border-neon-dim text-neon',
		role === 'competitor' && 'border-edge text-body',
		role === 'viewer' && 'border-edge text-muted',
		className
	)}>{ROLE_LABEL[role]}</span
>
