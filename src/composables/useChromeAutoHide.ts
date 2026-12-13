import { computed, ref, watch } from 'vue';
import { useLayoutStore } from '../store/layout';
import { useNovelStore } from '../store/novel';
import { platform_features } from '../platform/features';

// P1-3 / P1-6：chrome 悬停唤出与低干扰交互
// - 专注模式：始终隐藏 TopBar / 左侧导航 / 底部控制条，顶 / 底热区悬停短暂唤出
// - 阅读态自动隐藏（chromeAutoHide 偏好，默认关）：打开书后同样按热区唤出
// - 非上述状态 chrome 常驻
// 热区监听挂在 document 上，只做「显隐」不拦截点击，与翻页热区（左右竖条）
// 互不冲突：上下横条只影响 chrome 显隐，左右竖条只负责翻页。

/** 顶部唤出热区高度（px，覆盖 TopBar 自身高度） */
const TOP_ZONE_PX = 56;
/** 底部唤出热区高度（px，覆盖 ReaderControls 自身高度） */
const BOTTOM_ZONE_PX = 64;
/** 移动底栏占位（唤出 ReaderControls 时避开 BottomNav） */
const MOBILE_BOTTOM_NAV_PX = 58;
/** 显示后无后续移入动作的隐藏延时（ms） */
const HIDE_DELAY_MS = 2400;

// 模块级共享状态：App 只有一个，chrome 显隐全局唯一
const chrome_top = ref(true);
const chrome_bottom = ref(true);

let installed = false;
let hide_timer: number | undefined;

function clear_hide_timer() {
	if (hide_timer !== undefined) {
		window.clearTimeout(hide_timer);
		hide_timer = undefined;
	}
}

function schedule_hide() {
	clear_hide_timer();
	hide_timer = window.setTimeout(() => {
		chrome_top.value = false;
		chrome_bottom.value = false;
		hide_timer = undefined;
	}, HIDE_DELAY_MS);
}

export function useChromeAutoHide() {
	const layout_store = useLayoutStore();
	const novel_store = useNovelStore();

	// 自动隐藏生效条件：
	// - 桌面：专注模式，或（开启偏好且正在阅读）
	// - 移动：打开书或专注模式（底栏仍常驻，顶栏与章节条可收起）
	const autohide_active = computed(() => {
		if (platform_features.touchChrome) {
			return layout_store.focusMode || novel_store.isopen;
		}
		return (
			platform_features.chromeAutohide &&
			(layout_store.focusMode || (layout_store.chromeAutoHide && novel_store.isopen))
		);
	});

	function bottom_zone_y(): number {
		const inset = platform_features.touchChrome ? MOBILE_BOTTOM_NAV_PX : 0;
		return window.innerHeight - BOTTOM_ZONE_PX - inset;
	}

	function hit_chrome_zones(clientY: number) {
		if (clientY <= TOP_ZONE_PX) {
			chrome_top.value = true;
			schedule_hide();
		} else if (clientY >= bottom_zone_y()) {
			chrome_bottom.value = true;
			schedule_hide();
		}
	}

	if (!installed) {
		installed = true;

		watch(
			autohide_active,
			(active) => {
				if (active) {
					// 进入隐藏态：先全部隐藏，等鼠标移入热区再唤出
					chrome_top.value = false;
					chrome_bottom.value = false;
				} else {
					clear_hide_timer();
					chrome_top.value = true;
					chrome_bottom.value = true;
				}
			},
			{ immediate: true },
		);

		document.addEventListener('mousemove', (e: MouseEvent) => {
			if (!autohide_active.value || platform_features.touchChrome) return;
			hit_chrome_zones(e.clientY);
		});

		document.addEventListener(
			'touchstart',
			(e: TouchEvent) => {
				if (!autohide_active.value || !platform_features.touchChrome) return;
				const y = e.touches[0]?.clientY;
				if (y === undefined) return;
				hit_chrome_zones(y);
			},
			{ passive: true },
		);
	}

	return { chrome_top, chrome_bottom, autohide_active };
}
