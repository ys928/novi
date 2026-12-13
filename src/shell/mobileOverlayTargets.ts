import type { InjectionKey, Ref } from 'vue';

export type MobileOverlayTargets = {
	toolbarStart: Ref<HTMLElement | null>;
	toolbarEnd: Ref<HTMLElement | null>;
	toolbarSearch: Ref<HTMLElement | null>;
};

export const MOBILE_OVERLAY_TARGETS_KEY: InjectionKey<MobileOverlayTargets> = Symbol('mobileOverlayTargets');
