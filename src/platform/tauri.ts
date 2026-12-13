/** 是否为 Tauri 移动壳（Android / iOS） */
export function is_mobile_tauri(): boolean {
	const p = import.meta.env.TAURI_ENV_PLATFORM as string | undefined;
	if (p) return p === 'android' || p === 'ios';
	return /android|iphone|ipad|ipod/i.test(navigator.userAgent);
}
