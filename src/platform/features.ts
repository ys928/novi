import { is_mobile_tauri } from './tauri';

/** 按平台开关能力，避免业务里散落 `if (android)` */
export const platform_features = {
	/** 选择文件夹并扫描（桌面）；移动仅支持选文件 */
	folderImport: !is_mobile_tauri(),
	/** 自定义标题栏、窗口拖拽、最小化等 */
	windowChrome: !is_mobile_tauri(),
	/** Ctrl+O 等桌面全局快捷键 */
	desktopHotkeys: !is_mobile_tauri(),
	/** 拖拽文件进窗口 */
	fileDrop: !is_mobile_tauri(),
	/** 专注 / 阅读态下悬停热区唤出顶栏与底栏 */
	chromeAutohide: !is_mobile_tauri(),
	/** 左侧二级面板拖宽分割线 */
	sidebarResize: !is_mobile_tauri(),
} as const;