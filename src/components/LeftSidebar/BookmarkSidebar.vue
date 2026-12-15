<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAppShell } from '../../composables/useAppShell';
useI18n();
import Bookmark from './Bookmark.vue';
import HighlightPanel from './HighlightPanel.vue';

const sub = ref<'bookmark' | 'highlight'>('bookmark');
const { isMobile } = useAppShell();
</script>

<template>
	<div class="BookmarkSidebar" :class="{ 'is-mobile': isMobile }">
		<div class="sub-tabs">
			<button type="button" :class="{ on: sub === 'bookmark' }" @click="sub = 'bookmark'">
				{{ $t('bookmarkPanel.bookmark') }}
			</button>
			<button type="button" :class="{ on: sub === 'highlight' }" @click="sub = 'highlight'">
				{{ $t('bookmarkPanel.highlight') }}
			</button>
		</div>
		<Bookmark v-show="sub === 'bookmark'" class="sub-panel" />
		<HighlightPanel v-show="sub === 'highlight'" class="sub-panel" />
	</div>
</template>

<style scoped lang="scss">
.BookmarkSidebar {
	display: flex;
	flex-direction: column;
	height: 100%;
	min-height: 0;

	.sub-tabs {
		display: flex;
		margin: 14px 12px 8px;
		border: 1px solid var(--border-color);
		border-radius: var(--radius-sm);
		overflow: hidden;
		flex-shrink: 0;

		button {
			flex: 1;
			padding: 6px 0;
			border: none;
			background: var(--surface-raised);
			color: var(--text-color1);
			font-size: 12px;
			cursor: pointer;

			&.on {
				background: var(--active-color);
				color: var(--accent-strong);
			}
		}
	}

	&.is-mobile .sub-tabs {
		margin: 18px 16px 10px;

		button {
			min-height: 32px;
			padding: 4px 8px;
			font-size: 12px;
			line-height: 1.3;
		}
	}

	.sub-panel {
		flex: 1;
		min-height: 0;
	}
}
</style>
