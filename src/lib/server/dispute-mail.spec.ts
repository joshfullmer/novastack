import { describe, expect, it, vi } from 'vitest';
import { disputeEmail, notifyDispute } from './dispute-mail.js';

const report = { username: 'kapi', reporter: 'bo', holder: 'ana', note: 'that is me' };

describe('disputeEmail', () => {
	it('names the username, both accounts and the note', () => {
		const { subject, html } = disputeEmail(report);
		expect(subject).toContain('kapi');
		expect(html).toContain('bo');
		expect(html).toContain('ana');
		expect(html).toContain('that is me');
	});

	it('escapes what a person typed, so a note cannot inject markup', () => {
		const { html } = disputeEmail({
			...report,
			reporter: '<b>x</b>',
			note: '<script>alert("hi")</script>'
		});
		expect(html).not.toContain('<script>');
		expect(html).not.toContain('<b>x</b>');
		expect(html).toContain('&lt;script&gt;');
	});

	it('copes with no note and no holder', () => {
		const { html } = disputeEmail({ ...report, note: null, holder: null });
		expect(html).not.toContain('Their note');
		expect(html).toContain('Nobody holds it now');
	});
});

describe('notifyDispute', () => {
	it('sends nothing when no operator address is set', async () => {
		const send = vi.fn();
		await notifyDispute(undefined, report, send);
		expect(send).not.toHaveBeenCalled();
	});

	it('sends to the operator', async () => {
		const send = vi.fn().mockResolvedValue(undefined);
		await notifyDispute('op@example.test', report, send);
		expect(send).toHaveBeenCalledWith(
			'op@example.test',
			expect.stringContaining('kapi'),
			expect.any(String)
		);
	});

	it('swallows a failed send: the dispute is already recorded', async () => {
		const send = vi.fn().mockRejectedValue(new Error('resend down'));
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await expect(notifyDispute('op@example.test', report, send)).resolves.toBeUndefined();
	});
});
