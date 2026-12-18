/**
 * `pnpm brand` — regenerates `brand/`: the logo as SVG and transparent PNG, in three lockups and
 * two colour variants, for sharing outside the repo (video editors, press, partners).
 *
 * ```
 * mark geometry  (same numbers as src/lib/components/Mark.svelte)
 * wordmark       Inter SemiBold, outlined to paths with opentype.js, so the SVGs carry no font
 *   → brand/svg/*.svg
 *   → brand/png/*.png   (rasterised by Chromium, transparent, 2048px on the long edge)
 * ```
 *
 * The wordmark is Inter because that is the site's declared `--font-sans`; Inter is never actually
 * loaded as a web font, so `src/lib/assets/og-icon.png` (a screenshot of the site) rendered in the
 * system font instead. See `brand/README.md`.
 *
 * Colours are the `layout.css` tokens. `on-light` darkens the accent (`neon-dim`) because the neon
 * cyan has poor contrast on white.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import opentype from 'opentype.js';
import { chromium } from 'playwright';

const OUT_DIR = path.join(import.meta.dirname, '../brand');
const FONT_PATH = path.join(
	import.meta.dirname,
	'../node_modules/@fontsource/inter/files/inter-latin-600-normal.woff'
);
/** Matches `tracking-tight` in Nav.svelte. */
const LETTER_SPACING_EM = -0.025;
const PNG_LONG_EDGE = 2048;

/** OKLCH → sRGB hex. Enough for the handful of tokens below; not a general colour library. */
function oklchToHex(l: number, c: number, h: number): string {
	const a = c * Math.cos((h * Math.PI) / 180);
	const b = c * Math.sin((h * Math.PI) / 180);
	const l3 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m3 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s3 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
	const linear = [
		4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
		-1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
		-0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3
	];
	const channels = linear.map((value) => {
		const gamma = value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
		return Math.round(Math.min(1, Math.max(0, gamma)) * 255)
			.toString(16)
			.padStart(2, '0');
	});
	return `#${channels.join('')}`;
}

interface Theme {
	/** The mark's stroke and "stack". */
	accent: string;
	/** "nova". */
	text: string;
}

const THEMES = {
	'on-dark': { accent: oklchToHex(0.78, 0.17, 195), text: oklchToHex(0.97, 0.005, 275) },
	'on-light': { accent: oklchToHex(0.52, 0.11, 195), text: oklchToHex(0.14, 0.012, 275) }
} satisfies Record<string, Theme>;

const LOCKUPS = ['mark', 'stacked', 'horizontal'] as const;
type Lockup = (typeof LOCKUPS)[number];

/** Cell origins along one axis of the 3×3 grid, in the mark's 32-unit box (see Mark.svelte). */
const CELL_ORIGINS = [-10.85, -2.88, 5.08];

const round = (n: number) => Math.round(n * 100) / 100;

function markGroup(accent: string): string {
	const cells = CELL_ORIGINS.flatMap((y) =>
		CELL_ORIGINS.map((x) => `<rect x="${x}" y="${y}" width="5.77" height="5.77" rx="0.4"/>`)
	);
	return `<g transform="translate(16 16) rotate(45)" fill="none" stroke="${accent}" stroke-width="1.3" stroke-linejoin="round">${cells.join('')}</g>`;
}

interface Wordmark {
	nova: string;
	stack: string;
	/** Ink bounds, relative to the baseline origin. `top` is negative: above the baseline. */
	left: number;
	right: number;
	top: number;
	bottom: number;
}

function wordmark(font: opentype.Font, fontSize: number): Wordmark {
	const options = { kerning: true, letterSpacing: LETTER_SPACING_EM };
	const novaWidth = font.getAdvanceWidth('nova', fontSize, options);
	const nova = font.getPath('nova', 0, 0, fontSize, options);
	const stack = font.getPath('stack', novaWidth, 0, fontSize, options);
	const a = nova.getBoundingBox();
	const b = stack.getBoundingBox();
	return {
		nova: nova.toPathData(2),
		stack: stack.toPathData(2),
		left: Math.min(a.x1, b.x1),
		right: Math.max(a.x2, b.x2),
		top: Math.min(a.y1, b.y1),
		bottom: Math.max(a.y2, b.y2)
	};
}

function wordmarkGroup(wm: Wordmark, theme: Theme, x: number, y: number): string {
	return `<g transform="translate(${round(x)} ${round(y)})"><path fill="${theme.text}" d="${wm.nova}"/><path fill="${theme.accent}" d="${wm.stack}"/></g>`;
}

function svg(width: number, height: number, body: string): string {
	const w = round(width);
	const h = round(height);
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="novastack">\n<title>novastack</title>\n${body}\n</svg>\n`;
}

function render(font: opentype.Font, lockup: Lockup, theme: Theme): string {
	if (lockup === 'mark') return svg(32, 32, markGroup(theme.accent));

	if (lockup === 'stacked') {
		const markSize = 240;
		const gap = 56;
		const wm = wordmark(font, 110);
		const wmWidth = wm.right - wm.left;
		const width = Math.max(markSize, wmWidth);
		const height = markSize + gap + (wm.bottom - wm.top);
		return svg(
			width,
			height,
			`<g transform="translate(${round((width - markSize) / 2)} 0) scale(${markSize / 32})">${markGroup(theme.accent)}</g>\n` +
				wordmarkGroup(wm, theme, (width - wmWidth) / 2 - wm.left, markSize + gap - wm.top)
		);
	}

	const markSize = 120;
	const gap = 36;
	const wm = wordmark(font, 96);
	const wmHeight = wm.bottom - wm.top;
	return svg(
		markSize + gap + (wm.right - wm.left),
		markSize,
		`<g transform="scale(${markSize / 32})">${markGroup(theme.accent)}</g>\n` +
			wordmarkGroup(wm, theme, markSize + gap - wm.left, (markSize - wmHeight) / 2 - wm.top)
	);
}

const fontFile = await readFile(FONT_PATH);
const font = opentype.parse(
	fontFile.buffer.slice(fontFile.byteOffset, fontFile.byteOffset + fontFile.byteLength)
);
await mkdir(path.join(OUT_DIR, 'svg'), { recursive: true });
await mkdir(path.join(OUT_DIR, 'png'), { recursive: true });

const browser = await chromium.launch();
try {
	const page = await browser.newPage();
	for (const lockup of LOCKUPS) {
		for (const [variant, theme] of Object.entries(THEMES)) {
			const name = `novastack-${lockup}-${variant}`;
			const markup = render(font, lockup, theme);
			await writeFile(path.join(OUT_DIR, 'svg', `${name}.svg`), markup);

			const viewBox = markup.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
			if (!viewBox) throw new Error(`${name}: no viewBox in generated SVG`);
			const scale = PNG_LONG_EDGE / Math.max(Number(viewBox[1]), Number(viewBox[2]));
			const width = Math.round(Number(viewBox[1]) * scale);
			const height = Math.round(Number(viewBox[2]) * scale);
			await page.setViewportSize({ width, height });
			await page.setContent(
				`<body style="margin:0;background:transparent"><img src="data:image/svg+xml;base64,${Buffer.from(markup).toString('base64')}" width="${width}" height="${height}" style="display:block"></body>`
			);
			await page.screenshot({
				path: path.join(OUT_DIR, 'png', `${name}.png`),
				omitBackground: true
			});
			console.log(name);
		}
	}
} finally {
	await browser.close();
}
