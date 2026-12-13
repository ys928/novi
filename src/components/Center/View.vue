<script setup lang="ts">
import { Ref, ref, computed, onMounted, onUnmounted, nextTick, reactive, watch, shallowRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { useNovelStore } from '../../store/novel';
import { useStyleStore } from '../../store/style';
import { useShowStore } from '../../store/show';
import { useLayoutStore } from '../../store/layout';
import { useAutoReadStore } from '../../store/autoread';
import { useAppShell } from '../../composables/useAppShell';
import { Bookmark } from '../../api/novel';
import { useHotkeys } from '../../composables/useHotkeys';
import { ElMessage, ElInput, ElDialog, ElButton } from 'element-plus';
import {
	ReaderPage,
	type PageBlock,
	blockCharRange,
	calcBookPager,
	emptyPage,
	findPageByLine,
	paginateChapter,
	paginateChapterWithAnchor,
} from '../../reader/paginate';
import {
	captureEpubSelection,
	chapterHighlights,
	epubChapterHtmlWithHighlights,
	highlightSegmentHtml,
	lineCharStarts,
	segmentHighlightRanges,
	txtBookmarkFromSelection,
} from '../../reader/highlights';
import { useHighlightCapture } from '../../composables/useHighlightCapture';
import SelectionActionMenu from './SelectionActionMenu.vue';
import { findEpubPageByCfi, paginateEpubChapter } from '../../reader/epubPaginate';
import {
	type PageTopAnchor,
	anchorFromLineJump,
	capturePageTopAnchorFromDom,
	findEpubPageByTopCfi,
	topAnchorFromPage,
} from '../../reader/pageAnchor';
import { stripCountFor } from '../../reader/indent';

const chapter_hl = computed(() => chapterHighlights(novel_store.highlight, novel_store.cur_ch_idx));
const line_starts = computed(() => lineCharStarts(novel_store.show_chapter.lines));

function line_block_class(block: PageBlock): Record<string, boolean> {
	return {
		continued: block.continued,
	};
}

/** 块的展示文本剥离量（负缩进 → 移除段首相应数量空白字符） */
function block_strip(block: PageBlock): number {
	if (block.kind !== 'line' || block.continued) return 0;
	const lines = novel_store.show_chapter.lines;
	return Math.min(stripCountFor(lines[block.lineIndex] ?? block.text, style_store.text_indent), block.text.length);
}

function render_line_block(block: PageBlock): string {
	if (block.kind !== 'line') return block.text;
	const lines = novel_store.show_chapter.lines;
	const r = blockCharRange(block, lines, line_starts.value);
	const s = block_strip(block);
	const display = block.text.slice(s);
	if (!r) return display;
	// 高亮区间基于原文坐标：按剥离量平移到展示文本坐标
	const local = segmentHighlightRanges(r.start + s, r.end, chapter_hl.value);
	return highlightSegmentHtml(display, local);
}

const {
	show_dialog: highlight_dialog,
	draft_label: highlight_label,
	draft_preview: highlight_preview,
	begin_highlight,
	confirm_highlight,
	cancel_highlight,
} = useHighlightCapture(() => ref_body.value);

const FLIP_MS = 720;
const RESIZE_WAIT_MS = 200;
/** 顶栏 / 底栏显隐后等待布局稳定再重分页 */
const CHROME_SETTLE_MS = 320;

const { t } = useI18n();
const novel_store = useNovelStore();
const style_store = useStyleStore();
const show_store = useShowStore();
// P1-6：翻页热区开关 / 宽度配置
const layout_store = useLayoutStore();
// 移动端：去书页边框 / 简化页眉页脚（样式见 .mobile-flat）
const { isMobile } = useAppShell();
// P2-7：自动阅读（分页模式：定时翻下一页，章末自动进入下一章）
const auto_read_store = useAutoReadStore();
const turn_zone_width = computed(() => `${Math.max(24, Math.min(160, layout_store.turnZoneWidth))}px`);

const ref_book = ref() as Ref<HTMLElement>;
const ref_stage = ref() as Ref<HTMLElement>;
const ref_body = ref() as Ref<HTMLElement>;
const ref_measure = ref() as Ref<HTMLElement>;
const ref_flip = ref() as Ref<HTMLElement>;

const show_edit_remark = ref(false);

const bookmark: Bookmark = reactive({
	id: '',
	chapter: 0,
	line: 0,
	label: '',
	datetime: '',
	content: '',
	cfi: null as string | null,
});

type PageView = {
	page: ReaderPage;
	pageNo: number;
	remaining: number;
	chapterPages: number;
};

const pages = shallowRef<ReaderPage[]>([]);
const pageIndex = ref(0);
const frontView = ref<PageView>({
	page: emptyPage(),
	pageNo: 1,
	remaining: 0,
	chapterPages: 1,
});
const underView = ref<PageView>({
	page: emptyPage(),
	pageNo: 1,
	remaining: 0,
	chapterPages: 1,
});

const flipping = ref(false);
const flipDir = ref<'next' | 'prev' | null>(null);
const noAnim = ref(false);

let turning = false;
let queuedTurn: 'next' | 'prev' | null = null;
let needsRebuild = false;
/** 重分页时冻结的页顶首行锚点（在 ResizeObserver / 专注切换触发瞬间快照） */
let keepTopAnchor: PageTopAnchor | null = null;
let keepEpubTopCfi: string | null = null;
let rebuildInFlight = false;
let rebuildQueued = false;
let resizeTimer: number | undefined;
let chromeSettleTimer: number | undefined;
let resizeObserver: ResizeObserver | null = null;
let lastBookW = 0;
let lastBookH = 0;
let flipWaitToken = 0;
let wheelAcc = 0;
let wheelResetTimer: number | undefined;
// EPUB 翻章时由 turnToAdjacentChapter 自行重建，避免 show_html watch 与翻转流程竞态
let suppressHtmlWatch = false;

// EPUB 分页：每页起始位置的 CFI（与 pages 一一对应）
const epub_page_cfis = ref<Array<string | null>>([]);

const chapter_title = computed(() => {
	if (novel_store.format === 'epub') {
		const item = novel_store.cata.find((c) => c.idx === novel_store.cur_ch_idx);
		return item?.title || novel_store.name;
	}
	return novel_store.show_chapter.title;
});

function isTypingTarget(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	return !!target.closest('input, textarea, .el-dialog, .el-message-box, [contenteditable="true"]');
}

onMounted(async () => {
	novel_store.set_jump_fun(fun_jump);

	const target = ref_book.value || ref_stage.value;
	if (target) {
		resizeObserver = new ResizeObserver(() => {
			if (!ref_book.value) return;
			if (turning || flipping.value) {
				needsRebuild = true;
				return;
			}
			const w = ref_book.value.clientWidth;
			const h = ref_book.value.clientHeight;
			if (Math.abs(w - lastBookW) < 2 && Math.abs(h - lastBookH) < 2) return;
			const snapshot = takeRebuildSnapshot();
			lastBookW = w;
			lastBookH = h;
			if (resizeTimer) clearTimeout(resizeTimer);
			resizeTimer = window.setTimeout(() => {
				if (!novel_store.isopen || turning || flipping.value) return;
				void scheduleRebuild(undefined, snapshot);
			}, RESIZE_WAIT_MS);
		});
		resizeObserver.observe(target);
	}

	// 模式切换 / 已开书状态下挂载：按当前进度重建（滚动 ↔ 分页切换保持位置）
	if (novel_store.isopen) {
		if (novel_store.format === 'epub') {
			await rebuildEpubFresh();
		} else {
			await rebuildPages(anchorFromLineJump(novel_store.cur_line_idx));
		}
	}
});

watch(
	() => layout_store.focusMode,
	() => {
		if (!novel_store.isopen) return;
		const snapshot = takeRebuildSnapshot();
		if (chromeSettleTimer) clearTimeout(chromeSettleTimer);
		chromeSettleTimer = window.setTimeout(() => {
			if (!novel_store.isopen || turning || flipping.value) return;
			void scheduleRebuild(undefined, snapshot);
		}, CHROME_SETTLE_MS);
	},
);

onUnmounted(() => {
	resizeObserver?.disconnect();
	if (resizeTimer) clearTimeout(resizeTimer);
	if (chromeSettleTimer) clearTimeout(chromeSettleTimer);
	if (wheelResetTimer) clearTimeout(wheelResetTimer);
	// P2-7：注销自动阅读步进
	unregister_auto_step();
});

// P2-7：自动阅读步进（分页模式：翻下一页，章末自动进入下一章）
const unregister_auto_step = auto_read_store.register_step(() => void turnPage('next'));

// P1-4：分页阅读器翻页键统一走 useHotkeys 注册表（输入框内不劫持、修饰键精确匹配由注册表处理）。
// ←/→ 翻页、↑/↓ 同翻页（分页模式无滚动语义）、Space 下一页
const { register } = useHotkeys();

register({
	id: 'reader.paged.next',
	keys: '→ / PageDown',
	combo: { key: 'ArrowRight' },
	handler: () => void turnPage('next'),
});
register({
	id: 'reader.paged.next-down',
	combo: { key: 'ArrowDown' },
	handler: () => void turnPage('next'),
});
register({
	id: 'reader.paged.next-pagedown',
	combo: { key: 'PageDown' },
	handler: () => void turnPage('next'),
});
register({
	id: 'reader.paged.prev',
	keys: '← / PageUp',
	combo: { key: 'ArrowLeft' },
	handler: () => void turnPage('prev'),
});
register({
	id: 'reader.paged.prev-up',
	combo: { key: 'ArrowUp' },
	handler: () => void turnPage('prev'),
});
register({
	id: 'reader.paged.prev-pageup',
	combo: { key: 'PageUp' },
	handler: () => void turnPage('prev'),
});
register({
	id: 'reader.paged.space',
	keys: 'Space',
	combo: { key: ' ' },
	// 焦点在按钮上时 Space 会触发按钮点击，交给按钮原生行为
	skipInteractive: true,
	handler: () => void turnPage('next'),
});

watch(
	() => style_store.style,
	() => {
		if (!novel_store.isopen) return;
		void scheduleRebuild();
	},
	{ deep: true },
);

// M5：阅读区宽度 / 页边距变化影响分页容量，即时重建
watch(
	() => [style_store.reading_width, style_store.page_margin],
	() => {
		if (!novel_store.isopen) return;
		void scheduleRebuild();
	},
);

// P1-1：段距 / 首行缩进影响分页容量，即时重建（对齐基本不影响换行，但一并监听保持一致）
watch(
	() => [style_store.paragraph_spacing, style_store.text_indent, style_store.text_align],
	() => {
		if (!novel_store.isopen) return;
		void scheduleRebuild();
	},
);

watch(
	() => [novel_store.highlight, novel_store.cur_ch_idx],
	() => {
		if (!novel_store.isopen) return;
		void scheduleRebuild();
	},
	{ deep: true },
);

watch(
	() => novel_store.isopen,
	(open) => {
		if (!open) {
			pages.value = [];
			pageIndex.value = 0;
			epub_page_cfis.value = [];
		}
	},
);

// EPUB：章节 HTML 更新（翻章 / 跳转 / 书签恢复）后按恢复位置重建分页
watch(
	() => novel_store.show_html,
	() => {
		if (novel_store.format !== 'epub') return;
		if (suppressHtmlWatch || turning || flipping.value) {
			needsRebuild = true;
			return;
		}
		void nextTick().then(() => {
			void rebuildEpubFresh();
		});
	},
);

// EPUB：显式位置跳转（搜索命中 / 书签，含同章内跳转）触发恢复
watch(
	() => novel_store.epub_restore_seq,
	() => {
		if (novel_store.format !== 'epub' || !novel_store.isopen) return;
		if (suppressHtmlWatch || turning || flipping.value) {
			needsRebuild = true;
			return;
		}
		void nextTick().then(() => {
			void rebuildEpubFresh();
		});
	},
);

function metrics() {
	const body = ref_body.value;
	if (!body) return { pageHeight: 0, linesPerPage: 1, contentWidth: 0 };
	const cs = getComputedStyle(body);
	const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
	const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
	const pageHeight = Math.max(0, body.clientHeight - padY);
	const contentWidth = Math.max(0, body.clientWidth - padX);
	const fontSize = style_store.font_size || 16;
	const lineHeightPx = fontSize * (style_store.line_height / 10);
	const linesPerPage = Math.max(1, Math.floor(pageHeight / Math.max(lineHeightPx, 1)));
	return { pageHeight, linesPerPage, contentWidth };
}

async function waitLayout() {
	await nextTick();
	await new Promise<void>((resolve) => {
		requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
	});
}

type BuildAlign = { txtTop?: PageTopAnchor | null; epubCfi?: string | null };

type BuildPagesResult = { pages: ReaderPage[]; anchorPageIndex: number };

async function buildPages(align?: BuildAlign): Promise<BuildPagesResult> {
	if (!novel_store.isopen || !ref_body.value || !ref_measure.value) {
		return { pages: pages.value, anchorPageIndex: pageIndex.value };
	}
	await waitLayout();
	let { pageHeight, contentWidth } = metrics();
	if (pageHeight <= 0 || contentWidth <= 0) {
		await waitLayout();
		({ pageHeight, contentWidth } = metrics());
	}
	if (pageHeight <= 0 || contentWidth <= 0) {
		return { pages: pages.value, anchorPageIndex: pageIndex.value };
	}
	const box = ref_measure.value;
	box.style.position = 'fixed';
	box.style.left = '-14000px';
	box.style.top = '0';
	box.style.height = 'auto';
	box.style.maxHeight = 'none';
	box.style.overflow = 'visible';
	box.style.visibility = 'hidden';
	box.style.pointerEvents = 'none';
	box.style.width = `${contentWidth}px`;
	box.style.fontSize = style_store.style.fontSize;
	box.style.lineHeight = style_store.style.lineHeight;
	box.style.fontFamily = style_store.style.fontFamily;
	box.style.fontWeight = String(style_store.style.fontWeight);
	if (novel_store.format === 'epub') {
		// EPUB：章内 HTML 按可视高度切片，每页一个 html 块
		box.classList.add('epub-body');
		const epub_html = epubChapterHtmlWithHighlights(
			novel_store.show_html,
			novel_store.highlight,
			novel_store.cur_ch_idx,
		);
		const res = paginateEpubChapter(
			box,
			epub_html,
			pageHeight,
			contentWidth,
			novel_store.cur_ch_idx,
			chapter_title.value,
			align?.epubCfi ?? null,
		);
		box.classList.remove('epub-body');
		box.innerHTML = '';
		pages.value = res.pages;
		epub_page_cfis.value = res.startCfis;
		return { pages: res.pages, anchorPageIndex: res.anchorPageIndex };
	}
	box.classList.remove('epub-body');
	if (align?.txtTop) {
		const res = paginateChapterWithAnchor(
			ref_measure.value,
			novel_store.show_chapter.title,
			novel_store.show_chapter.lines,
			pageHeight,
			align.txtTop,
			style_store.text_indent,
		);
		pages.value = res.pages;
		return res;
	}
	const built = paginateChapter(
		ref_measure.value,
		novel_store.show_chapter.title,
		novel_store.show_chapter.lines,
		pageHeight,
		style_store.text_indent,
	);
	pages.value = built;
	return {
		pages: built,
		anchorPageIndex: Math.min(pageIndex.value, Math.max(0, built.length - 1)),
	};
}

function makeView(index: number, chapterPages: number, chapterIdx: number): PageView {
	const page = pages.value[index] ?? emptyPage(chapter_title.value);
	if (novel_store.format === 'epub') {
		return {
			page,
			pageNo: index + 1,
			remaining: Math.max(0, novel_store.spine_count - chapterIdx - 1),
			chapterPages,
		};
	}
	const paras = novel_store.show_chapter.lines.length;
	const parasPerPage = chapterPages > 0 ? Math.max(paras / chapterPages, 1 / chapterPages) : metrics().linesPerPage;
	const book = calcBookPager(chapterIdx, index, chapterPages, novel_store.chapter_line_counts, parasPerPage);
	return {
		page,
		pageNo: index + 1,
		remaining: book.remainingPages,
		chapterPages,
	};
}

function syncPagerStore(view: PageView) {
	if (novel_store.format === 'epub') {
		novel_store.set_pager_state({
			chapterPage: view.pageNo,
			chapterPageCount: view.chapterPages,
			remainingPages: 0,
			bookPage: novel_store.cur_ch_idx + 1,
			bookPages: Math.max(novel_store.spine_count, 1),
		});
		recordEpubPosition();
		return;
	}
	const paras = novel_store.show_chapter.lines.length;
	const parasPerPage =
		view.chapterPages > 0 ? Math.max(paras / view.chapterPages, 1 / view.chapterPages) : metrics().linesPerPage;
	const book = calcBookPager(
		novel_store.cur_ch_idx,
		Math.max(0, view.pageNo - 1),
		view.chapterPages,
		novel_store.chapter_line_counts,
		parasPerPage,
	);
	novel_store.set_pager_state({
		chapterPage: view.pageNo,
		chapterPageCount: view.chapterPages,
		remainingPages: book.remainingPages,
		bookPage: book.bookPage,
		bookPages: book.bookPages,
	});
	novel_store.set_line(view.page.startLine);
	keepTopAnchor = topAnchorFromPage(view.page, novel_store.show_chapter.lines);
}

type RebuildSnapshot = { txtTop: PageTopAnchor | null; epubTopCfi: string | null };

function takeRebuildSnapshot(): RebuildSnapshot {
	if (novel_store.format === 'epub') {
		return {
			txtTop: null,
			epubTopCfi: epub_page_cfis.value[pageIndex.value] ?? novel_store.epub_cfi ?? null,
		};
	}
	const lines = novel_store.show_chapter.lines;
	return {
		txtTop: capturePageTopAnchorFromDom(ref_body.value, lines) ?? topAnchorFromPage(frontView.value.page, lines),
		epubTopCfi: null,
	};
}

function applyRebuildSnapshot(snapshot: RebuildSnapshot) {
	keepTopAnchor = snapshot.txtTop;
	keepEpubTopCfi = snapshot.epubTopCfi;
}

function applyPageIndex(idx: number, built: ReaderPage[]) {
	pageIndex.value = idx;
	const view = makeView(idx, built.length, novel_store.cur_ch_idx);
	frontView.value = view;
	underView.value = view;
	syncPagerStore(view);
	if (novel_store.format === 'epub') {
		keepEpubTopCfi = epub_page_cfis.value[idx] ?? keepEpubTopCfi;
	} else {
		keepTopAnchor = topAnchorFromPage(view.page, novel_store.show_chapter.lines);
	}
}

function captureRebuildAnchors() {
	applyRebuildSnapshot(takeRebuildSnapshot());
}

// EPUB 分页：把当前页换算为 CFI 并持久化；同时写入待恢复位置，
// 供切回滚动模式时恢复同一逻辑位置。
// 注意：这里直接赋值 epub_restore，不递增恢复序号——分页内翻页不是
// 「跳转」，避免触发阅读器的恢复 watch 造成循环重建。
function recordEpubPosition() {
	const cfi = epub_page_cfis.value[pageIndex.value] || null;
	if (!cfi) return;
	novel_store.epub_restore = cfi;
	novel_store.set_epub_cfi(cfi);
}

async function rebuildPages(jumpTop?: PageTopAnchor | null) {
	const lines = novel_store.show_chapter.lines;
	const txtAnchor =
		novel_store.format === 'txt'
			? (jumpTop ??
				keepTopAnchor ??
				capturePageTopAnchorFromDom(ref_body.value, lines) ??
				topAnchorFromPage(frontView.value.page, lines))
			: null;
	const epubCfi =
		novel_store.format === 'epub'
			? (keepEpubTopCfi ?? epub_page_cfis.value[pageIndex.value] ?? novel_store.epub_cfi ?? null)
			: null;

	const align: BuildAlign | undefined = txtAnchor ? { txtTop: txtAnchor } : epubCfi ? { epubCfi } : undefined;
	const { pages: built, anchorPageIndex } = await buildPages(align);
	if (!built.length) return;

	if (novel_store.format === 'epub') {
		const idx = align?.epubCfi
			? anchorPageIndex
			: Math.min(findEpubPageByTopCfi(epub_page_cfis.value, epubCfi ?? ''), built.length - 1);
		applyPageIndex(idx, built);
		return;
	}

	const idx = txtAnchor ? anchorPageIndex : Math.min(pageIndex.value, built.length - 1);
	applyPageIndex(idx, built);
}

// EPUB：重建分页并按「待恢复 CFI → 当前进度 CFI」定位页码
async function rebuildEpubFresh() {
	const restore = novel_store.consume_epub_restore();
	const target = restore || novel_store.epub_cfi || '';
	const { pages: built, anchorPageIndex } = await buildPages(target ? { epubCfi: target } : undefined);
	if (!built.length) return;
	const idx = target ? anchorPageIndex : Math.min(findEpubPageByCfi(epub_page_cfis.value, target), built.length - 1);
	applyPageIndex(idx, built);
}

async function scheduleRebuild(jumpTop?: PageTopAnchor, snapshot?: RebuildSnapshot) {
	if (snapshot) {
		applyRebuildSnapshot(snapshot);
	} else if (jumpTop) {
		keepTopAnchor = jumpTop;
	} else {
		captureRebuildAnchors();
	}
	if (flipping.value || turning) {
		needsRebuild = true;
		return;
	}
	if (rebuildInFlight) {
		rebuildQueued = true;
		return;
	}
	rebuildInFlight = true;
	try {
		await rebuildPages(jumpTop ?? keepTopAnchor);
	} finally {
		rebuildInFlight = false;
		if (rebuildQueued) {
			rebuildQueued = false;
			void scheduleRebuild();
		}
	}
}

async function waitFlip(): Promise<void> {
	const token = ++flipWaitToken;
	await new Promise<void>((resolve) => {
		const el = ref_flip.value;
		let settled = false;
		const done = () => {
			if (settled || token !== flipWaitToken) return;
			settled = true;
			el?.removeEventListener('transitionend', onEnd);
			resolve();
		};
		const onEnd = (e: TransitionEvent) => {
			if (e.propertyName.includes('transform')) done();
		};
		el?.addEventListener('transitionend', onEnd);
		window.setTimeout(done, FLIP_MS + 90);
	});
}

async function applyFlip(dir: 'next' | 'prev', dest: PageView) {
	underView.value = dest;
	noAnim.value = true;
	flipDir.value = dir;
	flipping.value = false;
	await nextTick();
	void ref_flip.value?.offsetWidth;
	noAnim.value = false;
	flipping.value = true;
	await waitFlip();

	noAnim.value = true;
	frontView.value = dest;
	underView.value = dest;
	flipping.value = false;
	flipDir.value = null;
	await nextTick();
	void ref_flip.value?.offsetWidth;
	noAnim.value = false;
}

async function turnToAdjacentChapter(dir: 'next' | 'prev') {
	// EPUB 翻章会触发 show_html watch，这里自行重建并翻转，避免双重重建打断动画
	suppressHtmlWatch = true;
	try {
		const moved = dir === 'next' ? await novel_store.next_chapter() : await novel_store.prev_chapter();
		if (!moved) {
			ElMessage.warning(dir === 'next' ? t('reader.lastPage') : t('reader.firstPage'));
			return;
		}
		const { pages: built } = await buildPages();
		const idx = dir === 'next' ? 0 : Math.max(0, built.length - 1);
		pageIndex.value = idx;
		const dest = makeView(idx, built.length, novel_store.cur_ch_idx);
		await applyFlip(dir, dest);
		syncPagerStore(dest);
	} finally {
		suppressHtmlWatch = false;
	}
}

async function turnPage(dir: 'next' | 'prev') {
	if (!novel_store.isopen) {
		ElMessage.warning(t('reader.noBookOpen'));
		return;
	}
	if (turning || flipping.value) {
		queuedTurn = dir;
		return;
	}
	turning = true;

	try {
		if (!pages.value.length) {
			captureRebuildAnchors();
			await rebuildPages(keepTopAnchor);
			if (!pages.value.length) return;
		}

		const chapterPages = pages.value.length;
		if (dir === 'next') {
			if (pageIndex.value < chapterPages - 1) {
				pageIndex.value += 1;
				const dest = makeView(pageIndex.value, chapterPages, novel_store.cur_ch_idx);
				await applyFlip('next', dest);
				syncPagerStore(dest);
			} else {
				const current = pages.value[pageIndex.value];
				const lastLine = novel_store.show_chapter.lines.length - 1;
				if (current && lastLine >= 0 && current.endLine < lastLine) {
					const { pages: built } = await buildPages();
					const idx = findPageByLine(built, current.startLine);
					if (idx < built.length - 1) {
						pageIndex.value = idx + 1;
						const dest = makeView(pageIndex.value, built.length, novel_store.cur_ch_idx);
						await applyFlip('next', dest);
						syncPagerStore(dest);
					} else {
						await turnToAdjacentChapter('next');
					}
				} else {
					await turnToAdjacentChapter('next');
				}
			}
		} else {
			if (pageIndex.value > 0) {
				pageIndex.value -= 1;
				const dest = makeView(pageIndex.value, chapterPages, novel_store.cur_ch_idx);
				await applyFlip('prev', dest);
				syncPagerStore(dest);
			} else {
				await turnToAdjacentChapter('prev');
			}
		}

		if (needsRebuild) {
			needsRebuild = false;
			captureRebuildAnchors();
			await rebuildPages(keepTopAnchor);
		}
	} finally {
		turning = false;
		if (queuedTurn) {
			const next = queuedTurn;
			queuedTurn = null;
			turnPage(next);
		}
	}
}

function setEpubPage(built: ReaderPage[], idx: number) {
	const i = Math.min(Math.max(idx, 0), built.length - 1);
	pageIndex.value = i;
	const view = makeView(i, built.length, novel_store.cur_ch_idx);
	frontView.value = view;
	underView.value = view;
	syncPagerStore(view);
}

async function fun_jump(cur_chapter: number, cur_line: number) {
	show_store.set_prompt(false);
	if (novel_store.format === 'epub') {
		if (novel_store.cur_ch_idx === cur_chapter) {
			// 同章跳转：直接回本章首页
			setEpubPage(pages.value, 0);
		} else {
			// 跨章跳转：show_html watch 会重建并按恢复位置定位
			await novel_store.set_show_chapter(cur_chapter);
		}
		return;
	}
	const jumpTop = anchorFromLineJump(cur_line);
	keepTopAnchor = jumpTop;
	await novel_store.set_show_chapter(cur_chapter);
	await nextTick();
	await rebuildPages(jumpTop);
}

function on_wheel(e: WheelEvent) {
	if (!novel_store.isopen) return;
	e.preventDefault();
	if (isTypingTarget(e.target)) return;
	wheelAcc += e.deltaY;
	if (wheelResetTimer) clearTimeout(wheelResetTimer);
	wheelResetTimer = window.setTimeout(() => {
		wheelAcc = 0;
	}, 80);
	if (wheelAcc > 48) {
		wheelAcc = 0;
		turnPage('next');
	} else if (wheelAcc < -48) {
		wheelAcc = 0;
		turnPage('prev');
	}
}

function on_turn_click(dir: 'next' | 'prev') {
	// 刚完成一次滑动翻页时吞掉残留 click，避免误触热区二次翻页
	if (Date.now() - last_swipe_at < 350) return;
	if (window.getSelection()?.toString()) return;
	turnPage(dir);
}

// ---- 触屏拖拽翻页（安卓 / 触控设备）----
// 手势完全跟手：拖动过程中书页实时跟转（3D 角度 ∝ 位移比例），
// 过半松手自动完成翻页，不足半程回弹；章节边界给阻尼预览，超过阈值走整章翻页。
const INTENT_MIN_PX = 12;
const FLICK_MAX_MS = 260; // 松手前仍在快速移动视为轻扫（flick）
const FLICK_MIN_RATIO = 0.16;
const BOUNDARY_COMMIT_RATIO = 0.12;

type DragTurn = {
	dir: 'next' | 'prev';
	progress: number;
	boundary: boolean;
	releasing: boolean;
	cancel: boolean;
};
const drag_turn = ref<DragTurn | null>(null);

let swipe_start: { x: number; y: number; t: number } | null = null;
let swipe_intent: 'h' | 'v' | null = null;
let last_move: { x: number; t: number } | null = null;
let last_swipe_at = 0;
/** 拖拽翻页起始页码（取消回弹时回滚 pageIndex 用） */
let drag_base_index = 0;

const flip_drag_style = computed(() => {
	const d = drag_turn.value;
	if (!d) return undefined;
	const sign = d.dir === 'next' ? -1 : 1;
	if (d.releasing) {
		const target = d.cancel ? 0 : sign * 180;
		return {
			transform: `rotateY(${target}deg)`,
			transition: `transform ${d.cancel ? 0.26 : 0.34}s cubic-bezier(0.3, 0, 0.35, 1)`,
		};
	}
	return { transform: `rotateY(${(sign * d.progress * 180).toFixed(2)}deg)`, transition: 'none' };
});

function book_width(): number {
	return ref_book.value?.clientWidth || 360;
}

function update_drag_progress(dx: number) {
	const d = drag_turn.value;
	if (!d) return;
	const w = book_width();
	// 与手势方向相反时进度钳制为 0（允许往回拖撤销）
	const raw = d.dir === 'next' ? -dx / w : dx / w;
	d.progress = Math.max(0, Math.min(1, raw));
	if (d.boundary) d.progress *= 0.16; // 章节边界阻尼预览
}

/** 进入跟手翻页：底层 sheet 立即呈现目标页，翻页 sheet 交给手势驱动。返回 false 表示当前不可翻 */
function begin_drag_turn(dir: 'next' | 'prev'): boolean {
	if (turning || flipping.value || !novel_store.isopen || !pages.value.length) return false;
	const chapterPages = pages.value.length;
	const atEdge = dir === 'next' ? pageIndex.value >= chapterPages - 1 : pageIndex.value <= 0;
	if (!atEdge) {
		const idx = dir === 'next' ? pageIndex.value + 1 : pageIndex.value - 1;
		// 与 turnPage 一致：拖拽开始即推进页码（取消时回滚），保证落地后重分页 / 续翻基于新页码
		drag_base_index = pageIndex.value;
		pageIndex.value = idx;
		underView.value = makeView(idx, chapterPages, novel_store.cur_ch_idx);
	}
	flipDir.value = dir;
	drag_turn.value = { dir, progress: 0, boundary: atEdge, releasing: false, cancel: false };
	// 拖拽期间阻塞其它翻页入口（热区点击 / 键盘 / 自动阅读）
	turning = true;
	return true;
}

async function wait_drag(ms: number): Promise<void> {
	await new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

/** 立即把翻页 sheet 复位到平铺（吞掉 inline transform 的过渡） */
function reset_flip_instant() {
	noAnim.value = true;
	underView.value = frontView.value;
	flipping.value = false;
	flipDir.value = null;
	drag_turn.value = null;
}

/** 复位后解除 no-anim 与翻页锁；处理拖拽期间被推迟的重分页与排队翻页 */
async function settle_flip_after_drag() {
	await nextTick();
	void ref_flip.value?.offsetWidth;
	noAnim.value = false;
	turning = false;
	if (needsRebuild) {
		needsRebuild = false;
		captureRebuildAnchors();
		void rebuildPages(keepTopAnchor);
	}
	if (queuedTurn) {
		const q = queuedTurn;
		queuedTurn = null;
		void turnPage(q);
	}
}

async function finish_drag_turn(d: DragTurn) {
	if (d.releasing) return;
	d.releasing = true; // 松手续翻：手势进度继续动画到 ±180°
	await wait_drag(400);
	const dest = underView.value;
	frontView.value = dest;
	reset_flip_instant();
	// 先同步进度状态（页码已在拖拽开始时推进），再解除动画锁
	syncPagerStore(dest);
	last_swipe_at = Date.now();
	await settle_flip_after_drag();
}

async function cancel_drag_turn(d: DragTurn) {
	if (d.releasing) return;
	d.releasing = true;
	d.cancel = true; // 回弹：动画回到平铺
	pageIndex.value = drag_base_index; // 回滚拖拽开始时推进的页码
	await wait_drag(300);
	reset_flip_instant();
	await settle_flip_after_drag();
}

function on_touch_start(e: TouchEvent) {
	if (!novel_store.isopen || e.touches.length !== 1) return;
	const t0 = e.touches[0];
	swipe_start = { x: t0.clientX, y: t0.clientY, t: Date.now() };
	swipe_intent = null;
	last_move = null;
}

function on_touch_move(e: TouchEvent) {
	if (!swipe_start || e.touches.length !== 1) return;
	const t0 = e.touches[0];
	const dx = t0.clientX - swipe_start.x;
	const dy = t0.clientY - swipe_start.y;
	if (!swipe_intent) {
		if (Math.abs(dx) < INTENT_MIN_PX && Math.abs(dy) < INTENT_MIN_PX) return;
		// 已有选区（长按选词 / 调整手柄）时不进入翻页手势
		if (window.getSelection()?.toString()) {
			swipe_intent = 'v';
			return;
		}
		swipe_intent = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
		if (swipe_intent === 'h' && !begin_drag_turn(dx < 0 ? 'next' : 'prev')) swipe_intent = 'v';
	}
	if (swipe_intent === 'h') {
		last_move = { x: t0.clientX, t: Date.now() };
		update_drag_progress(dx);
	}
}

function on_touch_end(e: TouchEvent) {
	const start = swipe_start;
	const intent = swipe_intent;
	const move = last_move;
	swipe_start = null;
	swipe_intent = null;
	last_move = null;
	if (!start) return;
	const d = drag_turn.value;
	const changed = e.changedTouches[0];
	if (!changed || intent !== 'h' || !d) return;
	const total_dx = changed.clientX - start.x;
	const total_dy = changed.clientY - start.y;
	if (Math.abs(total_dx) < Math.abs(total_dy) * 1.2) {
		void cancel_drag_turn(d);
		return;
	}

	// 章节边界：阻尼预览后，超过阈值走既有整章翻页流程
	if (d.boundary) {
		const commit = Math.abs(total_dx) >= book_width() * BOUNDARY_COMMIT_RATIO;
		queuedTurn = null;
		reset_flip_instant();
		turning = false;
		if (commit) {
			last_swipe_at = Date.now();
			void turnPage(d.dir);
		} else {
			void settle_flip_after_drag();
		}
		return;
	}

	// 过 0.25 页宽或快速轻扫 → 完成翻页；否则回弹
	const flick = !!move && Date.now() - move.t < FLICK_MAX_MS && Math.abs(changed.clientX - move.x) > 14;
	const dirMatch = Math.sign(total_dx) === (d.dir === 'next' ? -1 : 1);
	if ((d.progress >= 0.25 && dirMatch) || (flick && dirMatch && d.progress >= FLICK_MIN_RATIO)) {
		void finish_drag_turn(d);
	} else {
		void cancel_drag_turn(d);
	}
}

function on_touch_cancel() {
	const d = drag_turn.value;
	swipe_start = null;
	swipe_intent = null;
	last_move = null;
	if (d) void cancel_drag_turn(d);
}

async function fun_add_bookmark() {
	if (!ref_body.value) return;
	if (novel_store.format === 'epub') {
		const cap = captureEpubSelection(ref_body.value, novel_store.cur_ch_idx);
		if (!cap) {
			ElMessage.info(t('reader.selectTextFirst'));
			return;
		}
		bookmark.id = generateUUID();
		bookmark.chapter = novel_store.cur_ch_idx;
		bookmark.line = 0;
		bookmark.datetime = getCurrentDateTime();
		bookmark.content = cap.text.slice(0, 50) || chapter_title.value;
		bookmark.label = '';
		bookmark.cfi = cap.cfi_start || novel_store.epub_cfi || null;
		show_edit_remark.value = true;
		return;
	}
	const anchor = txtBookmarkFromSelection(ref_body.value, novel_store.show_chapter.lines);
	if (!anchor) {
		ElMessage.info(t('reader.selectTextFirst'));
		return;
	}
	bookmark.id = generateUUID();
	bookmark.chapter = novel_store.cur_ch_idx;
	bookmark.line = anchor.line;
	bookmark.datetime = getCurrentDateTime();
	bookmark.content = anchor.content;
	bookmark.label = '';
	bookmark.cfi = null;
	show_edit_remark.value = true;
}

function getCurrentDateTime() {
	const currentDate = new Date();
	const year = currentDate.getFullYear();
	const month = currentDate.getMonth() + 1;
	const day = currentDate.getDate();
	const hours = String(currentDate.getHours()).padStart(2, '0');
	const minutes = String(currentDate.getMinutes()).padStart(2, '0');
	const seconds = String(currentDate.getSeconds()).padStart(2, '0');
	return year + '/' + month + '/' + day + ' ' + hours + ':' + minutes + ':' + seconds;
}

function generateUUID() {
	return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
		const r = (Math.random() * 16) | 0,
			v = c === 'x' ? r : (r & 0x3) | 0x8;
		return v.toString(16);
	});
}

function onNegativeClick() {
	show_edit_remark.value = false;
	ElMessage.info(t('reader.bookmarkCancelled'));
}

async function onPositiveClick() {
	await novel_store.add_bookmark(bookmark);
	bookmark.label = '';
	ElMessage.success(t('reader.bookmarkAdded'));
	show_edit_remark.value = false;
}
</script>

<template>
	<div
		class="View"
		:class="{ 'mobile-flat': isMobile }"
		@wheel="on_wheel"
		@touchstart.passive="on_touch_start"
		@touchmove.passive="on_touch_move"
		@touchend.passive="on_touch_end"
		@touchcancel.passive="on_touch_cancel"
	>
		<div class="book-stage" ref="ref_stage" v-show="novel_store.isopen">
			<div class="edge-cover" />
			<div class="book" ref="ref_book">
				<div class="sheet under">
					<div class="sheet-inner">
						<div class="running-head">{{ underView.page.title }}</div>
						<div class="sheet-body" :class="{ 'epub-body': novel_store.format === 'epub' }" :style="style_store.style">
							<template v-for="(block, i) in underView.page.blocks" :key="'u' + i">
								<div v-if="block.kind === 'title'" class="title">{{ block.text }}</div>
								<div v-else-if="block.kind === 'html'" v-html="block.text" />
								<div
									v-else
									class="line"
									:class="line_block_class(block)"
									:data-line="block.lineIndex"
									:data-strip="block_strip(block)"
									v-html="render_line_block(block)"
								/>
							</template>
						</div>
						<div class="running-foot">
							<template v-if="!isMobile">
								<span class="rest">{{ $t('reader.pagesRemaining', { n: underView.remaining }) }}</span>
								<span class="pg">{{ underView.pageNo }}</span>
								<span class="rest spacer">{{ $t('reader.chapterPages', { n: underView.chapterPages }) }}</span>
							</template>
							<span v-else class="pg compact">{{ underView.pageNo }} / {{ underView.chapterPages }}</span>
						</div>
					</div>
				</div>
				<div
					class="sheet flip"
					ref="ref_flip"
					:class="{
						'is-flipping': flipping,
						'dir-next': flipDir === 'next',
						'dir-prev': flipDir === 'prev',
						'no-anim': noAnim,
					}"
					:style="flip_drag_style"
				>
					<div class="face front">
						<div class="sheet-inner">
							<div class="running-head">{{ frontView.page.title }}</div>
							<div
								class="sheet-body"
								ref="ref_body"
								:class="{ 'epub-body': novel_store.format === 'epub' }"
								:style="style_store.style"
							>
								<template v-for="(block, i) in frontView.page.blocks" :key="'f' + i">
									<div v-if="block.kind === 'title'" class="title">{{ block.text }}</div>
									<div v-else-if="block.kind === 'html'" v-html="block.text" />
									<div
										v-else
										class="line"
										:class="line_block_class(block)"
										:data-line="block.lineIndex"
										:data-strip="block_strip(block)"
										v-html="render_line_block(block)"
									/>
								</template>
							</div>
							<div class="running-foot">
								<template v-if="!isMobile">
									<span class="rest">{{ $t('reader.pagesRemaining', { n: frontView.remaining }) }}</span>
									<span class="pg">{{ frontView.pageNo }}</span>
									<span class="rest spacer">{{ $t('reader.chapterPages', { n: frontView.chapterPages }) }}</span>
								</template>
								<span v-else class="pg compact">{{ frontView.pageNo }} / {{ frontView.chapterPages }}</span>
							</div>
						</div>
						<div class="fold-glint" />
					</div>
					<div class="face back" />
				</div>
				<!-- P1-6：翻页热区可关闭 / 可调宽（应用设置 → 鼠标交互）；
				     选区存在时不触发翻页（on_turn_click 内校验），复制文本不被打断 -->
				<template v-if="layout_store.turnZoneEnabled">
					<div class="turn-zone left" :style="{ width: turn_zone_width }" @click="on_turn_click('prev')" />
					<div class="turn-zone right" :style="{ width: turn_zone_width }" @click="on_turn_click('next')" />
				</template>
			</div>
			<div class="edge-cover" />
		</div>
		<div class="pager-measure" ref="ref_measure" :style="style_store.style" aria-hidden="true" />
		<SelectionActionMenu :get-root="() => ref_body" @bookmark="fun_add_bookmark" @highlight="begin_highlight" />
		<el-dialog v-model="highlight_dialog" width="420" class="bookmark-dialog">
			<template #header>
				<div>{{ $t('reader.highlightTitle') }}</div>
			</template>
			<p class="hl-preview">{{ highlight_preview }}</p>
			<el-input :placeholder="$t('reader.highlightNotePlaceholder')" v-model="highlight_label" />
			<template #footer>
				<div class="dialog-footer">
					<el-button @click="cancel_highlight">{{ $t('common.cancel') }}</el-button>
					<el-button type="primary" @click="confirm_highlight">{{ $t('common.confirm') }}</el-button>
				</div>
			</template>
		</el-dialog>
		<el-dialog v-model="show_edit_remark" width="420" class="bookmark-dialog">
			<template #header>
				<div>{{ $t('bookmarkPanel.noteTitle') }}</div>
			</template>
			<el-input :placeholder="$t('reader.bookmarkNoteOptional')" v-model="bookmark.label" />
			<template #footer>
				<div class="dialog-footer">
					<el-button @click="onNegativeClick">{{ $t('common.cancel') }}</el-button>
					<el-button type="primary" @click="onPositiveClick">{{ $t('common.confirm') }}</el-button>
				</div>
			</template>
		</el-dialog>
	</div>
</template>

<style scoped lang="scss">
.View {
	height: 100%;
	overflow: hidden;
	background: var(--page-bg);
}

.book-stage {
	height: 100%;
	display: flex;
	flex-direction: row;
	align-items: stretch;
	padding: 16px 0 12px;
	perspective: 2800px;
	perspective-origin: 50% 50%;
	overflow: hidden;
	position: relative;
	// 触屏：水平滑动交给应用（翻页手势），避免浏览器横向手势抢占
	touch-action: pan-y;
}

.edge-cover {
	flex: 1 1 28px;
	min-width: 28px;
	background: var(--page-bg);
	z-index: 8;
	position: relative;
}

.book {
	position: relative;
	flex: 0 1 var(--reading-w, 780px);
	width: min(var(--reading-w, 780px), calc(100% - 56px));
	max-width: var(--reading-w, 780px);
	height: 100%;
	min-height: 0;
	overflow: hidden;
	transform-style: preserve-3d;
	z-index: 1;
	background: var(--page-bg);
}

.pager-measure {
	position: fixed;
	left: -14000px;
	top: 0;
	visibility: hidden;
	pointer-events: none;
	height: auto;
	max-height: none;
	overflow: visible;
	z-index: -1;
}

.sheet {
	position: absolute;
	inset: 0;
	border-radius: 2px 10px 10px 2px;
	background: var(--page-bg);
	transform-style: preserve-3d;
	box-shadow:
		4px 0 12px rgba(0, 0, 0, 0.12),
		0 18px 40px rgba(0, 0, 0, 0.12);
	border: 1px solid var(--border-subtle);
}

.sheet.under {
	z-index: 1;
}

.sheet.flip {
	z-index: 2;
	transform-origin: left center;
	transition: transform 0.72s cubic-bezier(0.645, 0.045, 0.355, 1);
	will-change: transform;

	&.dir-prev {
		transform-origin: right center;
	}

	&.no-anim {
		transition: none !important;
	}

	&.is-flipping.dir-next {
		transform: rotateY(-180deg);
		box-shadow: none;
	}

	&.is-flipping.dir-prev {
		transform: rotateY(180deg);
		box-shadow: none;
	}
}

.face {
	position: absolute;
	inset: 0;
	backface-visibility: hidden;
	border-radius: inherit;
	overflow: hidden;
	background: var(--page-bg);
}

.face.front {
	transform: translateZ(1px);
}

.face.back {
	transform: rotateY(180deg);
	background: var(--page-bg);
	visibility: hidden;
}

.fold-glint {
	position: absolute;
	inset: 0;
	pointer-events: none;
	opacity: 0;
	transition: none;
	background: linear-gradient(90deg, transparent 0%, transparent 72%, rgba(0, 0, 0, 0.22) 100%);
}

.sheet.flip.is-flipping:not(.no-anim) .fold-glint {
	opacity: 1;
}

.sheet.flip.dir-prev .fold-glint {
	background: linear-gradient(270deg, transparent 0%, transparent 72%, rgba(0, 0, 0, 0.22) 100%);
}

.sheet-inner {
	display: flex;
	flex-direction: column;
	height: 100%;
	background: linear-gradient(90deg, rgba(0, 0, 0, 0.045) 0, transparent 14px), var(--page-bg);
}

.running-head {
	flex-shrink: 0;
	height: 36px;
	padding: 12px 32px 0;
	font-size: 11px;
	letter-spacing: 0.12em;
	color: var(--text-color1);
	text-align: center;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	user-select: none;
}

.sheet-body {
	flex: 1;
	min-height: 0;
	overflow: hidden;
	// P1-1：正文对齐
	text-align: var(--para-align, left);
	// 正文可选中（应用壳整体 user-select:none，此处显式放开，保证长按选词可用）
	user-select: text;
	-webkit-user-select: text;
	padding: 6px var(--reading-pad, 32px) 8px;
}

.running-foot {
	flex-shrink: 0;
	display: grid;
	grid-template-columns: 1fr auto 1fr;
	align-items: center;
	height: 34px;
	padding: 0 32px 10px;
	user-select: none;
	font-variant-numeric: tabular-nums;

	.rest {
		font-size: 11px;
		color: var(--text-color1);
	}

	.spacer {
		text-align: right;
	}

	.pg {
		font-size: 12px;
		color: var(--text-color);
		letter-spacing: 0.08em;
	}
}

.sheet-body,
.pager-measure {
	:deep(.title) {
		font-size: 20px;
		color: var(--page-fg, var(--text-c3));
		text-align: center;
		margin: 8px 0 28px;
		user-select: none;
		font-family: inherit;
		font-weight: inherit;
		line-height: 1.6;
	}

	:deep(.line) {
		word-break: break-all;
		// 原样保留原文空白（半角空格 / Tab 不再被折叠），缩进完全由用户设置控制：
		// 正数 → CSS 额外缩进；负数 → 渲染层剥离行首空白；0 → 纯原文
		white-space: pre-wrap;
		color: var(--page-fg, var(--text-c3));
		user-select: text;
		-webkit-user-select: text;
		font-family: inherit;
		font-weight: inherit;
		// P1-1：段距 / 首行缩进走全局变量（设置抽屉即时生效）
		margin: var(--para-gap, 0.7em) 0;
		text-indent: var(--para-indent, 0em);

		&.continued {
			text-indent: 0;
			margin-top: 0;
		}

		&::selection {
			background: var(--selected-color);
			line-height: normal;
		}
	}

	:deep(.line .xy-highlight) {
		background: color-mix(in srgb, var(--accent) 35%, transparent);
		border-radius: 2px;
		padding: 0 1px;
	}
}

.hl-preview {
	margin: 0 0 10px;
	font-size: 13px;
	line-height: 1.5;
	color: var(--text-color1);
	max-height: 96px;
	overflow: hidden;
}

// EPUB 章内切片排版（分页模式下与 EpubView 滚动排版保持一致）
@mixin epub-content {
	:deep(p) {
		margin: var(--para-gap, 0.8em) 0;
		text-indent: var(--para-indent, 0em);
		word-break: break-word;
	}

	:deep(h1),
	:deep(h2),
	:deep(h3),
	:deep(h4),
	:deep(h5),
	:deep(h6) {
		margin: 1.2em 0 0.6em;
		text-align: center;
		font-weight: inherit;
		color: var(--page-fg, var(--text-c3));
	}

	:deep(img) {
		max-width: 100%;
		height: auto;
		display: block;
		margin: 1em auto;
	}

	:deep(blockquote) {
		margin: 1em 2em;
		opacity: 0.9;
	}

	:deep(ol),
	:deep(ul) {
		margin: 0.8em 0;
		padding-left: 2em;
	}

	:deep(a) {
		color: inherit;
		text-decoration: underline;
		cursor: default;
	}

	:deep(table) {
		border-collapse: collapse;
		margin: 1em 0;
	}

	:deep(td),
	:deep(th) {
		border: 1px solid var(--border-subtle);
		padding: 4px 8px;
	}

	:deep(hr) {
		border: none;
		border-top: 1px solid var(--border-subtle);
		margin: 1.5em auto;
		width: 60%;
	}

	::selection {
		background: var(--selected-color);
	}

	:deep(.xy-highlight) {
		background: color-mix(in srgb, var(--accent) 35%, transparent);
		border-radius: 2px;
		padding: 0 1px;
	}
}

.sheet-body {
	&.epub-body {
		@include epub-content;
	}
}

.pager-measure {
	&.epub-body {
		@include epub-content;
	}
}

// 移动端阅读页：去掉书页边框 / 书脊阴影 / 折页光效，文字贴近屏幕边缘（保留少量默认边距）；
// 章题移到左上角、页脚简化为「当前页 / 本章总页数」靠右下，均用弱化灰度色调
.View.mobile-flat {
	.book-stage {
		padding: 10px 12px 6px;
	}

	.edge-cover {
		display: none;
	}

	.book {
		flex: 1 1 100%;
		width: 100%;
		max-width: 100%;
	}

	.sheet {
		border: none;
		border-radius: 0;
		box-shadow: none;
	}

	.sheet-inner {
		background: var(--page-bg);
	}

	.fold-glint {
		display: none;
	}

	.running-head {
		height: auto;
		min-height: 18px;
		padding: 2px 2px 6px;
		text-align: left;
		letter-spacing: 0.04em;
		font-size: 11px;
		color: var(--text-color1);
		opacity: 0.8;
	}

	.sheet-body {
		padding: 2px min(var(--reading-pad, 32px), 18px) 6px;
	}

	.running-foot {
		display: flex;
		justify-content: flex-end;
		align-items: center;
		height: auto;
		min-height: 0;
		// 右下角页码：留足边距，避免被手机圆角 / 手势条遮挡
		padding: 4px 14px 10px;

		.rest {
			display: none;
		}

		.pg {
			font-size: 11px;
			letter-spacing: 0.04em;
			color: var(--text-color1);
			opacity: 0.8;
		}
	}
}

.turn-zone {
	position: absolute;
	top: 0;
	bottom: 0;
	width: 72px;
	z-index: 4;
	cursor: pointer;

	&.left {
		left: 0;
		cursor: w-resize;
	}

	&.right {
		right: 0;
		cursor: e-resize;
	}
}
</style>
