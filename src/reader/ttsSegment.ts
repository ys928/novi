export type TtsUtterance = {
	id: string;
	text: string;
	chapter: number;
	/** TXT：起始行号，用于高亮与滚动 */
	line?: number;
};

const SENTENCE_END = /([。！？!?…]+["'」』】)]?|\n+)/g;

/** 将一段正文切成适合朗读的句子队列 */
export function splitSentences(text: string): string[] {
	const t = text.replace(/\r\n/g, '\n').trim();
	if (!t) return [];
	const out: string[] = [];
	let last = 0;
	for (const m of t.matchAll(SENTENCE_END)) {
		const end = (m.index ?? 0) + m[0].length;
		const chunk = t.slice(last, end).replace(/\s+/g, ' ').trim();
		if (chunk) out.push(chunk);
		last = end;
	}
	const tail = t.slice(last).replace(/\s+/g, ' ').trim();
	if (tail) out.push(tail);
	return out;
}

export function buildTxtUtterances(
	chapter: number,
	lines: string[],
	startLine: number,
): TtsUtterance[] {
	const joined = lines
		.slice(Math.max(0, startLine))
		.join('\n')
		.trim();
	const sentences = splitSentences(joined);
	let line = Math.max(0, startLine);
	return sentences.map((text, i) => {
		const u: TtsUtterance = {
			id: `txt-${chapter}-${line}-${i}`,
			text,
			chapter,
			line,
		};
		// 粗略：句内换行则行号前移（正文一行一句的常见情况）
		const nl = (text.match(/\n/g) ?? []).length;
		line += nl;
		return u;
	});
}

export function buildPlainUtterances(chapter: number, plain: string): TtsUtterance[] {
	return splitSentences(plain).map((text, i) => ({
		id: `plain-${chapter}-${i}`,
		text,
		chapter,
	}));
}