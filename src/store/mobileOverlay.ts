import { defineStore } from 'pinia';
import { ref } from 'vue';

/** 移动全屏面板：子面板可覆盖顶栏标题（如批量选择态） */
export const useMobileOverlayStore = defineStore('mobileOverlay', () => {
	const customTitle = ref<string | null>(null);

	function set_custom_title(title: string | null) {
		customTitle.value = title;
	}

	return { customTitle, set_custom_title };
});