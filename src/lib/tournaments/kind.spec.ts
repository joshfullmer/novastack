import { describe, expect, it } from 'vitest';
import {
	EVENT_KINDS,
	eventKind,
	formatKinds,
	kindsAtLeast,
	kindsSummary,
	parseKinds,
	toggleKind
} from './kind.ts';

describe('eventKind', () => {
	it.each([
		'The Hungry Dragon, Cyberpunk TCG: Night City Showdown',
		'Night City Showdown - DECKS AND DICE',
		'Night City Showdown Presented by Eternal Universe Games',
		'HoloDex CBPK Welcome To Night City Showdown',
		'Cyberpunk TCG Night City Showdown @ Nexus'
	])('calls the real event name "%s" a Showdown', (name) => {
		expect(eventKind(name)).toBe('Showdown');
	});

	// These names are invented to exercise each rule: none has been seen in real data yet.
	it.each([
		['Cyberpunk TCG West Regional Championship', 'Regional'],
		['Night City Regionals 2027', 'Regional'],
		['EOR Chicago - Major Leagues Badge (Main Event Entry)', 'Regional'],
		['EOR Chicago Main Event - Late Decklists', 'Regional'],
		['Edgerunner Open Chicago - Main Event', 'Regional'],
		['Cyberpunk TCG Prerelease', 'Prerelease'],
		['Pre-Release Weekend @ Nexus', 'Prerelease'],
		['Edgerunners pre release event', 'Prerelease'],
		['Friday Night Brawl', 'Brawl'],
		['Monthly Brawls', 'Brawl']
	] as const)('synthetic: "%s" is a %s', (name, kind) => {
		expect(eventKind(name)).toBe(kind);
	});

	it('is case-insensitive', () => {
		expect(eventKind('night city SHOWDOWN')).toBe('Showdown');
		expect(eventKind('REGIONAL CHAMPIONSHIP')).toBe('Regional');
	});

	it('tries the bigger event first when a name says two things', () => {
		expect(eventKind('Night City Showdown Regional Qualifier')).toBe('Regional');
		expect(eventKind('Prerelease Brawl')).toBe('Prerelease');
		expect(eventKind('Brawl Showdown')).toBe('Brawl');
	});

	it('matches whole words, not parts of other words', () => {
		expect(eventKind('Brawlers Club Night')).toBe('Other');
		expect(eventKind('Regionality Studies')).toBe('Other');
	});

	it('takes the EOR main event as the Regional, and every other event under that banner as a side event', () => {
		for (const name of [
			'EOR Chicago - Goro Takemura Open (1/4)',
			'EOR Chicago - Afterlife Mixer Sealed (2/4)',
			'EOR Chicago - Nova Win-A-Box (3/3)',
			'EOR Chicago - 3v3 Chooms Teams (1/2)',
			'EOR Chicago - STREETKID Badge (Attendee Entry)',
			'Edgerunner Open Chicago - Flatlined Revival (1/2)'
		]) {
			expect(eventKind(name), name).toBe('Regional Side Event');
		}
	});

	it('leaves another organizer’s "Main Event" and look-alikes alone', () => {
		for (const name of [
			'Main Event at the Game Shop',
			'Major Leagues Hobby Night',
			'EOREO Main Event'
		]) {
			expect(eventKind(name), name).toBe('Other');
		}
	});

	it('does not let a Brawl or Showdown in the name pull a side event out of its weekend', () => {
		expect(eventKind('EOR Chicago - Side Brawl')).toBe('Regional Side Event');
	});

	it('is Other for a name no rule matches, rather than a guess', () => {
		expect(eventKind('Friday Night Cyberpunk')).toBe('Other');
		expect(eventKind('')).toBe('Other');
	});

	it('only ever returns a declared kind, and declares them in the owner’s order', () => {
		expect(EVENT_KINDS).toEqual([
			'Regional',
			'Regional Side Event',
			'Showdown',
			'Brawl',
			'Prerelease',
			'Other'
		]);
		for (const name of ['Showdown', 'Regional', 'EOR Chicago - x', 'Brawl', 'Prerelease', 'x']) {
			expect(EVENT_KINDS).toContain(eventKind(name));
		}
	});
});

describe('choosing several kinds', () => {
	it('reads a list once each, most significant first, dropping what it does not know', () => {
		expect(parseKinds('Showdown,Regional')).toEqual(['Regional', 'Showdown']);
		expect(parseKinds(['Brawl', 'Brawl,Other'])).toEqual(['Brawl', 'Other']);
		expect(parseKinds('regional,,Nope')).toEqual([]);
		expect(parseKinds(null)).toEqual([]);
		expect(parseKinds([])).toEqual([]);
	});

	it('writes them back as the one URL for that choice, or nothing for "any"', () => {
		expect(formatKinds(['Showdown', 'Regional'])).toBe('Regional,Showdown');
		expect(formatKinds([])).toBeNull();
		expect(parseKinds(formatKinds(['Other', 'Brawl']))).toEqual(['Brawl', 'Other']);
	});

	it('switches one kind at a time', () => {
		expect(toggleKind([], 'Showdown')).toEqual(['Showdown']);
		expect(toggleKind(['Showdown'], 'Regional')).toEqual(['Regional', 'Showdown']);
		expect(toggleKind(['Regional', 'Showdown'], 'Regional')).toEqual(['Showdown']);
		expect(toggleKind(['Showdown'], 'Showdown')).toEqual([]);
	});

	it('names "this one and bigger" for a quick choice', () => {
		expect(kindsAtLeast('Showdown')).toEqual(['Regional', 'Regional Side Event', 'Showdown']);
		expect(kindsAtLeast('Regional')).toEqual(['Regional']);
		expect(kindsAtLeast('Other')).toEqual([...EVENT_KINDS]);
	});
});

describe('kindsSummary', () => {
	it('says what is chosen on the closed control', () => {
		expect(kindsSummary([])).toBe('All kinds');
		expect(kindsSummary(['Showdown'])).toBe('Showdown');
		expect(kindsSummary(['Regional', 'Showdown'])).toBe('Regional, Showdown');
		expect(kindsSummary(['Regional', 'Showdown', 'Brawl'])).toBe('3 kinds');
	});
});
