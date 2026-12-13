import { defineStore } from 'pinia';
import { ref } from 'vue';

/** 移动全屏面板：子面板可覆盖顶栏标题（如批量选择态） */
export const useMobileOverlayStore = defineStore('mobileOverlay', () => {
	const customTitle = ref<string | null>(null);
	/** 顶栏内联搜索（隐藏标题、占位主区域） */
	const headerSearchOpen = ref(false);

	function set_custom_title(title: string | null) {
		customTitle.value = title;
	}

	function set_header_search_open(open: boolean) {
		headerSearchOpen.value = open;
	}

	return { customTitle, headerSearchOpen, set_custom_title, set_header_search_open };
});
