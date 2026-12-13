<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useLayoutStore } from '../store/layout';
import { Close } from '@element-plus/icons-vue';
import { ElIcon } from 'element-plus';
import NavPanelHost from './NavPanelHost.vue';
import { mobile_panel_title_key } from './navModel';

const { t } = useI18n();
const layout_store = useLayoutStore();

function close() {
	layout_store.close_secondary();
}
</script>

<template>
	<div class="MobilePanelOverlay" role="dialog" :aria-label="t(mobile_panel_title_key(layout_store.navTab))">
		<header class="overlay-head">
			<h2 class="title">{{ t(mobile_panel_title_key(layout_store.navTab)) }}</h2>
			<button type="button" class="close-btn" :title="$t('common.close')" @click="close">
				<el-icon :size="20"><Close /></el-icon>
			</button>
		</header>
		<div class="overlay-body">
			<NavPanelHost :tab="layout_store.navTab" />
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
			font-size: 16px;
			font-weight: 500;
			color: var(--text-color);
		}

		.close-btn {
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

			&:active {
				background: var(--hover-color);
			}
		}
	}

	.overlay-body {
		flex: 1;
		min-height: 0;
		overflow: hidden;

		:deep(.panel-shell),
		:deep(.BookmarkSidebar) {
			height: 100%;
			min-height: 0;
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