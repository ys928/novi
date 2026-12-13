import { computed } from 'vue';
import { platform_features, type ShellKind } from '../platform/features';

/** 当前 UI 壳类型（与 platform_features.shellKind 一致，便于组件内组合式引用） */
export function useAppShell() {
	const shellKind = computed<ShellKind>(() => platform_features.shellKind);
	const isMobile = computed(() => shellKind.value === 'mobile');
	const isDesktop = computed(() => shellKind.value === 'desktop');

	return { shellKind, isMobile, isDesktop };
}
