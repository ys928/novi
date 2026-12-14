import { onMounted, onUnmounted } from 'vue';
import { Novel } from '../api/novel';
import { buildPlainUtterances, buildTxtUtterances } from '../reader/ttsSegment';
import { useTtsStore } from '../store/tts';
import { useNovelStore } from '../store/novel';

type ScrollToLine = (line: number) => void;
type BookFormat = 'txt' | 'epub';

/** 在阅读视图挂载时注册 TTS 文本供给与滚动跟随 */
export function useTtsReader(opts: {
	format: BookFormat | (() => BookFormat);
	scrollToLine?: ScrollToLine;
}) {
	const formatOf = typeof opts.format === 'function' ? opts.format : () => opts.format;
	const tts_store = useTtsStore();
	const novel_store = useNovelStore();

	let unregister: (() => void) | null = null;

	onMounted(() => {
		unregister = tts_store.register_provider({
			async buildQueue() {
				if (!novel_store.isopen) return [];
				const ch = novel_store.cur_ch_idx;
				if (formatOf() === 'txt') {
					return buildTxtUtterances(ch, novel_store.show_chapter.lines, novel_store.cur_line_idx);
				}
				const plain = await Novel.epub_chapter_plaintext(ch);
				return buildPlainUtterances(ch, plain.text);
			},
			onUtterance(u) {
				if (formatOf() === 'txt' && u.line != null && opts.scrollToLine) {
					opts.scrollToLine(u.line);
				}
			},
			async onChapterExhausted() {
				return novel_store.next_chapter();
			},
		});
	});

	onUnmounted(() => {
		unregister?.();
	});
}