import { is_mobile_tauri } from './tauri';

const mobile = is_mobile_tauri();

export type ShellKind = 'desktop' | 'mobile';
export type PanelPresentation = 'docked' | 'overlay';

/** 按平台开关能力，避免业务里散落 `if (android)` */
export const platform_features = {
	/** 应用壳：桌面三栏 vs 移动底 Tab + 全屏面板 */
	shellKind: (mobile ? 'mobile' : 'desktop') as ShellKind,
	/** 左二级面板：侧边固定 vs 全屏覆盖 */
	panelPresentation: (mobile ? 'overlay' : 'docked') as PanelPresentation,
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
	/** 触控设备：阅读时顶/底轻触唤出 chrome（替代鼠标热区） */
	touchChrome: mobile,
	/** 左侧二级面板拖宽分割线 */
	sidebarResize: !mobile,
	/** 未保存偏好时左二级是否默认展开（移动未开书时默认进书架，避免空白欢迎页） */
	defaultSecondaryOpen: mobile,
	/** 打开书籍后是否自动展开目录面板 */
	autoOpenTocOnBookOpen: !mobile,
	/** 未保存偏好时的默认阅读模式 */
	defaultReadingMode: mobile ? 'scroll' : 'paged',
	/** 应用内自动安装更新（桌面走 updater 插件；移动端跳浏览器下载 APK） */
	autoUpdateInstall: !mobile,
} as const satisfies Record<string, boolean | 'scroll' | 'paged' | ShellKind | PanelPresentation>;
