<script setup lang="ts">
import { computed } from 'vue';
import TopBar from '../components/TopBar.vue';
import MobileBottomNav from './MobileBottomNav.vue';
import MobilePanelOverlay from './MobilePanelOverlay.vue';
import MobileReaderChrome from './MobileReaderChrome.vue';
import { useLayoutStore } from '../store/layout';
import { useNovelStore } from '../store/novel';

defineProps<{
	chromeTop: boolean;
}>();

const layout_store = useLayoutStore();
const novel_store = useNovelStore();

// 状态分层：应用壳（书架 / 底部 Tab / 应用顶栏）vs 书籍本身（阅读态）
// 安卓端默认即专注模式：打开书后进入全屏阅读 ——
// 应用层顶栏与底部 Tab 隐藏，由书籍级 MobileReaderChrome（点击正文唤出）接管
const reading = computed(() => novel_store.isopen);
</script>

<template>
	<TopBar v-show="chromeTop && !reading" class="mobile-top" />
	<div class="MobileMainPanel">
		<router-view v-slot="{ Component }">
			<component :is="Component" />
		</router-view>
		<MobilePanelOverlay v-if="layout_store.secondaryOpen" />
		<slot name="drawer" />
		<MobileReaderChrome v-if="reading" />
	</div>
	<MobileBottomNav v-show="!reading" />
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
