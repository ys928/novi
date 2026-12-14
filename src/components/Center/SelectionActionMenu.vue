<script setup lang="ts">
import type { ComponentPublicInstance } from 'vue';
import { useI18n } from 'vue-i18n';

useI18n();
import { useSelectionActionMenu } from '../../composables/useSelectionActionMenu';

const props = defineProps<{
	getRoot: () => HTMLElement | null;
}>();

const emit = defineEmits<{
	bookmark: [];
	highlight: [];
	readAloud: [];
}>();

const selectionMenu = useSelectionActionMenu(() => props.getRoot());
const { visible, hide, menuStyle } = selectionMenu;

function bindMenuRef(el: Element | ComponentPublicInstance | null) {
	selectionMenu.menuRef.value = el instanceof HTMLElement ? el : null;
}

function onBookmark() {
	hide();
	emit('bookmark');
}

function onHighlight() {
	hide();
	emit('highlight');
}

function onReadAloud() {
	hide();
	emit('readAloud');
}

defineExpose({ hide });
</script>

<template>
	<div
		v-show="visible"
		:ref="bindMenuRef"
		class="ctx-menu selection-action-menu"
		:style="menuStyle()"
		@mousedown.prevent
	>
		<div class="item" @click="onBookmark">{{ $t('selectionMenu.addBookmark') }}</div>
		<div class="item" @click="onHighlight">{{ $t('selectionMenu.addHighlight') }}</div>
		<div class="item" @click="onReadAloud">{{ $t('tts.readSelection') }}</div>
	</div>
</template>

<style scoped>
.selection-action-menu {
	z-index: 1100;
}
</style>
