// @vitest-environment jsdom
// build_cfi / resolve_cfi 需要 DOM，用 jsdom 验证生成与解析的往返一致性。
// 这里重点回归一个历史 bug：生成的 CFI 以 `)` 收尾，步进解析必须容忍它，
// 否则 resolve_cfi 恒为 null（续读/高亮/锚点全部静默失效）。
import { describe, expect, it } from 'vitest';
import { build_cfi, cfi_inner_compare, resolve_cfi } from './cfi';

function chapterRoot(): { root: HTMLElement; p1: Text; p2: Text } {
	const root = document.createElement('div');
	root.innerHTML = '<p>hello</p><p>world</p>';
	return {
		root,
		p1: root.querySelector('p')!.firstChild as Text,
		p2: root.querySelectorAll('p')[1].firstChild as Text,
	};
}

describe('build_cfi / resolve_cfi roundtrip', () => {
	it('resolves a freshly built CFI back to the same node and offset', () => {
		const { root, p1 } = chapterRoot();
		const cfi = build_cfi(root, p1, 3, 0)!;
		expect(cfi).toMatch(/^epubcfi\(/);

		const resolved = resolve_cfi(root, cfi);
		expect(resolved).not.toBeNull();
		expect(resolved!.node).toBe(p1);
		expect(resolved!.offset).toBe(3);
	});

	it('distinguishes offsets within the same text node', () => {
		const { root, p1 } = chapterRoot();
		const a = build_cfi(root, p1, 1, 0)!;
		const b = build_cfi(root, p1, 4, 0)!;
		expect(cfi_inner_compare(a, b)).toBe(-1);
		expect(cfi_inner_compare(b, a)).toBe(1);
	});

	it('resolves a CFI ending at an element step to its first text node', () => {
		const { root, p2 } = chapterRoot();
		// 指向第二个 <p> 元素本身的 CFI（无文本步）
		const cfi = 'epubcfi(/6/2!/4)';
		const resolved = resolve_cfi(root, cfi);
		expect(resolved!.node).toBe(p2);
		expect(resolved!.offset).toBe(0);
	});
});
