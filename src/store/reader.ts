import { defineStore } from 'pinia';
import { ref } from 'vue';

// 书籍（阅读态）级 UI 状态 —— 与应用壳状态（store/layout：书架 Tab / 二级面板 / 桌面专注模式）显式分离
// - chromeVisible：移动端阅读页的书籍级顶栏 + 底部菜单显隐。
//   安卓端默认即专注模式：打开书后全屏阅读（默认隐藏），点击正文切换唤出 / 收起；
//   这组菜单只承载书籍相关配置（目录 / 搜索 / 书签 / 阅读设置），不是应用层底部 Tab。
// - settingsOpen：阅读设置抽屉（移动端从阅读页底部菜单唤出；桌面从顶栏齿轮 / Ctrl+, 唤出）
export const useReaderStore = defineStore('reader', () => {
	// 书籍级 chrome（顶栏 + 底部菜单）显隐
	const chromeVisible = ref(false);

	// 阅读设置抽屉
	const settingsOpen = ref(false);

	function set_chrome(on: boolean) {
		chromeVisible.value = on;
	}

	function toggle_chrome() {
		chromeVisible.value = !chromeVisible.value;
	}

	function set_settings_open(open: boolean) {
		settingsOpen.value = open;
	}

	function toggle_settings() {
		settingsOpen.value = !settingsOpen.value;
	}

	return { chromeVisible, settingsOpen, set_chrome, toggle_chrome, set_settings_open, toggle_settings };
});
