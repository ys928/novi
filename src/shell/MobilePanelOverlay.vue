<script setup lang="ts">
import { computed, provide, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { storeToRefs } from 'pinia';
import { ElIcon } from 'element-plus';
import { ArrowDown } from '@element-plus/icons-vue';
import { useLayoutStore } from '../store/layout';
import { useNovelStore } from '../store/novel';
import { useMobileOverlayStore } from '../store/mobileOverlay';
import { close_secondary_if_overlay } from '../composables/useOverlayNavigation';
import HistoryPanel from '../components/LeftSidebar/HistoryPanel.vue';
import DiscoverPanel from '../components/LeftSidebar/DiscoverPanel.vue';
import AppSettingsPanel from '../components/LeftSidebar/AppSettingsPanel.vue';
import Catalogue from '../components/LeftSidebar/Catalogue.vue';
import BookmarkSidebar from '../components/LeftSidebar/BookmarkSidebar.vue';
import FindPanel from '../components/LeftSidebar/FindPanel.vue';
import { mobile_panel_title_key } from './navModel';
import { MOBILE_OVERLAY_TARGETS_KEY } from './mobileOverlayTargets';

const { t } = useI18n();
const layout_store = useLayoutStore();
const novel_store = useNovelStore();
const { navTab } = storeToRefs(layout_store);
const overlay_store = useMobileOverlayStore();

// 阅读态打开的目录 / 搜索 / 书签：仿阅读设置抽屉，以底部半屏面板展示而非全屏覆盖，
// 上方保留正文可见，轻点遮罩即可回到阅读
const SHEET_TABS = new Set(['toc', 'find', 'bookmark']);
const sheet_mode = computed(() => novel_store.isopen && SHEET_TABS.has(navTab.value));

function close_panel() {
	close_secondary_if_overlay();
}

const toolbar_start = ref<HTMLElement | null>(null);
const toolbar_end = ref<HTMLElement | null>(null);
const toolbar_search = ref<HTMLElement | null>(null);
provide(MOBILE_OVERLAY_TARGETS_KEY, {
	toolbarStart: toolbar_start,
	toolbarEnd: toolbar_end,
	toolbarSearch: toolbar_search,
});

const head_title = computed(() => {
	if (overlay_store.customTitle) return overlay_store.customTitle;
	return t(mobile_panel_title_key(navTab.value));
});

watch(navTab, () => {
	overlay_store.set_custom_title(null);
	overlay_store.set_header_search_open(false);
});
</script>

<template>
	<div v-if="sheet_mode" class="sheet-backdrop" @click="close_panel"></div>
	<div class="MobilePanelOverlay" :class="{ 'as-sheet': sheet_mode }" role="dialog" :aria-label="head_title">
		<header class="overlay-head">
			<div ref="toolbar_start" class="head-start"></div>
			<div class="head-main">
				<h2 v-show="!overlay_store.headerSearchOpen" class="title">{{ head_title }}</h2>
				<div ref="toolbar_search" class="head-search"></div>
			</div>
			<div ref="toolbar_end" class="head-actions">
				<button v-if="sheet_mode" class="sheet-close" :title="t('common.close')" @click="close_panel">
					<el-icon size="18"><ArrowDown /></el-icon>
				</button>
			</div>
		</header>
		<div class="overlay-body">
			<KeepAlive :max="7">
				<HistoryPanel v-if="navTab === 'library'" key="mobile-library" variant="shelf" />
				<HistoryPanel v-else-if="navTab === 'history'" key="mobile-history" variant="history" />
				<DiscoverPanel v-else-if="navTab === 'discover'" key="mobile-discover" />
				<BookmarkSidebar v-else-if="navTab === 'bookmark'" key="mobile-bookmark" />
				<AppSettingsPanel v-else-if="navTab === 'settings'" key="mobile-settings" />
				<Catalogue v-else-if="navTab === 'toc'" key="mobile-toc" />
				<FindPanel v-else-if="navTab === 'find'" key="mobile-find" />
			</KeepAlive>
		</div>
	</div>
</template>

<style scoped lang="scss">
.MobilePanelOverlay {
	position: absolute;
	inset: 0;
	z-index: 30;
	display: flex;
	flex-direction: column;
	background: var(--surface);
	animation: overlay-enter 0.22s var(--ease);

	// 阅读态（目录 / 搜索 / 书签）：底部半屏面板，参考阅读设置抽屉 ——
	// 上方保留正文可见，四周留出呼吸空间，不再全屏铺满
	&.as-sheet {
		inset: auto 10px 10px;
		max-height: min(74dvh, 640px);
		border: 1px solid var(--border-color);
		border-radius: var(--radius-lg);
		box-shadow: var(--shadow-md);
		animation: sheet-enter 0.24s var(--ease);
		padding-bottom: env(safe-area-inset-bottom, 0px);

		.overlay-head {
			border-radius: var(--radius-lg) var(--radius-lg) 0 0;

			.title {
				font-size: 16px;
			}
		}

		.sheet-close {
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
	}

	.overlay-head {
		flex-shrink: 0;
		display: flex;
		align-items: center;
		gap: 4px;
		min-height: 52px;
		padding: 0 4px;
		border-bottom: 1px solid var(--border-color);
		background: var(--base-bgc);

		.head-start {
			flex-shrink: 0;
			display: flex;
			align-items: center;

			&:empty {
				display: none;
			}
		}

		.head-main {
			flex: 1;
			min-width: 0;
			display: flex;
			align-items: center;
			padding-left: 8px;
		}

		.title {
			margin: 0;
			flex: 1;
			min-width: 0;
			font-size: 20px;
			font-weight: 600;
			color: var(--text-color);
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.head-search {
			flex: 1;
			min-width: 0;

			&:empty {
				display: none;
			}
		}

		.head-actions {
			flex-shrink: 0;
			display: flex;
			align-items: center;
			gap: 2px;
			min-height: var(--tap-min, 44px);
			padding-right: 6px;
		}
	}

	.overlay-body {
		flex: 1;
		min-height: 0;
		overflow: hidden;
		display: flex;
		flex-direction: column;

		:deep(> *) {
			flex: 1;
			min-height: 0;
		}

		:deep(.panel-shell),
		:deep(.BookmarkSidebar),
		:deep(.HistoryPanelRoot) {
			height: 100%;
			min-height: 0;
		}

		:deep(.panel-shell > .panel-title) {
			display: none;
		}
	}
}

@keyframes overlay-enter {
	from {
		opacity: 0;
		transform: translateY(12px);
	}
	to {
		opacity: 1;
		transform: translateY(0);
	}
}

// 半屏面板自底部滑入
@keyframes sheet-enter {
	from {
		opacity: 0;
		transform: translateY(48px);
	}
	to {
		opacity: 1;
		transform: translateY(0);
	}
}

.sheet-backdrop {
	position: absolute;
	inset: 0;
	z-index: 29;
	background: rgba(0, 0, 0, 0.32);
	animation: backdrop-fade 0.2s var(--ease);
}

@keyframes backdrop-fade {
	from {
		opacity: 0;
	}
	to {
		opacity: 1;
	}
}
</style>
