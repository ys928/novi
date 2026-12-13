<script setup lang="ts">
defineEmits<{
	'open-book': [];
}>();
</script>

<template>
	<div class="Init_info">
		<div class="shortcuts">
			<div class="row">
				<span class="keys">Ctrl + O</span><span class="desc">{{ $t('shortcutsWelcome.openBook') }}</span>
			</div>
			<div class="row">
				<span class="keys">Ctrl + X</span><span class="desc">{{ $t('shortcutsWelcome.closeBook') }}</span>
			</div>
			<div class="row">
				<span class="keys">← / ↑</span><span class="desc">{{ $t('shortcutsWelcome.prevPage') }}</span>
			</div>
			<div class="row">
				<span class="keys">→ / ↓</span><span class="desc">{{ $t('shortcutsWelcome.nextPage') }}</span>
			</div>
		</div>
	</div>
</template>

<style scoped lang="scss">
.Init_info {
	position: absolute;
	inset: 0;
	display: grid;
	place-items: center;
	background: var(--page-bg);

	.shortcuts {
		display: flex;
		flex-direction: column;
		gap: 14px;
		pointer-events: none;
	}

	.row {
		display: flex;
		align-items: baseline;
		gap: 20px;
		font-size: 13px;
		line-height: 1.4;
	}

	.keys {
		flex: 0 0 7.75rem;
		text-align: right;
		color: var(--text-color1);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.desc {
		flex: 0 0 auto;
		text-align: left;
		color: var(--text-color);
		white-space: nowrap;
	}
}
</style>
