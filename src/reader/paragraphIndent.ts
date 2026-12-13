/** 行首空白（含全角空格、制表符等） */
const NATIVE_INDENT_HEAD = /^[\t \u00A0\u2000-\u200B\u202F\u205F\u3000\uFEFF]+/;

/**
 * 原文段落是否已在行首做了缩进（常见于 TXT 用「　　」或空格开头）。
 * 为 true 时不应再叠加 CSS text-indent。
 */
export function paragraphHasNativeIndent(line: string): boolean {
	const m = line.match(NATIVE_INDENT_HEAD);
	if (!m) return false;
	const head = m[0];
	if (head.includes('\u3000') || head.includes('\t')) return true;
	return head.length >= 2;
}

export function blockUsesNativeIndent(
	block: { kind: string; continued: boolean; lineIndex: number; text: string },
	lines: string[],
): boolean {
	if (block.kind !== 'line' || block.continued) return false;
	const source = lines[block.lineIndex] ?? block.text;
	return paragraphHasNativeIndent(source);
}