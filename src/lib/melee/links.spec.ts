import { describe, expect, it } from 'vitest';
import { cleanMeleeUsername, foldUsername, MELEE_USERNAME_MAX } from './links.js';

describe('cleanMeleeUsername', () => {
	it('trims, keeps what was typed for display, and folds the key', () => {
		expect(cleanMeleeUsername('  NOVA_edu ')).toEqual({
			ok: true,
			display: 'NOVA_edu',
			key: 'nova_edu'
		});
	});

	it('accepts names with dots, dashes, spaces inside and non-ASCII letters', () => {
		for (const name of ['a.b', 'a-b', 'Mr Fox', 'Zoë', '日本語']) {
			expect(cleanMeleeUsername(name).ok).toBe(true);
		}
	});

	it.each([
		{ value: undefined, why: 'not a string' },
		{ value: null, why: 'null' },
		{ value: 42, why: 'a number' },
		{ value: '', why: 'empty' },
		{ value: '   ', why: 'blank' },
		{ value: 'a\nb', why: 'a line break' },
		{ value: 'a\u0000b', why: 'a control character' },
		{ value: '__placeholder__', why: 'Melee’s placeholder' },
		{ value: '__PlaceHolder__', why: 'the placeholder in any case' },
		{ value: 'x'.repeat(MELEE_USERNAME_MAX + 1), why: 'too long' }
	])('refuses $why', ({ value }) => {
		expect(cleanMeleeUsername(value).ok).toBe(false);
	});

	it('counts characters, not UTF-16 units', () => {
		expect(cleanMeleeUsername('😀'.repeat(MELEE_USERNAME_MAX)).ok).toBe(true);
		expect(cleanMeleeUsername('😀'.repeat(MELEE_USERNAME_MAX + 1)).ok).toBe(false);
	});
});

describe('foldUsername', () => {
	it('folds ASCII letters only, as SQLite lower() does, so a key always matches what the database folds', () => {
		expect(foldUsername('ÉCOLE_Ab')).toBe('École_ab');
	});
});
