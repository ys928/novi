<script setup lang="ts">
import { computed, provide, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { storeToRefs } from 'pinia';
import { useLayoutStore } from '../store/layout';
import { useMobileOverlayStore } from '../store/mobileOverlay';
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
const { navTab } = storeToRefs(layout_store);
const overlay_store = useMobileOverlayStore();

const toolbar_end = ref<HTMLElement | null>(null);
const toolbar_search = ref<HTMLElement | null>(null);
provide(MOBILE_OVERLAY_TARGETS_KEY, { toolbarEnd: toolbar_end, toolbarSearch: toolbar_search });

const head_title = computed(() => {
	if (overlay_store.customTitle) return overlay_store.customTitle;
	return t(mobile_panel_title_key(navTab.value));
});

watch(navTab, () => overlay_store.set_custom_title(null));
</script>

<template>
	<div class="MobilePanelOverlay" role="dialog" :aria-label="head_title">
		<header class="overlay-head">
			<h2 class="title">{{ head_title }}</h2>
			<div ref="toolbar_end" class="head-actions" />
		</header>
		<div ref="toolbar_search" class="overlay-search" />
		<div class="overlay-body">
			<HistoryPanel v-if="navTab === 'library'" key="mobile-library" variant="shelf" />
			<HistoryPanel v-else-if="navTab === 'history'" key="mobile-history" variant="history" />
			<DiscoverPanel v-else-if="navTab === 'discover'" key="mobile-discover" />
			<BookmarkSidebar v-else-if="navTab === 'bookmark'" key="mobile-bookmark" />
			<AppSettingsPanel v-else-if="navTab === 'settings'" key="mobile-settings" />
			<Catalogue v-else-if="navTab === 'toc'" key="mobile-toc" />
			<FindPanel v-else-if="navTab === 'find'" key="mobile-find" />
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

	.overlay-head {
		flex-shrink: 0;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 48px;
		padding: 0 8px 0 16px;
		border-bottom: 1px solid var(--border-color);
		background: var(--base-bgc);

		.title {
			margin: 0;
			flex: 1;
			min-width: 0;
			font-size: 18px;
			font-weight: 600;
			color: var(--text-color);
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.head-actions {
			flex-shrink: 0;
			display: flex;
			align-items: center;
			gap: 2px;
			min-height: var(--tap-min, 44px);
		}
	}

	.overlay-search {
		flex-shrink: 0;
		&:empty {
			display: none;
		}
		&:not(:empty) {
			padding: 8px 12px;
			border-bottom: 1px solid var(--border-subtle);
			background: var(--base-bgc);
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
</style>