// 应用内更新：启动静默检测 + 设置页手动检查 + 更新弹窗与安装流程
//
// - 桌面端：Rust `update_check` / `update_install` 命令（tauri-plugin-updater），
//   下载进度经 `update-progress` 事件回传，安装完成由 Rust 端自动重启。
// - 移动端：`update_check` 走 GitHub API 比较版本，确认后用系统浏览器打开
//   Release 页下载 APK 手动安装（Android 无应用内自更新能力）。
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { openUrl } from '@tauri-apps/plugin-opener';
import { computed, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { i18n } from '../i18n';
import { platform_features } from '../platform/features';

export interface update_info {
	available: boolean;
	current_version: string;
	version: string;
	notes: string;
	can_auto_install: boolean;
	url: string;
}

const t = i18n.global.t;

// 「跳过此版本」只记录在本地偏好里，避免每次启动重复打扰
const SKIP_KEY = 'novi.update.skipped_version';

const checking = ref(false);
const dialog_open = ref(false);
const info = ref<update_info | null>(null);
const downloading = ref(false);
const downloaded = ref(0);
const total = ref<number | null>(null);
// 启动检查只跑一次（HMR / 组件重挂载不重复触发）
let startup_checked = false;

function skipped_version(): string {
	return localStorage.getItem(SKIP_KEY) ?? '';
}

async function check(): Promise<update_info> {
	const result = await invoke<update_info>('update_check', {});
	info.value = result;
	return result;
}

/** 弹窗可见性（启动静默检查 / 手动检查共用） */
export const update_dialog_open = computed(() => dialog_open.value && !!info.value);

/** 启动时的静默检查：失败不提示、已跳过的版本不弹窗打扰 */
export function startup_check_update() {
	if (startup_checked) return;
	startup_checked = true;
	// 延迟触发，避免和首屏渲染 / 书架加载抢资源与注意力
	window.setTimeout(() => {
		void check()
			.then((result) => {
				if (result.available && result.version !== skipped_version()) {
					open_update_dialog();
				}
			})
			.catch(() => {});
	}, 2500);
}

/** 设置页手动检查：给出结果反馈（已是最新 / 弹出更新弹窗 / 失败提示） */
export async function manual_check_update() {
	if (checking.value) return;
	checking.value = true;
	try {
		const result = await check();
		if (!result.available) {
			ElMessage.success(t('update.upToDate', { v: result.current_version }));
		} else {
			// 手动检查时即便之前跳过过该版本，也应允许再次查看
			open_update_dialog();
		}
	} catch {
		ElMessage.error(t('update.checkFailed'));
	} finally {
		checking.value = false;
	}
}

function open_update_dialog() {
	downloaded.value = 0;
	total.value = null;
	downloading.value = false;
	dialog_open.value = true;
}

export const update_checking = checking;
export const update_info_ref = info;
export const update_downloading = downloading;
export const update_downloaded = downloaded;
export const update_total = total;

/** 用户选择「跳过此版本」 */
export function skip_update_version() {
	const u = info.value;
	if (u) localStorage.setItem(SKIP_KEY, u.version);
	close_dialog();
}

/** 用户关闭弹窗（稍后再说） */
export function dismiss_update_dialog() {
	close_dialog();
}

function close_dialog() {
	dialog_open.value = false;
	info.value = null;
}

/** 确认更新：桌面端应用内下载安装（完成后自动重启）；移动端跳浏览器下载 */
export async function install_update() {
	const u = info.value;
	if (!u || downloading.value) return;
	if (!platform_features.autoUpdateInstall || !u.can_auto_install) {
		await open_release_page();
		close_dialog();
		return;
	}
	downloading.value = true;
	downloaded.value = 0;
	total.value = null;
	try {
		const stop = await listen<{ downloaded: number; total: number | null }>('update-progress', (e) => {
			downloaded.value = e.payload.downloaded;
			total.value = e.payload.total ?? total.value;
		});
		// 安装成功后 Rust 端直接重启进程，invoke 不会正常返回
		await invoke('update_install', {});
		stop();
		downloading.value = false;
	} catch {
		downloading.value = false;
		ElMessage.error(t('update.installFailed'));
		// 自动安装失败（如未走安装器安装的裸 exe）时退化为打开下载页
		await open_release_page();
		close_dialog();
	}
}

/** 用系统浏览器打开 Release 下载页 */
export async function open_release_page() {
	const url = info.value?.url || 'https://github.com/ys928/XunYou/releases/latest';
	try {
		await openUrl(url);
	} catch {
		// 打开失败保持静默，不影响主流程
	}
}
