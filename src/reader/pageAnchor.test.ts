import { describe, expect, it } from 'vitest';
import type { ReaderPage } from './paginate';
import {
	anchorFromLineJump,
	chapterQueuesFromAnchor,
	findEpubPageByTopCfi,
	topAnchorFromPage,
	topAnchorsEqual,
} from './pageAnchor';

function page(blocks: ReaderPage['blocks']): ReaderPage {
	return { blocks, startLine: 0, endLine: 0, startChar: 0, endChar: 0, title: 'T' };
}

describe('chapterQueuesFromAnchor', () => {
	const lines = ['aa', 'bb', 'cc'];

	it('a title anchor starts a fresh page containing the whole chapter', () => {
		const { before, from } = chapterQueuesFromAnchor('T', lines, { kind: 'title' });
		expect(before).toEqual([]);
		expect(from).toHaveLength(4);
		expect(from[0]).toMatchObject({ kind: 'title', text: 'T' });
	});

	it('a line anchor splits the anchor line into head (before) and tail (from)', () => {
		const { before, from } = chapterQueuesFromAnchor('T', lines, { kind: 'line', lineIndex: 1, offsetInLine: 1 });
		expect(before.map((b) => b.text)).toEqual(['T', 'aa', 'b']);
		expect(from.map((b) => b.text)).toEqual(['b', 'cc']);
		expect(from[0].continued).toBe(true);
	});
});

describe('topAnchorFromPage / topAnchorsEqual', () => {
	it('a title block wins over following lines', () => {
		const p = page([
			{ kind: 'title', text: 'T', lineIndex: -1, continued: false },
			{ kind: 'line', text: 'aa', lineIndex: 0, continued: false },
		]);
		expect(topAnchorFromPage(p, ['aa'])).toEqual({ kind: 'title' });
	});

	it('a continued block maps its offset onto the full line coordinate', () => {
		const p = page([{ kind: 'line', text: 'b', lineIndex: 1, continued: true }]);
		expect(topAnchorFromPage(p, ['aa', 'bbcc'])).toEqual({ kind: 'line', lineIndex: 1, offsetInLine: 3 });
	});

	it('equality requires same kind and coordinates', () => {
		expect(topAnchorsEqual({ kind: 'title' }, { kind: 'title' })).toBe(true);
		expect(topAnchorsEqual(anchorFromLineJump(2), { kind: 'line', lineIndex: 2, offsetInLine: 0 })).toBe(true);
		expect(topAnchorsEqual(anchorFromLineJump(2), { kind: 'line', lineIndex: 2, offsetInLine: 1 })).toBe(false);
		expect(topAnchorsEqual(anchorFromLineJump(2), { kind: 'title' })).toBe(false);
		expect(topAnchorsEqual(null, { kind: 'title' })).toBe(false);
	});
});

describe('findEpubPageByTopCfi', () => {
	const cfis = ['epubcfi(/6/2!/4:0)', 'epubcfi(/6/2!/8:0)'];

	it('prefers an exact page-top match', () => {
		expect(findEpubPageByTopCfi(cfis, 'epubcfi(/6/2!/8:0)')).toBe(1);
	});

	it('falls back to the last page not later than the target', () => {
		expect(findEpubPageByTopCfi(cfis, 'epubcfi(/6/2!/9:0)')).toBe(1);
		expect(findEpubPageByTopCfi(cfis, 'epubcfi(/6/2!/5:0)')).toBe(0);
	});

	it('returns page 0 for an empty target', () => {
		expect(findEpubPageByTopCfi(cfis, '')).toBe(0);
	});
});
