/** 读取当前 WebView 顶部安全区（状态栏 / 刘海），单位 px */
export function read_safe_area_inset_top(): number {
	if (typeof document === 'undefined') return 0;
	const probe = document.createElement('div');
	probe.style.cssText =
		'position:fixed;top:0;left:0;padding-top:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none';
	document.documentElement.appendChild(probe);
	const inset = parseFloat(getComputedStyle(probe).paddingTop) || 0;
	probe.remove();
	return inset;
}
