import { describe, expect, it } from 'vitest';
import { cfi_from_steps, cfi_inner_compare, spine_idx_from_cfi } from './cfi';

describe('cfi_from_steps / spine_idx_from_cfi', () => {
	it('roundtrips spine index (even step = 2*(idx+1))', () => {
		expect(spine_idx_from_cfi(cfi_from_steps(0, '4:0'))).toBe(0);
		expect(spine_idx_from_cfi(cfi_from_steps(7, '4/2:3'))).toBe(7);
	});

	it('returns null for malformed or odd-step cfi', () => {
		expect(spine_idx_from_cfi('')).toBe(null);
		expect(spine_idx_from_cfi('epubcfi(/6/x!/4:0)')).toBe(null);
		expect(spine_idx_from_cfi('epubcfi(/6/3!/4:0)')).toBe(null);
	});
});

describe('cfi_inner_compare', () => {
	it('compares steps numerically, not lexicographically', () => {
		const later = 'epubcfi(/6/2!/12/2:0)';
		const earlier = 'epubcfi(/6/2!/4/2:0)';
		expect(cfi_inner_compare(later, earlier)).toBe(1);
		expect(cfi_inner_compare(earlier, later)).toBe(-1);
	});

	it('treats a path prefix as earlier', () => {
		expect(cfi_inner_compare('epubcfi(/6/2!/4', 'epubcfi(/6/2!/4/2:0)')).toBe(-1);
	});

	it('compares offsets within the same step', () => {
		expect(cfi_inner_compare('epubcfi(/6/2!/4:5)', 'epubcfi(/6/2!/4:9)')).toBe(-1);
		expect(cfi_inner_compare('epubcfi(/6/2!/4:9)', 'epubcfi(/6/2!/4:9)')).toBe(0);
	});
});
