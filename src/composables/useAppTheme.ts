import { invoke } from '@tauri-apps/api/core';
import { ref } from 'vue';

/**
 * 应用主题（浅色 / 深色）状态与切换。
 * 从 TopBar 迁出，供顶栏与应用设置页共用：
 * 持久化三处同步 —— localStorage('style_mode')、documentElement class、Rust 配置。
 * 注意：不要在本模块内使用 useI18n（可能被事件回调调用，脱离 setup 上下文会抛错），
 * 返回主题标识由调用方自行翻译提示文案。
 */
const style_mode = ref(false);
let initialized = false;

function apply_theme() {
	document.documentElement.classList.remove(style_mode.value ? 'light' : 'dark');
	document.documentElement.classList.add(style_mode.value ? 'dark' : 'light');
	localStorage.setItem('style_mode', style_mode.value ? 'dark' : 'light');
	invoke('cfg_set_app_theme', { theme: style_mode.value ? 'dark' : 'light' });
}

/** 启动时从应用配置读取主题（幂等） */
export async function init_app_theme() {
	if (initialized) return;
	initialized = true;
	try {
		const theme = await invoke<string>('cfg_get_app_theme');
		style_mode.value = theme === 'dark';
	} catch {
		style_mode.value = localStorage.getItem('style_mode') === 'dark';
	}
	apply_theme();
}

/** 切换主题并持久化；返回切换后的主题标识（'dark' | 'light'），文案由调用方翻译 */
export function toggle_app_theme(): 'dark' | 'light' {
	style_mode.value = !style_mode.value;
	apply_theme();
	return style_mode.value ? 'dark' : 'light';
}

export function useAppTheme() {
	return { style_mode, init_app_theme, toggle_app_theme };
}
