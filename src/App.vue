<script setup lang="ts">
import BookmarkQuickAdd from './components/BookmarkQuickAdd.vue';
import DesktopShell from './shell/DesktopShell.vue';
import MobileShell from './shell/MobileShell.vue';
import { useAppShell } from './composables/useAppShell';
import FocusModeIndicator from './components/FocusModeIndicator.vue';
import { computed, defineAsyncComponent, onBeforeMount, onMounted, onUnmounted, ref } from 'vue';
import { read_safe_area_inset_top } from './platform/safeArea';
import { ElConfigProvider } from 'element-plus';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import en from 'element-plus/es/locale/lang/en';
import { useLocaleStore } from './store/locale';

const EncodingPicker = defineAsyncComponent(() => import('./components/EncodingPicker.vue'));
const SettingsDrawer = defineAsyncComponent(() => import('./components/RightSidebar/SettingsDrawer.vue'));
const BookImportFlow = defineAsyncComponent(() => import('./components/import/BookImportFlow.vue'));
import { invoke } from '@tauri-apps/api/core';
import { useStyleStore, normalize_text_indent } from './store/style';
import { useCursorStore } from './store/cursor';
import { useLayoutStore } from './store/layout';
import { useReaderStore } from './store/reader';
import { useNovelStore } from './store/novel';
import { useChromeAutoHide } from './composables/useChromeAutoHide';
import { useHotkeys } from './composables/useHotkeys';
import { install_mobile_back_stack } from './platform/backNavigation';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { platform_features } from './platform/features';
import { startup_check_update } from './composables/useUpdater';
import UpdateDialog from './components/UpdateDialog.vue';

type app_style = {
	font_size: number;
	font_weight: number;
	line_height: number;
	font_family: string;
	reading_mode: 'paged' | 'scroll';
	reading_width?: number;
	page_margin?: number;
	paper?: 'default' | 'classic' | 'sepia' | 'parchment' | 'green' | 'darkgreen' | 'dark' | 'custom';
	paragraph_spacing?: number;
	text_indent?: number;
	text_align?: 'left' | 'justify';
	custom_bg?: string | null;
	custom_fg?: string | null;
};

const style_store = useStyleStore();
const cursor_store = useCursorStore();
const layout_store = useLayoutStore();
const reader_store = useReaderStore();
const novel_store = useNovelStore();
const locale_store = useLocaleStore();
const { isMobile } = useAppShell();
const element_locale = computed(() => (locale_store.locale === 'zh-CN' ? zhCn : en));

/** Element Plus 默认距顶 16px；挂载在 body，需叠加安全区，避免顶到系统状态栏 */
const ELEMENT_MESSAGE_DEFAULT_OFFSET = 16;
const MOBILE_MESSAGE_GAP_BELOW_SAFE = 16;
const mobile_message_offset = ref(ELEMENT_MESSAGE_DEFAULT_OFFSET);
const element_message_config = computed(() =>
	isMobile.value ? { offset: mobile_message_offset.value } : undefined,
);
// P2-6：一键加书签对话框
const bookmark_quick_add = ref<InstanceType<typeof BookmarkQuickAdd> | null>(null);
// P1-3：专注模式下 chrome 悬停唤出（顶 / 底热区短暂显示，超时隐藏）
const { chrome_top, chrome_bottom } = useChromeAutoHide();

// P1-4：全局默认快捷键统一注册（Ctrl+F / Ctrl+B / Ctrl+J / Ctrl+, / F11 / Esc）。
// 各阅读器的翻页 / 滚动键在对应阅读器组件内注册；输入框内不劫持由注册表统一处理。
const { register } = useHotkeys();

if (platform_features.desktopHotkeys) {
	register({
		id: 'global.find',
		keys: 'Ctrl+F',
		combo: { key: 'f', ctrl: true },
		handler: () => {
			// 开关语义：已处于搜索面板再按收起
			if (layout_store.navTab === 'find' && layout_store.secondaryOpen) {
				layout_store.close_secondary();
			} else {
				layout_store.open_secondary('find');
			}
		},
	});

	// P2-6：Ctrl+B 改为「在当前位置一键加书签」（弹备注输入框，可留空）；
	// 书签面板从左侧导航栏进入
	register({
		id: 'global.bookmark-add',
		keys: 'Ctrl+B',
		combo: { key: 'b', ctrl: true },
		handler: () => bookmark_quick_add.value?.quick_add(),
	});

	register({
		id: 'global.toc',
		keys: 'Ctrl+J',
		combo: { key: 'j', ctrl: true },
		handler: () => {
			// 开关语义：已处于目录面板再按收起（与 Rail 点击行为一致）
			if (layout_store.navTab === 'toc' && layout_store.secondaryOpen) {
				layout_store.close_secondary();
			} else {
				layout_store.open_secondary('toc');
			}
		},
	});

	register({
		id: 'global.settings',
		keys: 'Ctrl+,',
		combo: { key: ',', ctrl: true },
		handler: () => reader_store.toggle_settings(),
	});

	register({
		id: 'global.fullscreen',
		keys: 'F11',
		combo: { key: 'F11' },
		handler: () => {
			const win = getCurrentWebviewWindow();
			void win.isFullscreen().then((fs) => win.setFullscreen(!fs));
		},
	});
}

// Esc：先关阅读设置抽屉，再退专注（桌面）；移动端阅读态 chrome 由点击正文切换，不依赖 Esc
register({
	id: 'global.escape',
	keys: 'Esc',
	combo: { key: 'Escape' },
	handler: () => {
		if (reader_store.settingsOpen) {
			reader_store.set_settings_open(false);
			return;
		}
		if (layout_store.focusMode) {
			layout_store.set_focus_mode(false);
		}
	},
});

// 浏览器默认行为抑制（打印 / devtools 快捷键），不属于功能快捷键，不进设置页键位表
function on_document_keydown(e: KeyboardEvent) {
	if ((e.key === 'p' || e.key === 'P') && e.ctrlKey) {
		e.preventDefault();
	}
	if ((e.key === 'X' || e.key === 'x') && e.ctrlKey && e.shiftKey) {
		e.preventDefault();
	}
}

onBeforeMount(async () => {
	if (isMobile.value) {
		document.documentElement.classList.add('shell-mobile');
		mobile_message_offset.value =
			ELEMENT_MESSAGE_DEFAULT_OFFSET + read_safe_area_inset_top() + MOBILE_MESSAGE_GAP_BELOW_SAFE;
	}
	const setting = await invoke<app_style>('cfg_app_get_style', {});
	style_store.set(
		setting.font_size,
		setting.font_weight,
		setting.font_family,
		setting.line_height,
		setting.reading_mode ?? platform_features.defaultReadingMode,
		setting.reading_width ?? 780,
		setting.page_margin ?? 40,
		setting.paper ?? 'default',
		setting.paragraph_spacing ?? 7,
		setting.text_indent == null ? 0 : normalize_text_indent(setting.text_indent),
		setting.text_align ?? 'left',
		setting.custom_bg ?? null,
		setting.custom_fg ?? null,
	);
});

onMounted(() => {
	document.oncontextmenu = () => {
		return false;
	};
	document.addEventListener('keydown', on_document_keydown);
	// 旧版本地偏好可能存了「面板收起」，未开书时会露出已废弃的欢迎层
	if (isMobile.value && !novel_store.isopen && !layout_store.secondaryOpen) {
		layout_store.open_secondary('library');
	}
	// 安卓返回手势适配：返回 = 关闭最上层 UI 层（弹窗 > 阅读设置 > 全屏面板 > 阅读菜单 > 合书回书架）
	if (isMobile.value) {
		install_mobile_back_stack();
	}
	// 应用内更新：启动延迟静默检测，有新版本且未被跳过时弹窗提醒
	startup_check_update();
});

onUnmounted(() => {
	document.removeEventListener('keydown', on_document_keydown);
});
</script>

<template>
	<el-config-provider :locale="element_locale" :message="element_message_config">
		<div
			class="MainWindow"
			:class="{ 'mobile-shell': isMobile }"
			:data-shell="isMobile ? 'mobile' : 'desktop'"
			:style="{ cursor: cursor_store.style }"
		>
			<DesktopShell v-if="!isMobile" :chrome-top="chrome_top" :chrome-bottom="chrome_bottom">
				<template #drawer>
					<SettingsDrawer v-show="!layout_store.focusMode" />
				</template>
			</DesktopShell>
			<MobileShell v-else>
				<template #drawer>
					<SettingsDrawer v-show="!layout_store.focusMode" />
				</template>
			</MobileShell>
			<EncodingPicker />
			<!-- P2-6：Ctrl+B 一键加书签 -->
			<BookmarkQuickAdd ref="bookmark_quick_add" />
			<BookImportFlow />
			<FocusModeIndicator />
			<!-- 应用更新：启动检测 / 手动检查共用 -->
			<UpdateDialog />
		</div>
	</el-config-provider>
</template>

<style scoped lang="scss">
.MainWindow {
	display: flex;
	flex-direction: column;
	height: 100vh;
	width: 100vw;
	background: var(--base-bgc);
	overflow: hidden;
	user-select: none;

	&.mobile-shell {
		height: 100dvh;
		padding-top: env(safe-area-inset-top, 0px);
		box-sizing: border-box;

		--titlebar-h: 44px;
		--tap-min: 44px;
		--bottom-nav-item-h: 52px;
	}
}
</style>
