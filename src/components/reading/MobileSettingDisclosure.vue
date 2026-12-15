<script setup lang="ts">
import { ElIcon } from 'element-plus';
import { ArrowDown } from '@element-plus/icons-vue';

defineProps<{
	label: string;
	/** 当前选中项的展示文案 */
	summary: string;
	open: boolean;
}>();

defineEmits<{
	toggle: [];
}>();
</script>

<template>
	<div class="MobileSettingDisclosure" :class="{ open }">
		<button
			type="button"
			class="disclosure-head"
			:aria-expanded="open"
			@click="$emit('toggle')"
		>
			<span class="disclosure-label">{{ label }}</span>
			<span class="disclosure-summary">
				<slot name="summary-prefix" />
				<span class="disclosure-summary-text">{{ summary }}</span>
				<el-icon class="chevron" :size="14" aria-hidden="true"><ArrowDown /></el-icon>
			</span>
		</button>
		<div v-show="open" class="disclosure-panel">
			<slot />
		</div>
	</div>
</template>

<style scoped lang="scss">
.MobileSettingDisclosure {
	&:not(:last-child) .disclosure-head {
		border-bottom: 1px solid var(--border-subtle);
	}

	&.open .disclosure-head {
		border-bottom-color: transparent;
	}

	.disclosure-head {
		width: 100%;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: var(--tap-min, 44px);
		padding: 8px 0;
		border: none;
		background: transparent;
		text-align: left;
		cursor: pointer;
		color: inherit;

		&:active {
			opacity: 0.85;
		}
	}

	.disclosure-label {
		flex-shrink: 0;
		font-size: 13px;
		color: var(--text-color);
	}

	.disclosure-summary {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 6px;
	}

	.disclosure-summary-text {
		font-size: 13px;
		color: var(--text-color1);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		max-width: 11rem;
		text-align: right;
	}

	.chevron {
		flex-shrink: 0;
		color: var(--text-color1);
		opacity: 0.65;
		transition: transform 0.2s var(--ease);
	}

	&.open .chevron {
		transform: rotate(180deg);
	}

	.disclosure-panel {
		padding: 4px 0 12px;
	}
}
</style>