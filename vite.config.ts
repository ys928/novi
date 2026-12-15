import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import ElementPlus from 'unplugin-element-plus/vite';

// @ts-expect-error process is a nodejs global
const devHost = process.env.TAURI_DEV_HOST;
// scripts/android-dev.mjs 在跑 `tauri android dev` 前设置
const androidDev = process.env.TAURI_ANDROID_DEV === '1';
/** USB + adb reverse：devUrl 为 http://127.0.0.1:1420，HMR WebSocket 须同 host/port */
const androidUsbLoopback =
	process.env.TAURI_ANDROID_USB_LOOPBACK === '1' ||
	(androidDev &&
		(!devHost || devHost === '127.0.0.1' || devHost === '::1'));

// https://vitejs.dev/config/
export default defineConfig(async () => ({
	plugins: [vue(), ElementPlus({})],

	clearScreen: false,
	server: {
		port: 1420,
		strictPort: true,
		// --host / TAURI_DEV_HOST：局域网真机；androidDev + adb reverse：监听全部网卡更稳
		host: devHost ? '0.0.0.0' : androidDev ? true : false,
		hmr: androidUsbLoopback
			? {
					protocol: 'ws',
					host: '127.0.0.1',
					port: 1420,
					clientPort: 1420,
				}
			: devHost
				? {
						protocol: 'ws',
						host: devHost,
						port: 1421,
					}
				: undefined,
		watch: {
			ignored: ['**/src-tauri/**'],
		},
	},
}));
