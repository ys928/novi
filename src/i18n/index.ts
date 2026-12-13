import { createI18n } from 'vue-i18n';
import zhCN from '../locales/zh-CN';
import enUS from '../locales/en-US';

export type AppLocale = 'zh-CN' | 'en-US';

export const SUPPORTED_LOCALES: AppLocale[] = ['zh-CN', 'en-US'];

export const i18n = createI18n({
	legacy: false,
	locale: 'zh-CN',
	fallbackLocale: 'zh-CN',
	messages: {
		'zh-CN': zhCN,
		'en-US': enUS,
	},
});

/** 快捷键 id（如 global.find）→ i18n 键 hotkeys.global.find */
export function hotkeyMessageKey(id: string): string {
	return `hotkeys.${id}`;
}

export function resolveHotkeyLabel(id: string, fallback?: string): string {
	const key = hotkeyMessageKey(id);
	if (i18n.global.te(key)) return i18n.global.t(key);
	return fallback ?? id;
}

export function detectBrowserLocale(): AppLocale {
	const lang = (navigator.language || 'zh-CN').toLowerCase();
	if (lang.startsWith('en')) return 'en-US';
	return 'zh-CN';
}

export function normalizeAppLocale(value: string | null | undefined): AppLocale | null {
	if (value === 'zh-CN' || value === 'en-US') return value;
	if (value === 'zh' || value === 'zh-cn') return 'zh-CN';
	if (value === 'en' || value === 'en-us') return 'en-US';
	return null;
}
