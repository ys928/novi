/** 行首空白字符（半角/全角空格、制表符、NBSP、零宽字符等） */
const LEADING_WS_RE = /^[\t \u00A0\u2000-\u200B\u202F\u205F\u3000\uFEFF]+/;

/** 行首空白字符数 */
export function leadingWhitespaceCount(line: string): number {
	const m = line.match(LEADING_WS_RE);
	return m ? m[0].length : 0;
}

/**
 * 按用户缩进设置计算某行应剥离的行首空白字符数。
 * 缩进语义（字符数）：
 * - indent > 0：在原文之上额外缩进（走 CSS text-indent），不剥离 → 0
 * - indent = 0：完全按原文显示 → 0
 * - indent < 0：自动移除行首相应数量的空格 / Tab 等空白字符
 */
export function stripCountFor(line: string, indent: number): number {
	if (indent >= 0) return 0;
	return Math.min(leadingWhitespaceCount(line), -indent);
}
