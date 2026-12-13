import { describe, expect, it } from 'vitest';
import { leadingWhitespaceCount, stripCountFor } from './indent';

describe('leadingWhitespaceCount', () => {
	it('counts half-width spaces, tabs and full-width spaces', () => {
		expect(leadingWhitespaceCount('  abc')).toBe(2);
		expect(leadingWhitespaceCount('\t\u3000abc')).toBe(2);
	});

	it('returns 0 for lines without leading whitespace', () => {
		expect(leadingWhitespaceCount('abc')).toBe(0);
		expect(leadingWhitespaceCount('')).toBe(0);
	});
});

describe('stripCountFor', () => {
	it('never strips for non-negative indent (CSS text-indent handles it)', () => {
		expect(stripCountFor('  ab', 0)).toBe(0);
		expect(stripCountFor('  ab', 4)).toBe(0);
	});

	it('strips up to -indent leading whitespace chars for negative indent', () => {
		expect(stripCountFor('    ab', -2)).toBe(2);
		expect(stripCountFor('  ab', -5)).toBe(2);
		expect(stripCountFor('ab', -3)).toBe(0);
	});
});
