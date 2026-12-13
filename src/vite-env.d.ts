/// <reference types="vite/client" />

interface ImportMetaEnv {
	readonly TAURI_ENV_PLATFORM?: string;
}

declare module '*.vue' {
	import type { DefineComponent } from 'vue';
	// eslint-disable-next-line @typescript-eslint/no-empty-object-type
	const component: DefineComponent<{}, {}, any>;
	export default component;
}
