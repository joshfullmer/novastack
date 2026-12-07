/**
 * The note to the operator when someone contests a Melee Link (ticket 07: contests are ruled on by hand). Pure
 * apart from the sender it is given, so it is tested without Resend.
 *
 * **Best effort**: a mail that fails to send must never fail the dispute, which is already recorded. The note is
 * the reporter's words, so it is escaped before it goes into HTML.
 */
const escape = (text: string) =>
	text
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');

export type DisputeReport = {
	username: string;
	reporter: string;
	holder: string | null;
	note: string | null;
};

export function disputeEmail(report: DisputeReport) {
	return {
		subject: `Melee username disputed: ${report.username}`,
		html: [
			`<p><strong>${escape(report.reporter)}</strong> says the Melee username <strong>${escape(report.username)}</strong> is theirs.`,
			report.holder
				? ` It is linked to <strong>${escape(report.holder)}</strong>.</p>`
				: ' Nobody holds it now.</p>',
			report.note ? `<p>Their note: ${escape(report.note)}</p>` : '',
			'<p>Rule on it with <code>pnpm melee:links disputes --remote</code>.</p>'
		].join('')
	};
}

export async function notifyDispute(
	to: string | undefined,
	report: DisputeReport,
	send: (to: string, subject: string, html: string) => Promise<void>
) {
	if (!to) return;
	const { subject, html } = disputeEmail(report);
	try {
		await send(to, subject, html);
	} catch (error) {
		console.error('Melee dispute mail failed', error);
	}
}
