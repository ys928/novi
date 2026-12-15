import { watch } from 'vue';
import { storeToRefs } from 'pinia';
import { exit, onBackButtonPress } from '@tauri-apps/api/app';
import { platform_features } from './features';
import { is_mobile_tauri } from './tauri';
import { useLayoutStore } from '../store/layout';
import { useNovelStore } from '../store/novel';
import { useReaderStore } from '../store/reader';
import { useShowStore } from '../store/show';
import { useLibraryStore } from '../store/library';

/**
 * 安卓系统返回手势 / 返回键适配。
 *
 * 背景：WryActivity 的默认返回策略是「WebView.canGoBack() 则 goBack()，否则退出 Activity」。
 * 本应用路由使用 memory history，真实 history 恒为空，导致阅读中任何返回手势都会直接退出应用，
 * 全屏覆盖层（目录 / 书签 / 阅读设置等）一旦展开便「无法返回」。
 *
 * 方案：
 * 1. `onBackButtonPress` 接管系统返回，优先关闭业务 UI 层（不依赖 WebView 是否已有 history）。
 * 2. 为每个可返回的 UI 层用 history.pushState 占位，配合 `canGoBack` 与 popstate，保持与系统预测性返回动画一致。
 *
 * 层的优先级即 z 序（从高到低）：弹窗对话框 > 阅读设置抽屉 > 书架批量管理 > 全屏面板 > 阅读菜单 > 阅读态兜底（合书回书架）。
 */
export type BackLayer = {
	active: () => boolean;
	close: () => void;
};

let installed = false;
/** 当前占用的 history 条目数（不含应用初始页） */
let pushed = 0;
/** 程序内消费占位条目时吞掉由此触发的 popstate */
let suppress = false;
/** pushState 与层数对齐；由 install_android_back 注入 */
let sync_history_stack: (() => void) | null = null;

function push_back_history_entry() {
	const url = `${location.pathname}${location.search}${location.hash}`;
	try {
		history.pushState({ noviBack: true }, '', url || location.href);
	} catch {
		try {
			history.pushState({ noviBack: true }, '', location.href);
		} catch {
			/* ignore */
		}
	}
}

function visible_overlays(): Element[] {
	return Array.from(document.querySelectorAll('.el-overlay')).filter((el) => getComputedStyle(el).display !== 'none');
}

// Element Plus 弹层（el-dialog / ElMessageBox 等）无法转为响应式状态，
// 用轻量轮询检测其显隐变化，保持「占位条目数 == 激活层数」不变式
function observe_dialog_layers(sync: () => void) {
	let last = -1;
	window.setInterval(() => {
		const n = visible_overlays().length;
		if (n !== last) {
			last = n;
			sync();
		}
	}, 200);
}

/** 弹窗对话框层：存在可见 Element Plus 弹层时优先被返回手势关闭（等价于取消 / 关闭） */
function dialog_layer(): BackLayer {
	return {
		active: () => visible_overlays().length > 0,
		close: () => {
			const overlays = visible_overlays();
			const top = overlays[overlays.length - 1];
			if (!top) return;
			// ElMessageBox：点第一个按钮即取消
			const msg_btn = top.querySelector<HTMLElement>('.el-message-box__btns .el-button');
			if (msg_btn) {
				msg_btn.click();
				return;
			}
			// el-dialog：点右上角关闭按钮
			const close_btn = top.querySelector<HTMLElement>('.el-dialog__headerbtn');
			if (close_btn) {
				close_btn.click();
				return;
			}
		},
	};
}

function consume_top_layer(layers: BackLayer[]): boolean {
	const layer = layers.find((l) => l.active());
	if (!layer) return false;
	layer.close();
	return true;
}

/**
 * 安装返回手势层栈（仅移动壳；桌面调用为空操作）。
 * 传入的 layers 按优先级从高到低排列。
 */
export function install_android_back(layers: BackLayer[]) {
	if (installed || !platform_features.touchChrome) return;
	installed = true;

	const count_active = () => layers.reduce((n, l) => n + (l.active() ? 1 : 0), 0);

	const sync = () => {
		const delta = count_active() - pushed;
		if (delta > 0) {
			for (let i = 0; i < delta; i++) {
				push_back_history_entry();
			}
			pushed += delta;
		} else if (delta < 0) {
			suppress = true;
			pushed += delta;
			try {
				history.go(delta);
			} catch {
				// ignore
			}
			window.setTimeout(() => (suppress = false), 240);
		}
	};

	sync_history_stack = sync;

	const on_system_back = (can_go_back: boolean) => {
		if (consume_top_layer(layers)) {
			sync();
			return;
		}
		if (can_go_back || pushed > 0) {
			try {
				history.back();
			} catch {
				void exit(0);
			}
			return;
		}
		void exit(0);
	};

	window.addEventListener('popstate', () => {
		if (suppress) {
			suppress = false;
			return;
		}
		if (pushed <= 0) return;
		pushed -= 1;
		if (!consume_top_layer(layers)) {
			sync();
		}
	});

	if (is_mobile_tauri()) {
		void onBackButtonPress(({ canGoBack }) => {
			on_system_back(canGoBack);
		});
	}

	for (const layer of layers) {
		watch(() => layer.active(), sync, { flush: 'sync' });
	}
	observe_dialog_layers(sync);
	sync();
}

/** 业务状态变更后主动对齐 history（防止个别环境下 watcher 未及时触发） */
export function sync_android_back_history() {
	sync_history_stack?.();
}

/** 移动端完整层栈：弹窗 > 阅读设置抽屉 > 书架批量管理 > 全屏面板 > 阅读菜单 > 阅读态兜底 */
export function install_mobile_back_stack() {
	const layout_store = useLayoutStore();
	const novel_store = useNovelStore();
	const reader_store = useReaderStore();
	const show_store = useShowStore();
	const library_store = useLibraryStore();
	const { batchSelectActive } = storeToRefs(library_store);

	install_android_back([
		dialog_layer(),
		{
			active: () => reader_store.settingsOpen,
			close: () => reader_store.set_settings_open(false),
		},
		{
			active: () => batchSelectActive.value,
			close: () => library_store.set_batch_select_active(false),
		},
		{
			active: () => layout_store.secondaryOpen && (novel_store.isopen || layout_store.navTab !== 'library'),
			close: () => {
				if (novel_store.isopen) {
					layout_store.close_secondary();
				} else {
					layout_store.set_nav_tab('library');
				}
			},
		},
		{
			active: () => reader_store.chromeVisible,
			close: () => reader_store.set_chrome(false),
		},
		{
			active: () => novel_store.isopen,
			close: () => {
				reader_store.set_chrome(false);
				reader_store.set_settings_open(false);
				layout_store.close_secondary();
				void novel_store.close();
				show_store.set_prompt(true);
				layout_store.open_secondary('library');
			},
		},
	]);

	watch(batchSelectActive, () => sync_android_back_history(), { flush: 'sync' });
}
