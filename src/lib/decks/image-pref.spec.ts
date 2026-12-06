import { describe, expect, it } from 'vitest';
import { DEFAULT_DECK_IMAGE_PREF, parseDeckImagePref } from './image-pref.js';

describe('parseDeckImagePref', () => {
	it('defaults when nothing is stored', () => {
		expect(parseDeckImagePref(null)).toEqual(DEFAULT_DECK_IMAGE_PREF);
	});

	it('round-trips a stored choice', () => {
		const stored = JSON.stringify({ layout: 'list', showStats: false });
		expect(parseDeckImagePref(stored)).toEqual({ layout: 'list', showStats: false });
	});

	it('defaults on malformed or non-object JSON', () => {
		for (const raw of ['{nope', 'null', '"list"', '3']) {
			expect(parseDeckImagePref(raw)).toEqual(DEFAULT_DECK_IMAGE_PREF);
		}
	});

	it('repairs each field independently', () => {
		expect(parseDeckImagePref(JSON.stringify({ layout: 'mosaic', showStats: false }))).toEqual({
			layout: 'spread',
			showStats: false
		});
		expect(parseDeckImagePref(JSON.stringify({ layout: 'list', showStats: 'yes' }))).toEqual({
			layout: 'list',
			showStats: true
		});
	});
});
