<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Novel } from '../../api/novel';
import { useLibraryStore } from '../../store/library';
import { ElMessage, ElMessageBox, ElIcon, ElTooltip } from 'element-plus';
import { Download, Upload, InfoFilled } from '@element-plus/icons-vue';
import * as dialog from '../../platform/dialog';

withDefaults(defineProps<{ variant?: 'default' | 'mobile-grid' }>(), { variant: 'default' });

const { t } = useI18n();
const library_store = useLibraryStore();
const busy = ref(false);

async function export_backup() {
	if (busy.value) return;
	const path = await dialog.save({
		defaultPath: 'novi-backup.json',
		filters: [{ name: t('backup.filterName'), extensions: ['json'] }],
	});
	if (!path) return;
	busy.value = true;
	try {
		await Novel.backup_export(path);
		ElMessage.success(t('backup.exported'));
	} catch (e) {
		await dialog.message(String(e), { title: t('backup.exportFailed'), kind: 'error' });
	} finally {
		busy.value = false;
	}
}

async function import_backup() {
	if (busy.value) return;
	const selected = await dialog.open({
		multiple: false,
		filters: [{ name: t('backup.filterName'), extensions: ['json'] }],
	});
	if (!selected || Array.isArray(selected)) return;
	const ret = await ElMessageBox.confirm(t('backup.importBody'), t('backup.importTitle'), {
		confirmButtonText: t('common.import'),
		cancelButtonText: t('common.cancel'),
		type: 'warning',
	});
	if (ret !== 'confirm') return;
	busy.value = true;
	try {
		const count = await Novel.backup_import(selected);
		library_store.bump();
		ElMessage.success(
			count > 0 ? t('backup.importedCount', { count }) : t('backup.importedEmpty'),
		);
	} catch (e) {
		await dialog.message(String(e), { title: t('backup.importFailed'), kind: 'error' });
	} finally {
		busy.value = false;
	}
}
</script>

<template>
	<div class="Toolbox" :class="{ 'is-mobile-grid': variant === 'mobile-grid' }">
		<div v-if="variant === 'mobile-grid'" class="mobile-tool-grid">
			<button type="button" class="mobile-tool-tile" :disabled="busy" @click="export_backup">
				<el-icon :size="28"><Download /></el-icon>
				<span class="tile-label">{{ $t('backup.exportBtn') }}</span>
				<el-tooltip :content="$t('backup.exportDesc')" placement="top" :show-after="400">
					<span class="tile-info" role="img" :aria-label="$t('backup.exportTitle')" @click.stop>
						<el-icon :size="16"><InfoFilled /></el-icon>
					</span>
				</el-tooltip>
			</button>
			<button type="button" class="mobile-tool-tile" :disabled="busy" @click="import_backup">
				<el-icon :size="28"><Upload /></el-icon>
				<span class="tile-label">{{ $t('backup.importBtn') }}</span>
				<el-tooltip :content="$t('backup.importDesc')" placement="top" :show-after="400">
					<span class="tile-info" role="img" :aria-label="$t('backup.importTitleCard')" @click.stop>
						<el-icon :size="16"><InfoFilled /></el-icon>
					</span>
				</el-tooltip>
			</button>
		</div>
		<div v-else class="tools-group">
			<div class="tool-card">
				<div class="tool-name">{{ $t('backup.exportTitle') }}</div>
				<div class="tool-desc">{{ $t('backup.exportDesc') }}</div>
				<button class="tool-btn" :disabled="busy" @click="export_backup">{{ $t('backup.exportBtn') }}</button>
			</div>
			<div class="tool-card">
				<div class="tool-name">{{ $t('backup.importTitleCard') }}</div>
				<div class="tool-desc">{{ $t('backup.importDesc') }}</div>
				<button class="tool-btn" :disabled="busy" @click="import_backup">{{ $t('backup.importBtn') }}</button>
			</div>
		</div>
	</div>
</template>

<style scoped lang="scss">
.Toolbox {
	flex: 1;
	min-height: 0;
	overflow-y: auto;

	.tools-group {
		padding: 4px 12px 16px;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.tool-card {
		padding: 12px;
		border-radius: var(--radius-md);
		border: 1px solid var(--border-color);
		background: var(--surface-raised);
		display: flex;
		flex-direction: column;
		gap: 6px;

		.tool-name {
			font-size: 13px;
			color: var(--text-color);
			font-weight: 500;
		}

		.tool-desc {
			font-size: 12px;
			color: var(--text-color1);
			line-height: 1.5;
		}

		.tool-btn {
			margin-top: 4px;
			padding: 6px 0;
			border: 1px solid var(--border-color);
			border-radius: var(--radius-sm);
			background: var(--surface);
			color: var(--text-color1);
			font-size: 12px;
			cursor: pointer;
			transition:
				background-color 0.18s var(--ease),
				color 0.18s var(--ease);

			&:hover:not(:disabled) {
				background: var(--hover-color);
				color: var(--text-color);
			}

			&:disabled {
				opacity: 0.6;
				cursor: default;
			}
		}
	}

	&.is-mobile-grid {
		flex: none;
		min-height: auto;
		overflow: visible;
	}

	.mobile-tool-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 12px;
		padding: 0;
	}

	.mobile-tool-tile {
		position: relative;
		min-height: 108px;
		padding: 16px 12px 14px;
		border: 1px solid var(--border-color);
		border-radius: var(--radius-lg, 12px);
		background: var(--surface-raised);
		color: var(--text-color);
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 10px;
		cursor: pointer;
		transition:
			background-color 0.15s var(--ease),
			border-color 0.15s var(--ease);

		.tile-label {
			font-size: 15px;
			font-weight: 500;
			line-height: 1.25;
			text-align: center;
		}

		.tile-info {
			position: absolute;
			top: 6px;
			right: 6px;
			width: 28px;
			height: 28px;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			border-radius: 50%;
			color: var(--text-color1);
			opacity: 0.85;
		}

		&:active:not(:disabled) {
			background: var(--hover-color);
		}

		&:disabled {
			opacity: 0.55;
			cursor: default;
		}
	}
}
</style>