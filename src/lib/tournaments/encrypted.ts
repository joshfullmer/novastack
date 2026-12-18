/**
 * Who took home each Encrypted Legend, event by event. Hand-curated from WeirdCo's own roundups: the award order
 * is a priority ranking players submit on Melee, which no ingested data carries, so it can't be derived (and a
 * wrong "who got it" is worse than none).
 *
 * Keyed by Melee's tournament id. Each award is the Standing's `rank` and the Printing's `key`, in the order
 * they were handed out. A player is named from our own Standings by that rank, so a roundup's spelling of a name
 * (a real name for a handle) never reaches the page.
 *
 * Source: https://cyberpunktcg.com/blog/chicago-el-winners (2026-12-18)
 */
import { dataset } from '../cards/index.ts';
import type { Card, Printing } from '../cards/schema.ts';

export type EncryptedAward = { rank: number; printing: string };

const EOR01 = (n: number) => `EOR01-WNC-${String(n).padStart(3, '0')}`;

export const ENCRYPTED_LEGENDS: Readonly<Record<number, readonly EncryptedAward[]>> = {
	// Edgerunner Open Regional Chicago, main event
	465376: [
		{ rank: 1, printing: EOR01(48) }, // Alt Cunningham: Soulkiller Architect
		{ rank: 2, printing: EOR01(53) }, // V: Corporate Exile
		{ rank: 3, printing: EOR01(43) }, // Hanako Arasaka: Daughter of the Emperor
		{ rank: 4, printing: EOR01(44) }, // Jackie Welles: Mama's Favorite
		{ rank: 5, printing: EOR01(30) }, // Dexter DeShawn: Off the Grid
		{ rank: 6, printing: EOR01(50) }, // Jackie Welles: Pour One Out For Me
		{ rank: 7, printing: EOR01(33) }, // V: Streetkid
		{ rank: 8, printing: EOR01(46) }, // Panam Palmer: Nomad Cavalry
		{ rank: 9, printing: EOR01(45) }, // Padre: Man of the Cross
		{ rank: 11, printing: EOR01(37) }, // Muamar Reyes: El Capitán
		{ rank: 12, printing: EOR01(41) }, // Goro Takemura: Hands Unclean
		{ rank: 14, printing: EOR01(38) }, // River Ward: Detective on the Hunt
		{ rank: 20, printing: EOR01(29) }, // Adam Smasher: Ender of Legends
		{ rank: 28, printing: EOR01(40) }, // Viktor Vektor: Sit Down and Relax
		{ rank: 30, printing: EOR01(52) }, // Sasha Yakovleva: Won't Let You Down
		{ rank: 33, printing: EOR01(47) }, // Saburo Arasaka: Stubborn Patriarch
		{ rank: 36, printing: EOR01(39) }, // Rogue Amendiares: Preem Solo
		{ rank: 44, printing: EOR01(31) }, // Johnny Silverhand: Rocking Renegade
		{ rank: 73, printing: EOR01(54) }, // Wakako Okada: Peace and Harmony
		{ rank: 75, printing: EOR01(42) }, // Goro Takemura: Vengeful Bodyguard
		{ rank: 105, printing: EOR01(51) }, // Judy Álvarez: Braindance Maestro
		{ rank: 119, printing: EOR01(35) }, // Dum Dum: Maelstrom Triggerman
		{ rank: 122, printing: EOR01(36) }, // Kerry Eurodyne: Axe, Attitude, Audience
		{ rank: 132, printing: EOR01(34) }, // Yorinobu Arasaka: Embracing Destruction
		{ rank: 143, printing: EOR01(49) }, // Evelyn Parker: Beautiful Enigma
		{ rank: 152, printing: EOR01(32) } // Royce: Psycho on the Edge
	]
};

/** Whether we know who took home an event's Encrypted Legends. */
export const hasEncryptedLegends = (eventId: number) => eventId in ENCRYPTED_LEGENDS;

const byKey = new Map(
	dataset.cards.flatMap((card) =>
		card.printings.map((printing) => [printing.key, { card, printing }] as const)
	)
);

/** The Card and Printing a key names, or undefined for a key the dataset doesn't have. */
export const printingByKey = (key: string): { card: Card; printing: Printing } | undefined =>
	byKey.get(key);

/** The Legend (its slug) and Printing (its key) a Standing took home as an Encrypted Legend, if it did. */
export function encryptedAt(
	eventId: number,
	rank: number
): { slug: string; printing: string } | undefined {
	const award = ENCRYPTED_LEGENDS[eventId]?.find((one) => one.rank === rank);
	const found = award && printingByKey(award.printing);
	return found && { slug: found.card.slug, printing: found.printing.key };
}
