import { defineStore } from 'pinia';
import { ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import {
	AppLocale,
	detectBrowserLocale,
	i18n,
	normalizeAppLocale,
	SUPPORTED_LOCALES,
} from '../i18n';

const STORAGE_KEY = 'novi.locale';

function applyDocumentLocale(locale: AppLocale) {
	document.documentElement.lang = locale === 'zh-CN' ? 'zh-CN' : 'en';
}

export const useLocaleStore = defineStore('locale', () => {
	const locale = ref<AppLocale>('zh-CN');

	function apply(localeValue: AppLocale) {
		locale.value = localeValue;
		i18n.global.locale.value = localeValue;
		applyDocumentLocale(localeValue);
		try {
			localStorage.setItem(STORAGE_KEY, localeValue);
		} catch {
			// ignore
		}
	}

	async function init() {
		let next: AppLocale | null = null;
		try {
			const from_cfg = await invoke<string>('cfg_get_app_locale');
			next = normalizeAppLocale(from_cfg);
		} catch {
			// ignore
		}
		if (!next) {
			try {
				next = normalizeAppLocale(localStorage.getItem(STORAGE_KEY));
			} catch {
				// ignore
			}
		}
		if (!next) next = detectBrowserLocale();
		apply(next);
	}

	async function setLocale(next: AppLocale) {
		if (!SUPPORTED_LOCALES.includes(next)) return;
		apply(next);
		try {
			await invoke('cfg_set_app_locale', { locale: next });
		} catch {
			// ignore
		}
	}

	return { locale, init, setLocale, supportedLocales: SUPPORTED_LOCALES };
});