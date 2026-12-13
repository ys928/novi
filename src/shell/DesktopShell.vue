<script setup lang="ts">
import TopBar from '../components/TopBar.vue';
import ReaderControls from '../components/ReaderControls.vue';

defineProps<{
	chromeTop: boolean;
	chromeBottom: boolean;
}>();
</script>

<template>
	<TopBar v-show="chromeTop" />
	<div class="DesktopMainPanel">
		<router-view name="LeftSidebar" v-slot="{ Component }">
			<component :is="Component" v-show="chromeTop" />
		</router-view>
		<router-view v-slot="{ Component }">
			<component :is="Component" />
		</router-view>
		<slot name="drawer" />
	</div>
	<ReaderControls v-show="chromeBottom" />
</template>

<style scoped lang="scss">
.DesktopMainPanel {
	flex: 1;
	min-height: 0;
	width: 100%;
	display: flex;
	background: var(--base-bgc1);
}
</style>
