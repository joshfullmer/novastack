/**
 * `pnpm melee:links` — the operator's side of Melee Links: read the disputes and rule on them
 * (`docs/wayfinder/teams/tickets/07-*`: a contested name is decided by hand, on evidence only its real owner has).
 *
 * ```
 * pnpm melee:links disputes                        open reports: the name, who holds it, who reported, their note
 * pnpm melee:links dismiss <melee username>        the holder keeps it; the reports are closed
 * pnpm melee:links release <melee username>        nobody holds it any more; anyone may claim it
 * pnpm melee:links give <melee username> <novastack username>    move it to that account
 * ```
 * Local by default. `--remote` is production, and asks first for anything that writes; `--yes` skips the question.
 * The process, and what counts as evidence: `docs/runbooks/melee-link-disputes.md`.
 */
import { parseArgs } from 'node:util';
import { foldUsername } from '../src/lib/melee/links.ts';
import { rulingSql, type Ruling } from '../src/lib/server/db/melee-link-ruling.ts';
import { confirmRemote, runFile, select, targetName, type Target } from './lib/d1.ts';

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		remote: { type: 'boolean', default: false },
		yes: { type: 'boolean', default: false }
	},
	strict: true
});
const target: Target = { remote: values.remote };
const [command, name, account] = positionals;
const lit = (value: string) => `'${value.replaceAll("'", "''")}'`;

function disputes() {
	const rows = select(
		target,
		`SELECT d.username key, d.note, d.created_at at,
		        coalesce(r.username, r.name, '(deleted account)') reporter, r.email reporter_email,
		        coalesce(h.username, h.name, '(nobody)') holder, h.email holder_email,
		        l.display_username shown, l.claimed_at claimed,
		        (SELECT count(DISTINCT s.tournament_id) FROM standings s JOIN players p ON p.id = s.player_id
		          WHERE lower(p.username) = d.username) events
		 FROM melee_link_disputes d
		 LEFT JOIN user r ON r.id = d.reported_by
		 LEFT JOIN melee_links l ON l.username = d.username
		 LEFT JOIN user h ON h.id = l.user_id
		 WHERE d.resolved_at IS NULL ORDER BY d.created_at`
	);
	const day = (ms: unknown) => new Date(Number(ms)).toISOString().slice(0, 10);
	console.log(
		`${targetName(target)}: ${rows.length} open ${rows.length === 1 ? 'report' : 'reports'}`
	);
	for (const row of rows) {
		console.log(`\n  ${row.shown ?? row.key}   (${row.events} events held under it)`);
		console.log(
			`    held by      ${row.holder} <${row.holder_email ?? '-'}>   claimed ${row.claimed ? day(row.claimed) : '-'}`
		);
		console.log(
			`    reported by  ${row.reporter} <${row.reporter_email ?? '-'}>   on ${day(row.at)}`
		);
		if (row.note) console.log(`    note         “${row.note}”`);
	}
	if (rows.length > 0) console.log('\nHow to rule: docs/runbooks/melee-link-disputes.md');
}

async function rule(ruling: Ruling, summary: string) {
	const [link] = select(
		target,
		`SELECT username FROM melee_links WHERE username = ${lit(ruling.key)}`
	);
	if (!link && ruling.action !== 'release') {
		throw new Error(`Nobody holds "${ruling.key}" in the ${targetName(target)} database.`);
	}
	if (target.remote && !values.yes && !(await confirmRemote(summary))) {
		console.log('Not written.');
		return;
	}
	await runFile(target, rulingSql(ruling));
	console.log(`${summary}: done.`);
}

try {
	if (command === 'disputes') {
		disputes();
	} else if (name && (command === 'dismiss' || command === 'release')) {
		const key = foldUsername(name.trim());
		await rule({ action: command, key }, `${command} "${key}"`);
	} else if (name && account && command === 'give') {
		const key = foldUsername(name.trim());
		const [to] = select(
			target,
			`SELECT id FROM user WHERE lower(username) = lower(${lit(account)})`
		);
		if (!to)
			throw new Error(`No account called "${account}" in the ${targetName(target)} database.`);
		await rule({ action: 'give', key, toUserId: String(to.id) }, `give "${key}" to ${account}`);
	} else {
		console.error(
			'Usage: pnpm melee:links disputes | dismiss <name> | release <name> | give <name> <novastack username> [--remote] [--yes]'
		);
		process.exitCode = 2;
	}
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exitCode = 1;
}
