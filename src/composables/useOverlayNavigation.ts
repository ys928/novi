import { platform_features } from '../platform/features';
import { useLayoutStore } from '../store/layout';

/** 移动全屏面板：完成跳转 / 选章后收起，回到阅读主屏 */
export function close_secondary_if_overlay() {
	if (platform_features.panelPresentation !== 'overlay') return;
	useLayoutStore().close_secondary();
}