import { describe, expect, it } from 'vitest';
import { safeReturnTo, signInHref } from './return-to.js';

describe('safeReturnTo', () => {
	it('keeps a path and its query', () => {
		expect(safeReturnTo('/teams/join/k7m2qx9v4t')).toBe('/teams/join/k7m2qx9v4t');
		expect(safeReturnTo('/decks?folder=a%20b')).toBe('/decks?folder=a%20b');
	});

	it.each([
		['//evil.example', 'protocol-relative'],
		['/\\evil.example', 'a backslash, which browsers read as a slash'],
		['\\\\evil.example', 'backslashes only'],
		['/\t/evil.example', 'a tab the parser strips'],
		['https://evil.example/x', 'absolute'],
		['javascript:alert(1)', 'a script URL'],
		['teams', 'relative'],
		['', 'empty']
	])('refuses %j (%s)', (value) => {
		expect(safeReturnTo(value)).toBeNull();
	});

	it('refuses anything that is not a string', () => {
		expect(safeReturnTo(null)).toBeNull();
		expect(safeReturnTo(undefined)).toBeNull();
		expect(safeReturnTo(['/a'])).toBeNull();
	});
});

describe('signInHref', () => {
	it('carries a good next, encoded', () => {
		expect(signInHref('/teams/join/abc?x=1')).toBe(
			'/auth/login?next=%2Fteams%2Fjoin%2Fabc%3Fx%3D1'
		);
		expect(signInHref('/teams/join/abc', '/auth/register')).toBe(
			'/auth/register?next=%2Fteams%2Fjoin%2Fabc'
		);
	});

	it('drops a bad one and a missing one', () => {
		expect(signInHref('//evil.example')).toBe('/auth/login');
		expect(signInHref(null)).toBe('/auth/login');
	});
});
