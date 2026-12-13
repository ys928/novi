<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Novel } from '../../api/novel';
import { useLibraryStore } from '../../store/library';
import { ElMessage, ElMessageBox } from 'element-plus';
import * as dialog from '@tauri-apps/plugin-dialog';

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
	<div class="Toolbox">
		<div class="tools-group">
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
}
</style>