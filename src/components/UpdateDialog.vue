<script setup lang="ts">
// 应用更新弹窗：展示新版本与更新说明，确认后桌面端应用内安装、移动端跳浏览器下载
import { computed } from 'vue';
import { ElButton, ElDialog, ElProgress } from 'element-plus';
import { Right } from '@element-plus/icons-vue';
import { useI18n } from 'vue-i18n';
import {
	update_dialog_open,
	update_info_ref,
	update_downloading,
	update_downloaded,
	update_total,
	install_update,
	dismiss_update_dialog,
	skip_update_version,
} from '../composables/useUpdater';
import { platform_features } from '../platform/features';

const { t } = useI18n();
const info = update_info_ref;
const downloading = update_downloading;

// 下载进度百分比（total 未知时走 indeterminate）
const percent = computed(() => {
	const tot = update_total.value;
	if (!tot) return 0;
	return Math.min(100, Math.round((update_downloaded.value / tot) * 100));
});
const has_total = computed(() => !!update_total.value);

// 人类可读的下载量（B → MB）
function mb(bytes: number | null): string {
	if (!bytes) return '0 MB';
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const progress_label = computed(() => {
	const tot = update_total.value;
	if (tot) return t('update.progressKnown', { got: mb(update_downloaded.value), total: mb(tot) });
	return t('update.progressUnknown', { got: mb(update_downloaded.value) });
});

const install_label = computed(() =>
	info.value?.can_auto_install && platform_features.autoUpdateInstall ? t('update.install') : t('update.openPage'),
);

function on_close() {
	// 下载中不允许误触关闭
	if (!downloading.value) dismiss_update_dialog();
}
</script>

<template>
	<el-dialog
		:model-value="update_dialog_open"
		:title="`${$t('update.title')} v${info?.version ?? ''}`"
		width="440px"
		align-center
		:close-on-click-modal="!downloading"
		:close-on-press-escape="!downloading"
		:show-close="!downloading"
		class="update-dialog"
		@close="on_close"
	>
		<div class="update-body">
			<div class="version-row">
				<span class="version-label">{{ $t('update.currentVersion') }}</span>
				<span class="version-value">v{{ info?.current_version }}</span>
				<el-icon class="version-arrow" :size="14"><Right /></el-icon>
				<span class="version-value new">v{{ info?.version }}</span>
			</div>

			<div class="notes-label">{{ $t('update.notes') }}</div>
			<div class="notes-box">{{ info?.notes?.trim() || $t('update.noNotes') }}</div>

			<!-- 移动端：无应用内自更新能力，说明引导流程 -->
			<div v-if="info && !info.can_auto_install" class="mobile-hint">{{ $t('update.mobileHint') }}</div>

			<div v-if="downloading" class="progress-wrap">
				<el-progress :percentage="percent" :indeterminate="!has_total" :show-text="false" :stroke-width="8" />
				<div class="progress-label">{{ progress_label }}</div>
			</div>
		</div>
		<template #footer>
			<template v-if="!downloading">
				<el-button text @click="skip_update_version">{{ $t('update.skip') }}</el-button>
				<el-button @click="dismiss_update_dialog">{{ $t('update.later') }}</el-button>
				<el-button type="primary" @click="install_update">{{ install_label }}</el-button>
			</template>
		</template>
	</el-dialog>
</template>

<style scoped lang="scss">
.update-body {
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.version-row {
	display: flex;
	align-items: center;
	gap: 8px;
	font-size: 13px;

	.version-label {
		color: var(--text-color1);
	}

	.version-value {
		font-variant-numeric: tabular-nums;
		color: var(--text-color1);

		&.new {
			color: var(--accent-strong);
			font-weight: 600;
		}
	}

	.version-arrow {
		color: var(--text-color1);
	}
}

.notes-label {
	font-size: 12px;
	color: var(--text-color1);
	letter-spacing: 0.04em;
}

.notes-box {
	max-height: 220px;
	overflow-y: auto;
	padding: 10px 12px;
	border: 1px solid var(--border-color);
	border-radius: var(--radius-sm);
	background: var(--surface-raised);
	font-size: 12px;
	line-height: 1.6;
	white-space: pre-wrap;
	word-break: break-word;
	color: var(--text-color1);
}

.mobile-hint {
	font-size: 11px;
	color: var(--text-color1);
	opacity: 0.8;
	line-height: 1.5;
}

.progress-wrap {
	display: flex;
	flex-direction: column;
	gap: 6px;
	padding-top: 2px;

	.progress-label {
		font-size: 11px;
		color: var(--text-color1);
		font-variant-numeric: tabular-nums;
	}
}
</style>
