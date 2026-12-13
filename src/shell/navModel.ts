import type { NavTab } from '../store/layout';

/** 未打开书时底栏常驻项 */
export const MOBILE_TABS_IDLE: NavTab[] = ['library', 'history', 'bookmark', 'settings'];

/** 打开书后追加的阅读相关项（与 idle 项合并为可横向滚动的底栏） */
export const MOBILE_TABS_READING_EXTRA: NavTab[] = ['toc', 'find'];

/** 面板标题 i18n key（mobile overlay 顶栏） */
export function mobile_panel_title_key(tab: NavTab): string {
	switch (tab) {
		case 'library':
			return 'nav.library';
		case 'discover':
			return 'nav.discover';
		case 'history':
			return 'nav.history';
		case 'bookmark':
			return 'nav.bookmark';
		case 'toc':
			return 'nav.toc';
		case 'find':
			return 'nav.find';
		case 'settings':
			return 'nav.settings';
		default:
			return 'nav.library';
	}
}