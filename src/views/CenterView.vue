<script setup lang="ts">
import View from '../components/Center/View.vue';
import EpubView from '../components/Center/EpubView.vue';
import TxtScrollView from '../components/Center/TxtScrollView.vue';
import ShowInfo from '../components/Center/ShowInfo.vue';
import { computed, ref, onMounted, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { event } from '@tauri-apps/api';
import { useShowStore } from '../store/show';
import { useStyleStore } from '../store/style';
import { useCursorStore } from '../store/cursor';
import { useNovelStore } from '../store/novel';
import { useReaderStore } from '../store/reader';
import { Novel } from '../api/novel';
import { resolve_books_for_open } from '../composables/useBookImport';
import { useHotkeys } from '../composables/useHotkeys';
import { ElMessage, ElMessageBox } from 'element-plus';
import * as dialog from '../platform/dialog';
import { platform_features } from '../platform/features';
import TtsPlayerBar from '../components/TtsPlayerBar.vue';
import { useTtsStore } from '../store/tts';

const { t } = useI18n();
const show_store = useShowStore();
const cursor_store = useCursorStore();
const novel_store = useNovelStore();
const style_store = useStyleStore();
const reader_store = useReaderStore();
const tts_store = useTtsStore();
const div_center_panel = ref();

let unlisten_drag_drop: (() => void) | null = null;

// M3：阅读器按「格式 × 阅读模式」选择
// - txt + 分页 → 3D 翻页（View）；txt + 滚动 → TxtScrollView
// - epub + 滚动 → EpubView（EPUB 主路径）；epub + 分页 → 章内切片 + 3D 外壳（View）
const reader_kind = computed(() => {
	const mode = style_store.reading_mode;
	if (novel_store.format === 'epub') {
		return mode === 'scroll' ? 'epub-scroll' : 'epub-paged';
	}
	return mode === 'scroll' ? 'txt-scroll' : 'txt-paged';
});

// 文件级快捷键（Ctrl+O / Ctrl+X）与拖拽打开对所有阅读格式通用，
// 放在 CenterView 以免阅读组件按格式切换时丢失监听。
// P1-4：快捷键统一走 useHotkeys 注册表（Esc 退专注已由全局注册表处理）
const { register } = useHotkeys();

if (platform_features.desktopHotkeys) {
	register({
		id: 'app.open-book',
		keys: 'Ctrl+O',
		combo: { key: 'o', ctrl: true },
		handler: () => void open_book_dialog(),
	});

	register({
		id: 'app.close-book',
		keys: 'Ctrl+X',
		combo: { key: 'x', ctrl: true },
		handler: () => void close_book_confirm(),
	});

	register({
		id: 'reader.tts-toggle',
		keys: 'Ctrl+Shift+L',
		combo: { key: 'l', ctrl: true, shift: true },
		handler: () => {
			if (!novel_store.isopen) return;
			void tts_store.toggle_play();
		},
	});
}

async function open_book_dialog() {
	await open_imported_paths();
}

/** 走统一导入向导，入库后打开第一本（按路径排序） */
async function open_imported_paths(initialSelections?: string[]) {
	const files = await resolve_books_for_open(initialSelections);
	if (!files || files.length === 0) return;

	const { resolved_paths } = await Novel.add_book_files(files);
	if (resolved_paths.length === 0) {
		ElMessage.warning(t('book.openFailed'));
		return;
	}
	if (resolved_paths.length > 1) {
		ElMessage.success(t('book.addedCount', { n: resolved_paths.length }));
	}
	await fun_open_book(resolved_paths[0]);
}

async function close_book_confirm() {
	const ret = await ElMessageBox.confirm(t('book.closeConfirm'), t('book.closeConfirmTitle'), {
		confirmButtonText: t('book.closeBtn'),
		cancelButtonText: t('common.cancel'),
		type: 'warning',
	});
	if (ret == 'confirm') {
		await novel_store.close();
		show_store.set_prompt(true);
		ElMessage.success(t('book.closed'));
	}
}

async function fun_open_book(path: string) {
	const b = await Novel.path_exists(path);
	if (!b) {
		await dialog.message(t('book.fileNotFound'), { title: t('book.openFailed'), kind: 'warning' });
		return;
	}
	const lower = path.toLowerCase();
	if (lower.endsWith('.txt') || lower.endsWith('.epub')) {
		await novel_store.open(path);
	} else {
		await dialog.message(t('book.unsupportedType'), { title: t('book.openFailed'), kind: 'warning' });
	}
}

// M5 沉浸式：单击阅读区切换顶栏 / 侧栏 / 状态栏；Esc 退出
// 移动端无专注模式切换：单击正文切换书籍级顶栏 / 底部菜单（reader store）
// 忽略交互元素（翻页热区 / 右键菜单 / 输入控件）与文本选择时的点击
function on_center_click(e: MouseEvent) {
	const target = e.target instanceof HTMLElement ? e.target : null;
	if (!target) return;
	if (
		target.closest(
			'.turn-zone, .ctx-menu, .selection-action-menu, .el-dialog, .el-message-box, button, a, input, textarea',
		)
	) {
		return;
	}
	if (window.getSelection()?.toString()) return;
	if (platform_features.touchChrome) {
		reader_store.toggle_chrome();
	} else {
		show_store.toggle_immersive();
	}
}

onMounted(async () => {
	div_center_panel.value.addEventListener('mouseenter', () => {
		if (cursor_store.need_change) {
			cursor_store.set_style('text');
		}
	});

	if (platform_features.fileDrop) {
		event
			.listen<Array<string>>('tauri://drag-drop', (e) => {
				const paths = (e.payload as { paths?: string[] }).paths;
				if (!paths || paths.length === 0) return;
				void open_imported_paths(paths);
			})
			.then((unlisten) => {
				unlisten_drag_drop = unlisten;
			});
	}
});

onUnmounted(() => {
	unlisten_drag_drop?.();
	unlisten_drag_drop = null;
});
</script>

<template>
	<div class="CenterView" ref="div_center_panel" v-loading="show_store.show_loading" @click="on_center_click">
		<div class="reader-stage">
			<!-- P0-5：正文列居中且宽度受控（--reading-w + 页边距），
			     应用背景与阅读纸张背景分区呈现 -->
			<div class="reader-column">
				<TxtScrollView v-if="reader_kind === 'txt-scroll'" />
				<EpubView v-else-if="reader_kind === 'epub-scroll'" />
				<View v-else />
				<TtsPlayerBar v-if="novel_store.isopen" />
			</div>
		</div>
		<!-- 移动端：底栏即可进书架导入，不再叠欢迎层（易在关面板时误触露出） -->
		<ShowInfo
			v-show="show_store.show_prompt && platform_features.desktopHotkeys"
			@open-book="() => open_imported_paths()"
		/>
	</div>
</template>

<style scoped lang="scss">
.CenterView {
	position: relative;
	flex: 1;
	min-width: 0;
	height: 100%;
	background: var(--base-bgc1);

	.reader-stage {
		height: 100%;
		display: flex;
		justify-content: center;
	}

	.reader-column {
		height: 100%;
		width: min(100%, calc(var(--reading-w, 780px) + 2 * var(--reading-pad, 40px)));
		min-width: 0;
		background: var(--page-bg);
		box-shadow: var(--shadow-sm);
		display: flex;
		flex-direction: column;

		:deep(.TxtScrollView),
		:deep(.EpubView),
		:deep(.View) {
			flex: 1;
			min-height: 0;
		}
	}
}
</style>
