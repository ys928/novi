<script setup lang="ts">
import TopBar from '../components/TopBar.vue';
import ReaderControls from '../components/ReaderControls.vue';
import MobileBottomNav from './MobileBottomNav.vue';
import MobilePanelOverlay from './MobilePanelOverlay.vue';
import { useLayoutStore } from '../store/layout';

defineProps<{
	chromeTop: boolean;
	chromeBottom: boolean;
}>();

const layout_store = useLayoutStore();
</script>

<template>
	<TopBar v-show="chromeTop" class="mobile-top" />
	<div class="MobileMainPanel">
		<router-view v-slot="{ Component }">
			<component :is="Component" />
		</router-view>
		<MobilePanelOverlay v-if="layout_store.secondaryOpen" :key="layout_store.navTab" />
		<slot name="drawer" />
	</div>
	<ReaderControls v-show="chromeBottom && !layout_store.secondaryOpen" class="mobile-reader-bar" />
	<MobileBottomNav v-show="!layout_store.focusMode" />
</template>

<style scoped lang="scss">
.MobileMainPanel {
	flex: 1;
	min-height: 0;
	width: 100%;
	position: relative;
	display: flex;
	flex-direction: column;
	background: var(--base-bgc1);
}

.mobile-top :deep(.TopBar) {
	padding-top: 0;
}
</style>