import { watch } from 'vue';
import { platform_features } from './features';
import { useLayoutStore } from '../store/layout';
import { useNovelStore } from '../store/novel';
import { useReaderStore } from '../store/reader';
import { useShowStore } from '../store/show';

/**
 * 安卓系统返回手势 / 返回键适配。
 *
 * 背景：WryActivity 的默认返回策略是「WebView.canGoBack() 则 goBack()，否则退出 Activity」。
 * 本应用路由使用 memory history，真实 history 恒为空，导致阅读中任何返回手势都会直接退出应用，
 * 全屏覆盖层（目录 / 书签 / 阅读设置等）一旦展开便「无法返回」。
 *
 * 方案：为每个可返回的 UI 层用 history.pushState 占位一条真实历史记录，
 * 使 canGoBack() 恒为 true，系统返回 → popstate → 关闭当前最上层的 UI 层；
 * 全部层关闭（未读书时）后无占位条目，交还系统默认行为（退出应用）。
 *
 * 层的优先级即 z 序（从高到低）：弹窗对话框 > 阅读设置抽屉 > 全屏面板 > 阅读菜单 > 阅读态兜底（合书回书架）。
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

function visible_overlays(): Element[] {
	return Array.from(document.querySelectorAll('.el-overlay')).filter(
		(el) => getComputedStyle(el).display !== 'none',
	);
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
			// 新开层：占位真实历史条目，让 WebView canGoBack() 为 true
			for (let i = 0; i < delta; i++) {
				try {
					history.pushState({ noviBack: true }, '');
				} catch {
					break;
				}
			}
			pushed += delta;
		} else if (delta < 0) {
			// 程序内关闭层：消费占位条目，并吞掉 history.go 触发的 popstate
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

	window.addEventListener('popstate', () => {
		if (suppress) {
			suppress = false;
			return;
		}
		if (pushed <= 0) return;
		pushed -= 1;
		// 关闭当前最上层；close 引发的状态变化会经 watcher / MutationObserver 调 sync，
		// 此时 delta 为 0，不会再改动 history
		const layer = layers.find((l) => l.active());
		if (layer) {
			layer.close();
		} else {
			sync();
		}
	});

	for (const layer of layers) {
		watch(layer.active, sync);
	}
	observe_dialog_layers(sync);
	sync();
}

/** 移动端完整层栈：弹窗 > 阅读设置抽屉 > 全屏面板 > 阅读菜单 > 阅读态兜底 */
export function install_mobile_back_stack() {
	const layout_store = useLayoutStore();
	const novel_store = useNovelStore();
	const reader_store = useReaderStore();
	const show_store = useShowStore();

	install_android_back([
		dialog_layer(),
		{
			// 阅读设置抽屉（移动端底部抽屉）
			active: () => reader_store.settingsOpen,
			close: () => reader_store.set_settings_open(false),
		},
		{
			// 全屏面板（目录 / 搜索 / 书签 / 书架等）
			// 未开书时书架（library tab）是常驻壳层，不占返回层；切到其它 Tab 后返回 = 切回书架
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
			// 阅读态书籍菜单（顶栏 + 底部菜单）
			active: () => reader_store.chromeVisible,
			close: () => reader_store.set_chrome(false),
		},
		{
			// 阅读态兜底：所有层都关闭后，返回手势 = 合上书回书架（进度自动保存，无需确认）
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
}
