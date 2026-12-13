import { is_mobile_tauri } from './tauri';

const mobile = is_mobile_tauri();

/** 按平台开关能力，避免业务里散落 `if (android)` */
export const platform_features = {
	/** 选择文件夹并扫描（桌面）；移动仅支持选文件 */
	folderImport: !mobile,
	/** 自定义标题栏、窗口拖拽、最小化等 */
	windowChrome: !mobile,
	/** Ctrl+O 等桌面全局快捷键 */
	desktopHotkeys: !mobile,
	/** 拖拽文件进窗口 */
	fileDrop: !mobile,
	/** 专注 / 阅读态下悬停热区唤出顶栏与底栏 */
	chromeAutohide: !mobile,
	/** 左侧二级面板拖宽分割线 */
	sidebarResize: !mobile,
	/** 未保存偏好时的默认阅读模式 */
	defaultReadingMode: mobile ? 'scroll' : 'paged',
} as const satisfies Record<string, boolean | 'scroll' | 'paged'>;