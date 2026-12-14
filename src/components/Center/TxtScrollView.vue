<script setup lang="ts">
import { Ref, computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useNovelStore } from '../../store/novel';
import { useStyleStore } from '../../store/style';
import { useShowStore } from '../../store/show';
import { useAutoReadStore } from '../../store/autoread';
import { useTtsReader } from '../../composables/useTtsReader';
import { useTtsStore } from '../../store/tts';
import { useLayoutStore } from '../../store/layout';
import { useHotkeys } from '../../composables/useHotkeys';
import { useAppShell } from '../../composables/useAppShell';
import { Bookmark } from '../../api/novel';
import { ElMessage, ElInput, ElDialog, ElButton } from 'element-plus';
import {
	chapterHighlights,
	highlightSegmentHtml,
	lineCharStarts,
	segmentHighlightRanges,
	txtBookmarkFromSelection,
} from '../../reader/highlights';
import { useHighlightCapture, getCurrentDateTime, generateUUID } from '../../composables/useHighlightCapture';
import SelectionActionMenu from './SelectionActionMenu.vue';
import { stripCountFor } from '../../reader/indent';

const SAVE_DEBOUNCE_MS = 500;
const RESIZE_WAIT_MS = 200;
const CHROME_SETTLE_MS = 320;
const TOP_MARGIN_PX = 8;
const ARROW_STEP_PX = 64;
const PAGE_STEP_RATIO = 0.9;

const { t } = useI18n();
const novel_store = useNovelStore();
const style_store = useStyleStore();
const show_store = useShowStore();
const layout_store = useLayoutStore();
// 移动端：正文贴近屏幕边缘（保留少量默认边距），章题左对齐弱化
const { isMobile } = useAppShell();

const scroller = ref() as Ref<HTMLElement>;

let saveTimer: number | undefined;
let resizeTimer: number | undefined;
let resizeObserver: ResizeObserver | null = null;
let chromeSettleTimer: number | undefined;
let programmaticScroll = false;
// 待恢复的行号（打开续读 / 目录、书签跳转时置位）；负值表示恢复到章末
let pending_line: number | null = null;

const chapter_title = computed(() => novel_store.show_chapter.title || t('common.unnamedChapter'));

const line_starts = computed(() => lineCharStarts(novel_store.show_chapter.lines));
const chapter_hl = computed(() => chapterHighlights(novel_store.highlight, novel_store.cur_ch_idx));

function tts_active_line(i: number): boolean {
	const u = tts_store.active_utterance;
	return u != null && u.line != null && u.line === i;
}

function on_read_selection() {
	const root = txt_content_root();
	const sel = window.getSelection();
	const text = sel?.toString().trim() ?? '';
	if (!text && root) return;
	void tts_store.speak_selection(text);
}

function line_html(lineIndex: number, text: string): string {
	// 负缩进：剥离行首空白后展示；高亮区间按剥离量平移到展示文本坐标
	const s = stripCountFor(text, style_store.text_indent);
	const display = text.slice(s);
	const start = (line_starts.value[lineIndex] ?? 0) + s;
	const end = (line_starts.value[lineIndex] ?? 0) + text.length;
	const local = segmentHighlightRanges(start, end, chapter_hl.value);
	return highlightSegmentHtml(display, local);
}

const {
	show_dialog: highlight_dialog,
	draft_label: highlight_label,
	draft_preview: highlight_preview,
	begin_highlight,
	confirm_highlight,
	cancel_highlight,
} = useHighlightCapture(() => scroller.value?.querySelector('.txt-content') as HTMLElement | null);

const show_edit_remark = ref(false);

function txt_content_root(): HTMLElement | null {
	return scroller.value?.querySelector('.txt-content') as HTMLElement | null;
}
const bookmark_form = reactive({
	id: '',
	chapter: 0,
	line: 0,
	label: '',
	datetime: '',
	content: '',
	cfi: null as string | null,
});

onMounted(() => {
	novel_store.set_jump_fun(fun_jump);
	void nextTick().then(() => restore_pending());
	const sc = scroller.value;
	if (sc) {
		resizeObserver = new ResizeObserver(() => {
			if (programmaticScroll || !novel_store.isopen) return;
			const line = top_line_at_viewport();
			if (resizeTimer) clearTimeout(resizeTimer);
			resizeTimer = window.setTimeout(() => {
				void restore_top_line(line);
			}, RESIZE_WAIT_MS);
		});
		resizeObserver.observe(sc);
	}
});

watch(
	() => layout_store.focusMode,
	() => {
		if (!novel_store.isopen || novel_store.format !== 'txt') return;
		const line = top_line_at_viewport();
		if (chromeSettleTimer) clearTimeout(chromeSettleTimer);
		chromeSettleTimer = window.setTimeout(() => {
			void restore_top_line(line);
		}, CHROME_SETTLE_MS);
	},
);

onUnmounted(() => {
	resizeObserver?.disconnect();
	if (resizeTimer) clearTimeout(resizeTimer);
	if (chromeSettleTimer) clearTimeout(chromeSettleTimer);
	if (saveTimer) clearTimeout(saveTimer);
	// P2-7：注销自动阅读步进
	unregister_auto_step();
});

// P2-7：自动阅读步进（滚动模式：匀速向下滚一屏的 12%，到章末自动进入下一章）
const auto_read_store = useAutoReadStore();
const tts_store = useTtsStore();
useTtsReader({ format: 'txt', scrollToLine: (line) => void scroll_to_line(line) });
const unregister_auto_step = auto_read_store.register_step(() => {
	const sc = scroller.value;
	if (!sc) return;
	const atBottom = sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2;
	if (atBottom) {
		void turn_chapter('next');
	} else {
		sc.scrollBy({ top: Math.max(48, sc.clientHeight * 0.12), behavior: 'smooth' });
	}
});

watch(
	() => novel_store.show_chapter,
	() => {
		void nextTick().then(() => restore_pending());
	},
);

// 章节内容更新后：恢复待恢复行号（跳转/续读），否则回到顶部
async function restore_pending() {
	if (!scroller.value) return;
	const line = pending_line ?? novel_store.cur_line_idx;
	pending_line = null;
	programmaticScroll = true;
	await scroll_to_line(line);
	await nextTick();
	programmaticScroll = false;
	update_position();
}

async function scroll_to_line(line: number) {
	const sc = scroller.value;
	if (!sc) return;
	const els = line_els();
	if (!els.length) {
		sc.scrollTop = 0;
		return;
	}
	// 负值表示章末（上一章翻入时落到最后一行）
	const idx = line < 0 ? els.length - 1 : Math.min(line, els.length - 1);
	const el = els[idx];
	const scTop = sc.getBoundingClientRect().top;
	sc.scrollTop += el.getBoundingClientRect().top - scTop - TOP_MARGIN_PX;
}

function line_els(): HTMLElement[] {
	const sc = scroller.value;
	if (!sc) return [];
	return Array.from(sc.querySelectorAll<HTMLElement>('.line'));
}

/** 当前贴在视口顶部的段落行（与 TOP_MARGIN_PX 对齐） */
function top_line_at_viewport(): number {
	const sc = scroller.value;
	if (!sc) return 0;
	const anchorY = sc.scrollTop + TOP_MARGIN_PX;
	const els = line_els();
	let best = 0;
	let bestDist = Number.POSITIVE_INFINITY;
	for (const el of els) {
		const dist = Math.abs(el.offsetTop - anchorY);
		if (dist < bestDist) {
			bestDist = dist;
			best = Number(el.dataset.line ?? 0);
		}
	}
	return best;
}

async function restore_top_line(line: number) {
	programmaticScroll = true;
	await scroll_to_line(line);
	await nextTick();
	await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
	programmaticScroll = false;
	update_position();
}

// 当前可视区顶部所在的行号
function current_line(): number {
	const sc = scroller.value;
	if (!sc) return 0;
	const scTop = sc.getBoundingClientRect().top;
	const els = line_els();
	for (const el of els) {
		const r = el.getBoundingClientRect();
		if (r.bottom > scTop + 1) {
			return Number(el.dataset.line ?? 0);
		}
	}
	return Math.max(0, els.length - 1);
}

function update_position() {
	if (!novel_store.isopen || novel_store.format !== 'txt') return;
	const line = current_line();
	const ch = novel_store.cur_ch_idx;
	const total = Math.max(1, novel_store.chapter_line_counts.length);
	// 滚动模式没有「页」，状态栏按章节位置展示进度
	novel_store.set_pager_state({
		chapterPage: 1,
		chapterPageCount: 1,
		remainingPages: Math.max(0, total - ch - 1),
		bookPage: ch + 1,
		bookPages: total,
	});
	novel_store.set_line(line);
}

function on_scroll() {
	if (programmaticScroll) return;
	if (saveTimer) clearTimeout(saveTimer);
	saveTimer = window.setTimeout(() => update_position(), SAVE_DEBOUNCE_MS);
}

// P1-4：滚动阅读键统一走 useHotkeys 注册表。↑/↓ 行级滚动，PageUp/PageDown/←/→ 整屏滚动，
// Space 整屏下滚；到章节边界时切换章节。输入保护与修饰键匹配由注册表处理。
const { register } = useHotkeys();

register({
	id: 'reader.txt-scroll.down',
	keys: '↓',
	combo: { key: 'ArrowDown' },
	handler: () => void scroll_key_action('ArrowDown'),
});
register({
	id: 'reader.txt-scroll.up',
	keys: '↑',
	combo: { key: 'ArrowUp' },
	handler: () => void scroll_key_action('ArrowUp'),
});
register({
	id: 'reader.txt-scroll.page-down',
	combo: { key: 'PageDown' },
	handler: () => void scroll_key_action('PageDown'),
});
register({
	id: 'reader.txt-scroll.right',
	combo: { key: 'ArrowRight' },
	handler: () => void scroll_key_action('ArrowRight'),
});
register({
	id: 'reader.txt-scroll.page-up',
	combo: { key: 'PageUp' },
	handler: () => void scroll_key_action('PageUp'),
});
register({
	id: 'reader.txt-scroll.left',
	combo: { key: 'ArrowLeft' },
	handler: () => void scroll_key_action('ArrowLeft'),
});
register({
	id: 'reader.txt-scroll.space',
	combo: { key: ' ' },
	skipInteractive: true,
	handler: () => void scroll_key_action('PageDown'),
});

// 键盘滚动；到章节边界时切换章节
function scroll_key_action(key: string) {
	if (!novel_store.isopen || novel_store.format !== 'txt') return;
	const sc = scroller.value;
	if (!sc) return;
	const atBottom = sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2;
	const atTop = sc.scrollTop <= 2;
	if (key === 'ArrowDown') {
		if (atBottom) {
			void turn_chapter('next');
		} else {
			sc.scrollBy({ top: ARROW_STEP_PX });
		}
	} else if (key === 'ArrowUp') {
		if (atTop) {
			void turn_chapter('prev');
		} else {
			sc.scrollBy({ top: -ARROW_STEP_PX });
		}
	} else if (key === 'PageDown' || key === 'ArrowRight') {
		if (atBottom) {
			void turn_chapter('next');
		} else {
			sc.scrollBy({ top: sc.clientHeight * PAGE_STEP_RATIO });
		}
	} else if (key === 'PageUp' || key === 'ArrowLeft') {
		if (atTop) {
			void turn_chapter('prev');
		} else {
			sc.scrollBy({ top: -sc.clientHeight * PAGE_STEP_RATIO });
		}
	}
}

async function turn_chapter(dir: 'next' | 'prev') {
	// 先置恢复目标，章节加载触发的 watch 会消费它（负值 = 章末）
	pending_line = dir === 'next' ? 0 : -1;
	const moved = dir === 'next' ? await novel_store.next_chapter() : await novel_store.prev_chapter();
	if (!moved) {
		pending_line = null;
		ElMessage.warning(dir === 'next' ? t('reader.lastChapter') : t('reader.firstChapter'));
	}
}

// 目录 / 书签跳转统一入口
async function fun_jump(chap: number, line: number) {
	show_store.set_prompt(false);
	pending_line = line;
	await novel_store.set_show_chapter(chap);
}

function fun_add_bookmark() {
	const root = txt_content_root();
	if (!root) return;
	const anchor = txtBookmarkFromSelection(root, novel_store.show_chapter.lines);
	if (!anchor) {
		ElMessage.info(t('reader.selectTextFirst'));
		return;
	}
	bookmark_form.id = generateUUID();
	bookmark_form.chapter = novel_store.cur_ch_idx;
	bookmark_form.line = anchor.line;
	bookmark_form.datetime = getCurrentDateTime();
	bookmark_form.content = anchor.content;
	bookmark_form.cfi = null;
	show_edit_remark.value = true;
}

async function on_positive_click() {
	const mark: Bookmark = {
		id: bookmark_form.id,
		chapter: bookmark_form.chapter,
		line: bookmark_form.line,
		label: bookmark_form.label,
		datetime: bookmark_form.datetime,
		content: bookmark_form.content,
		cfi: bookmark_form.cfi,
	};
	await novel_store.add_bookmark(mark);
	bookmark_form.label = '';
	ElMessage.success(t('reader.bookmarkAdded'));
	show_edit_remark.value = false;
}

function on_negative_click() {
	show_edit_remark.value = false;
	ElMessage.info(t('reader.bookmarkCancelled'));
}
</script>

<template>
	<div class="TxtScrollView" :class="{ 'mobile-flat': isMobile }">
		<div class="scroll-stage" v-show="novel_store.isopen">
			<div class="txt-scroller" ref="scroller" @scroll="on_scroll">
				<div class="txt-page">
					<div class="txt-chapter-title">{{ chapter_title }}</div>
					<div class="txt-content" :style="style_store.style">
						<div
							v-for="(ln, i) in novel_store.show_chapter.lines"
							:key="i"
							class="line"
							:class="{ 'tts-active-line': tts_active_line(i) }"
							:data-line="i"
							:data-strip="stripCountFor(ln, style_store.text_indent)"
							v-html="line_html(i, ln)"
						/>
					</div>
				</div>
			</div>
		</div>
		<SelectionActionMenu
			:get-root="txt_content_root"
			@bookmark="fun_add_bookmark"
			@highlight="begin_highlight"
			@read-aloud="on_read_selection"
		/>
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
			<el-input :placeholder="$t('reader.bookmarkNoteOptional')" v-model="bookmark_form.label" />
			<template #footer>
				<div class="dialog-footer">
					<el-button @click="on_negative_click">{{ $t('common.cancel') }}</el-button>
					<el-button type="primary" @click="on_positive_click">{{ $t('common.confirm') }}</el-button>
				</div>
			</template>
		</el-dialog>
	</div>
</template>

<style scoped lang="scss">
.TxtScrollView {
	height: 100%;
	overflow: hidden;
	background: var(--page-bg);
}

// 移动端：正文贴近屏幕边缘（保留少量默认边距），章题左对齐并弱化灰度
.TxtScrollView.mobile-flat .txt-page {
	padding: 14px min(var(--reading-pad, 40px), 18px) 56px;
}

.TxtScrollView.mobile-flat .txt-chapter-title {
	text-align: left;
	margin-bottom: 12px;
	opacity: 0.8;
}

.scroll-stage {
	height: 100%;
}

.txt-scroller {
	height: 100%;
	overflow-y: auto;
	overflow-x: hidden;
}

.txt-page {
	max-width: var(--reading-w, 780px);
	margin: 0 auto;
	padding: 24px var(--reading-pad, 40px) 64px;
}

.txt-chapter-title {
	font-size: 12px;
	letter-spacing: 0.12em;
	color: var(--text-color1);
	text-align: center;
	margin-bottom: 18px;
	user-select: none;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.txt-content {
	color: var(--page-fg, var(--text-c3));
	// P1-1：正文对齐
	text-align: var(--para-align, left);

	.line {
		word-break: break-all;
		// 原样保留原文空白（半角空格 / Tab 不再被折叠），缩进完全由用户设置控制：
		// 正数 → CSS 额外缩进；负数 → 渲染层剥离行首空白；0 → 纯原文
		white-space: pre-wrap;
		// P1-1：段距 / 首行缩进走全局变量（设置抽屉即时生效）
		margin: var(--para-gap, 0.7em) 0;
		text-indent: var(--para-indent, 0em);
		user-select: text;
		-webkit-user-select: text;

		&.tts-active-line {
			background: color-mix(in srgb, var(--selected-color) 35%, transparent);
			border-radius: 4px;
		}

		&::selection {
			background: var(--selected-color);
			line-height: normal;
		}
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

:deep(.xy-highlight) {
	background: color-mix(in srgb, var(--accent) 35%, transparent);
	border-radius: 2px;
	padding: 0 1px;
}
</style>
