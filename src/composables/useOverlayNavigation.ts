import { platform_features } from '../platform/features';
import { useLayoutStore } from '../store/layout';
import { useNovelStore } from '../store/novel';
import { useReaderStore } from '../store/reader';

/** 移动全屏面板：完成跳转 / 选章后收起，回到阅读主屏 */
export function close_secondary_if_overlay() {
	if (platform_features.panelPresentation !== 'overlay') return;
	const layout_store = useLayoutStore();
	// 未开书时收起面板只会露出已移除的欢迎页，改为保持书架在前台
	if (!useNovelStore().isopen) {
		layout_store.open_secondary('library');
		return;
	}
	layout_store.close_secondary();
	// 移动端：跳转 / 选章完成后回到全屏阅读，书籍级顶栏 / 底部菜单随之收起
	if (platform_features.touchChrome) {
		useReaderStore().set_chrome(false);
	}
}
