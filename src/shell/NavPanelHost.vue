<script setup lang="ts">
import { type Component, computed } from 'vue';
import HistoryPanel from '../components/LeftSidebar/HistoryPanel.vue';
import DiscoverPanel from '../components/LeftSidebar/DiscoverPanel.vue';
import AppSettingsPanel from '../components/LeftSidebar/AppSettingsPanel.vue';
import Catalogue from '../components/LeftSidebar/Catalogue.vue';
import BookmarkSidebar from '../components/LeftSidebar/BookmarkSidebar.vue';
import FindPanel from '../components/LeftSidebar/FindPanel.vue';
import type { NavTab } from '../store/layout';

const props = defineProps<{
	tab: NavTab;
}>();

type PanelEntry = { component: Component; props?: Record<string, unknown> };

const active_panel = computed((): PanelEntry | null => {
	switch (props.tab) {
		case 'library':
			return { component: HistoryPanel, props: { variant: 'shelf' } };
		case 'history':
			return { component: HistoryPanel, props: { variant: 'history' } };
		case 'discover':
			return { component: DiscoverPanel };
		case 'bookmark':
			return { component: BookmarkSidebar };
		case 'settings':
			return { component: AppSettingsPanel };
		case 'toc':
			return { component: Catalogue };
		case 'find':
			return { component: FindPanel };
		default:
			return null;
	}
});
</script>

<template>
	<div class="nav-panel-host-root">
		<component
			v-if="active_panel"
			:is="active_panel.component"
			:key="tab"
			v-bind="active_panel.props"
		/>
	</div>
</template>

<style scoped>
.nav-panel-host-root {
	height: 100%;
	min-height: 0;
	display: flex;
	flex-direction: column;
}
</style>