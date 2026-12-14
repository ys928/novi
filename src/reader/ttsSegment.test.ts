import { describe, expect, it } from 'vitest';
import { buildTxtUtterances, splitSentences } from './ttsSegment';

describe('splitSentences', () => {
	it('splits Chinese punctuation', () => {
		const parts = splitSentences('你好。世界！');
		expect(parts).toEqual(['你好。', '世界！']);
	});
});

describe('buildTxtUtterances', () => {
	it('starts from line offset', () => {
		const u = buildTxtUtterances(0, ['第一行。', '第二行。'], 1);
		expect(u.length).toBeGreaterThan(0);
		expect(u[0].text).toContain('第二行');
	});
});