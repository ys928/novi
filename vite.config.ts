import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import ElementPlus from 'unplugin-element-plus/vite';

// @ts-expect-error process is a nodejs global
const devHost = process.env.TAURI_DEV_HOST;
// scripts/android-dev.mjs 在跑 `tauri android dev` 前设置
const androidDev = process.env.TAURI_ANDROID_DEV === '1';

// https://vitejs.dev/config/
export default defineConfig(async () => ({
	plugins: [vue(), ElementPlus({})],

	clearScreen: false,
	server: {
		port: 1420,
		strictPort: true,
		// --host / TAURI_DEV_HOST：局域网真机；androidDev + adb reverse：监听全部网卡更稳
		host: devHost ? '0.0.0.0' : androidDev ? true : false,
		hmr: devHost
			? {
					protocol: 'ws',
					host: devHost,
					port: 1421,
				}
			: androidDev
				? {
						protocol: 'ws',
						host: 'localhost',
						port: 1421,
						clientPort: 1421,
					}
				: undefined,
		watch: {
			ignored: ['**/src-tauri/**'],
		},
	},
}));
