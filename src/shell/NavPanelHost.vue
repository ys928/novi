<script setup lang="ts">
import HistoryPanel from '../components/LeftSidebar/HistoryPanel.vue';
import DiscoverPanel from '../components/LeftSidebar/DiscoverPanel.vue';
import AppSettingsPanel from '../components/LeftSidebar/AppSettingsPanel.vue';
import Catalogue from '../components/LeftSidebar/Catalogue.vue';
import BookmarkSidebar from '../components/LeftSidebar/BookmarkSidebar.vue';
import FindPanel from '../components/LeftSidebar/FindPanel.vue';
import type { NavTab } from '../store/layout';

defineProps<{
	tab: NavTab;
}>();
</script>

<template>
	<HistoryPanel v-if="tab === 'library'" variant="shelf" />
	<DiscoverPanel v-else-if="tab === 'discover'" />
	<HistoryPanel v-else-if="tab === 'history'" variant="history" />
	<BookmarkSidebar v-else-if="tab === 'bookmark'" />
	<AppSettingsPanel v-else-if="tab === 'settings'" />
	<Catalogue v-else-if="tab === 'toc'" />
	<FindPanel v-else-if="tab === 'find'" />
</template>