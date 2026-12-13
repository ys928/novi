import { describe, expect, it } from 'vitest';
import {
	escapeHtml,
	highlightSegmentHtml,
	lineCharStarts,
	segmentHighlightRanges,
	txtLineIndexAtChar,
	type Highlight,
} from './highlights';

function hl(start: number, end: number, chapter = 0): Highlight {
	return { id: 'h', label: '', chapter, datetime: '', content: '', start_char: start, end_char: end };
}

describe('escapeHtml', () => {
	it('escapes &, <, > and quotes', () => {
		expect(escapeHtml('<a href="x">&')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;');
	});
});

describe('segmentHighlightRanges', () => {
	it('clips global ranges to the segment and shifts to local coords', () => {
		expect(segmentHighlightRanges(10, 20, [hl(5, 12)])).toEqual([{ start: 0, end: 2 }]);
		expect(segmentHighlightRanges(10, 20, [hl(15, 25)])).toEqual([{ start: 5, end: 10 }]);
		expect(segmentHighlightRanges(10, 20, [hl(0, 5)])).toEqual([]);
	});

	it('ignores ranges without char coordinates or with invalid span', () => {
		const open: Highlight = { id: 'h', label: '', chapter: 0, datetime: '', content: '' };
		expect(segmentHighlightRanges(0, 10, [open, hl(5, 5)])).toEqual([]);
	});

	it('merges overlapping ranges', () => {
		expect(segmentHighlightRanges(0, 100, [hl(0, 10), hl(5, 20)])).toEqual([{ start: 0, end: 20 }]);
	});
});

describe('highlightSegmentHtml', () => {
	it('escapes the whole text when there are no ranges', () => {
		expect(highlightSegmentHtml('<b>&', [])).toBe('&lt;b&gt;&amp;');
	});

	it('wraps hit ranges in <mark> and escapes the rest', () => {
		expect(highlightSegmentHtml('ab<cd', [{ start: 1, end: 3 }])).toBe(
			'a<mark class="xy-highlight">b&lt;</mark>cd',
		);
	});
});

describe('lineCharStarts / txtLineIndexAtChar', () => {
	it('accumulates line lengths without separators', () => {
		expect(lineCharStarts(['ab', 'cde'])).toEqual([0, 2]);
	});

	it('maps char offsets back to line indexes', () => {
		expect(txtLineIndexAtChar(['ab', 'cde'], 0)).toBe(0);
		expect(txtLineIndexAtChar(['ab', 'cde'], 2)).toBe(1);
		expect(txtLineIndexAtChar(['ab', 'cde'], 4)).toBe(1);
	});
});
