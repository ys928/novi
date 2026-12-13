<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElIcon, ElMessageBox } from 'element-plus';
import { ArrowLeft, Tickets, Search, CollectionTag, Setting } from '@element-plus/icons-vue';
import ReaderControls from '../components/ReaderControls.vue';
import { useNovelStore } from '../store/novel';
import { useReaderStore } from '../store/reader';
import { useLayoutStore } from '../store/layout';
import { useShowStore } from '../store/show';

const { t } = useI18n();
const novel_store = useNovelStore();
const reader_store = useReaderStore();
const layout_store = useLayoutStore();
const show_store = useShowStore();

// 章节标题：TXT 用 show_chapter，EPUB 用目录中当前 spine 的标题（与 TopBar 同源）
const chapter_title = computed(() => {
	if (!novel_store.isopen) return '';
	if (novel_store.format === 'epub') {
		return novel_store.cata.find((c) => c.idx === novel_store.cur_ch_idx)?.title || t('common.unnamedChapter');
	}
	return novel_store.show_chapter.title || t('common.unnamedChapter');
});

// 书籍级菜单：目录 / 正文搜索 / 书签 / 阅读设置
// 仅承载书籍相关入口，不包含应用层 Tab（书架 / 历史 / 应用设置走底栏）
const menu_items = [
	{ id: 'toc', icon: Tickets, labelKey: 'nav.toc' },
	{ id: 'find', icon: Search, labelKey: 'nav.find' },
	{ id: 'bookmark', icon: CollectionTag, labelKey: 'nav.bookmark' },
	{ id: 'settings', icon: Setting, labelKey: 'readingSettings.title' },
] as const;

type MenuId = (typeof menu_items)[number]['id'];

function on_menu_click(id: MenuId) {
	if (id === 'settings') {
		reader_store.set_settings_open(true);
		return;
	}
	if (id === 'toc') layout_store.open_secondary('toc');
	if (id === 'find') layout_store.open_secondary('find');
	if (id === 'bookmark') layout_store.open_secondary('bookmark');
}

// 返回书架：退出阅读态，回到应用壳（底部 Tab 书架）
async function back_to_shelf() {
	try {
		await ElMessageBox.confirm(t('book.closeConfirm'), t('book.closeConfirmTitle'), {
			confirmButtonText: t('book.closeBtn'),
			cancelButtonText: t('common.cancel'),
			type: 'warning',
		});
	} catch {
		return;
	}
	await novel_store.close();
	show_store.set_prompt(true);
	reader_store.set_chrome(false);
	reader_store.set_settings_open(false);
	layout_store.open_secondary('library');
}
</script>

<template>
	<!--
		书籍级阅读菜单（移动端专属）：浮动覆盖层，不挤占正文排版，
		显隐由点击正文切换（reader store），应用层顶栏 / 底部 Tab 在阅读态被 MobileShell 隐藏
	-->
	<div class="MobileReaderChrome" :aria-hidden="!reader_store.chromeVisible">
		<Transition name="chrome-slide-top">
			<header v-show="reader_store.chromeVisible" class="chrome-top" role="toolbar" :aria-label="t('readerChrome.aria')">
				<button class="icon-btn" :title="t('readerChrome.back')" @click="back_to_shelf">
					<el-icon size="20"><ArrowLeft /></el-icon>
				</button>
				<div class="titles">
					<span class="book-name">{{ novel_store.name }}</span>
					<span class="chapter-name" :title="chapter_title">{{ chapter_title }}</span>
				</div>
				<button
					class="icon-btn"
					:title="t('nav.toc')"
					@click="layout_store.open_secondary('toc')"
				>
					<el-icon size="18"><Tickets /></el-icon>
				</button>
				<button
					class="icon-btn"
					:title="t('nav.find')"
					@click="layout_store.open_secondary('find')"
				>
					<el-icon size="18"><Search /></el-icon>
				</button>
			</header>
		</Transition>

		<Transition name="chrome-slide-bottom">
			<div v-show="reader_store.chromeVisible" class="chrome-bottom" role="toolbar" :aria-label="t('readerChrome.aria')">
				<div class="menu-row">
					<button v-for="item in menu_items" :key="item.id" class="menu-btn" @click="on_menu_click(item.id)">
						<el-icon :size="20"><component :is="item.icon" /></el-icon>
						<span class="menu-label">{{ t(item.labelKey) }}</span>
					</button>
				</div>
				<ReaderControls class="chrome-progress" />
			</div>
		</Transition>
	</div>
</template>

<style scoped lang="scss">
.MobileReaderChrome {
	position: absolute;
	inset: 0;
	z-index: 20;
	pointer-events: none;
}

.chrome-top {
	pointer-events: auto;
	position: absolute;
	top: 0;
	left: 0;
	right: 0;
	display: flex;
	align-items: center;
	gap: 2px;
	min-height: 52px;
	padding: 0 6px;
	background: var(--base-bgc);
	border-bottom: 1px solid var(--border-color);
	box-shadow: var(--shadow-sm);

	.icon-btn {
		flex-shrink: 0;
		width: var(--tap-min, 44px);
		height: var(--tap-min, 44px);
		border: none;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--text-color1);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		transition:
			background-color 0.15s var(--ease),
			color 0.15s var(--ease);

		&:active {
			background: var(--hover-color);
			color: var(--text-color);
		}
	}

	.titles {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 1px;
		padding: 0 4px;

		.book-name {
			font-size: 14px;
			font-weight: 500;
			color: var(--text-color);
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.chapter-name {
			font-size: 11px;
			color: var(--text-color1);
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
	}
}

.chrome-bottom {
	pointer-events: auto;
	position: absolute;
	left: 0;
	right: 0;
	bottom: 0;
	background: var(--base-bgc);
	border-top: 1px solid var(--border-color);
	box-shadow: var(--shadow-sm);
	padding-bottom: env(safe-area-inset-bottom, 0px);

	.menu-row {
		display: flex;
		align-items: stretch;
		padding: 4px 8px;
		border-bottom: 1px solid var(--border-subtle);
	}

	.menu-btn {
		flex: 1 1 0;
		min-width: 0;
		min-height: 52px;
		padding: 4px;
		border: none;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--text-color1);
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 3px;
		cursor: pointer;
		transition:
			color 0.15s var(--ease),
			background-color 0.15s var(--ease);

		.menu-label {
			font-size: 10px;
			line-height: 1.2;
			max-width: 100%;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		&:active {
			background: var(--hover-color);
			color: var(--text-color);
		}
	}

	// 章节进度条：移动端放大触控目标
	.chrome-progress {
		height: auto;
		min-height: 44px;
		padding: 6px 12px;
		// 菜单行已有分隔线，去掉 ReaderControls 自带的 border-top 避免双线
		border-top: none;

		:deep(.ch-btn) {
			padding: 8px 10px;
			font-size: 12px;
		}

		:deep(.chapter) {
			font-size: 12px;
		}

		:deep(.progress) {
			height: 20px;
		}

		:deep(.pct) {
			font-size: 12px;
		}
	}
}

.chrome-slide-top-enter-active,
.chrome-slide-top-leave-active {
	transition:
		opacity 0.2s var(--ease),
		transform 0.2s var(--ease);
}

.chrome-slide-top-enter-from,
.chrome-slide-top-leave-to {
	opacity: 0;
	transform: translateY(-100%);
}

.chrome-slide-bottom-enter-active,
.chrome-slide-bottom-leave-active {
	transition:
		opacity 0.2s var(--ease),
		transform 0.2s var(--ease);
}

.chrome-slide-bottom-enter-from,
.chrome-slide-bottom-leave-to {
	opacity: 0;
	transform: translateY(100%);
}
</style>
