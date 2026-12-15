/* global setInterval, clearInterval */
/**
 * Android 真机 USB 开发：把设备上的 localhost:1420/1421 转发到本机 Vite，
 * 否则 WebView 连不上 devUrl 会回退到 APK 里内嵌的旧 dist（表现为 UI/HMR 不更新）。
 *
 * 用法：bun run dev:android [-- tauri 额外参数，如 --host 或设备名]
 */
import { spawn, execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
execSync('node scripts/sync-android-icons.mjs', { stdio: 'inherit', cwd: repoRoot });

function runAdbReverse() {
	try {
		execSync('adb reverse tcp:1420 tcp:1420', { stdio: 'inherit' });
		execSync('adb reverse tcp:1421 tcp:1421', { stdio: 'inherit' });
		console.log('[dev:android] adb reverse: 设备 localhost:1420/1421 -> 本机 Vite/HMR');
		return true;
	} catch (err) {
		console.warn(
			'[dev:android] adb reverse 失败（未插 USB 或未授权？）真机请插线；仅 Wi-Fi 时可改用：bun run dev:android -- --host',
		);
		console.warn(String(err?.message ?? err));
		return false;
	}
}

const reversed = runAdbReverse();
const extra = process.argv.slice(2);
/**
 * 真机 + Windows：Tauri 默认把 devUrl 改成本机局域网 IP；USB 场景手机往往访问不到该 IP，
 * WebView 连不上 Vite 后会落到无资源的 http://tauri.localhost。
 * adb reverse 成功后必须显式 `--host 127.0.0.1`（CLI 只认 IP，不认字符串 localhost）。
 */
const tauriArgs = [
	'android',
	'dev',
	...(reversed ? ['--host', '127.0.0.1'] : ['--host']),
	...extra,
];

/** 部分真机会掉 reverse，HMR 断链后只能重装才看到新前端 */
function keepAdbReverse() {
	if (!reversed) return undefined;
	const tick = () => {
		try {
			execSync('adb reverse tcp:1420 tcp:1420', { stdio: 'ignore' });
			execSync('adb reverse tcp:1421 tcp:1421', { stdio: 'ignore' });
		} catch {
			/* 已拔线 */
		}
	};
	tick();
	return setInterval(tick, 15_000);
}

const reverseTimer = keepAdbReverse();

const child = spawn(process.platform === 'win32' ? 'bun.exe' : 'bun', ['x', 'tauri', ...tauriArgs], {
	stdio: 'inherit',
	env: {
		...process.env,
		TAURI_ANDROID_DEV: '1',
		...(reversed ? { TAURI_ANDROID_USB_LOOPBACK: '1' } : {}),
	},
	shell: false,
});

child.on('exit', (code, signal) => {
	if (reverseTimer) clearInterval(reverseTimer);
	if (signal) process.kill(process.pid, signal);
	process.exit(code ?? 1);
});