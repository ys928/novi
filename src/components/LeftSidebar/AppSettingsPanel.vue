<script setup lang="ts">
// P0-3：应用设置面板 —— 一级导航「设置」的二级内容
// 当前包含原「工具箱」的数据备份能力；阅读排版设置在右侧设置抽屉（P0-4 起为唯一入口）
// P1-4：快捷键只读键位表 + 冲突提示
// P2-10：快捷键自定义 —— 单击键位按钮捕获新组合，写入 localStorage 持久化，可恢复默认
import Toolbox from './Toolbox.vue';
import { close_secondary_if_overlay } from '../../composables/useOverlayNavigation';
import { platform_features } from '../../platform/features';
import { useReaderStore } from '../../store/reader';
import { useNovelStore } from '../../store/novel';
import { useStatsStore } from '../../store/stats';
import {
	list_hotkeys,
	format_combo,
	set_hotkey_override,
	detect_hotkey_conflicts,
	HotkeyCombo,
} from '../../composables/useHotkeys';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElIcon, ElMessage, ElSelect, ElOption, ElScrollbar } from 'element-plus';
import { Setting, Warning, Timer, Reading } from '@element-plus/icons-vue';
import { useAppShell } from '../../composables/useAppShell';
import { resolveHotkeyLabel } from '../../i18n';
import { useLocaleStore } from '../../store/locale';
import type { AppLocale } from '../../i18n';
import { toggle_app_theme, useAppTheme } from '../../composables/useAppTheme';
import { getVersion } from '@tauri-apps/api/app';
import { manual_check_update, update_checking } from '../../composables/useUpdater';

const { t } = useI18n();
const { isMobile } = useAppShell();
const reader_store = useReaderStore();
const locale_store = useLocaleStore();
const novel_store = useNovelStore();
// P2-8：阅读统计（今日时长 / 累计时长 / 当前书完成度）
const stats_store = useStatsStore();
// 应用主题（浅色 / 深色）——原顶栏的切换入口，安卓端顶栏移除后收进设置页
const { style_mode } = useAppTheme();

function on_toggle_theme() {
	ElMessage.success(t(toggle_app_theme() === 'dark' ? 'theme.dark' : 'theme.light'));
}

// P2-10：可编辑键位列表（list_hotkeys 基于非响应式注册表，用 refresh 计数驱动刷新）
const refresh_tick = ref(0);
const hotkey_rows = computed(() => {
	void refresh_tick.value;
	return list_hotkeys().filter((h) => h.keys);
});

const language_options: { value: AppLocale; labelKey: string }[] = [
	{ value: 'zh-CN', labelKey: 'language.zhCN' },
	{ value: 'en-US', labelKey: 'language.enUS' },
];

function hotkey_label(id: string, fallback?: string) {
	return resolveHotkeyLabel(id, fallback);
}

const conflicts = computed(() => {
	void refresh_tick.value;
	return detect_hotkey_conflicts();
});
const conflict_detail = computed(() => {
	const sep = locale_store.locale === 'zh-CN' ? '；' : '; ';
	return conflicts.value.map((c) => c.ids.join(', ')).join(sep);
});

// 捕获新键位状态
const capturing_id = ref<string | null>(null);

const MODIFIER_ONLY_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta']);

function on_capture_keydown(e: KeyboardEvent) {
	if (!capturing_id.value) return;
	e.preventDefault();
	e.stopImmediatePropagation();
	if (e.key === 'Escape') {
		capturing_id.value = null;
		return;
	}
	if (MODIFIER_ONLY_KEYS.has(e.key)) return; // 等待完整组合
	const combo: HotkeyCombo = {
		key: e.key,
		ctrl: e.ctrlKey,
		shift: e.shiftKey,
		alt: e.altKey,
	};
	set_hotkey_override(capturing_id.value, combo);
	capturing_id.value = null;
	refresh_tick.value += 1;
}

function start_capture(id: string) {
	capturing_id.value = id;
	window.addEventListener('keydown', on_capture_keydown, { capture: true });
}

function stop_capture() {
	capturing_id.value = null;
	window.removeEventListener('keydown', on_capture_keydown, { capture: true });
}

function reset_one(id: string) {
	set_hotkey_override(id, null);
	refresh_tick.value += 1;
}

function reset_all() {
	for (const row of hotkey_rows.value) {
		if (row.overridden) set_hotkey_override(row.id, null);
	}
	refresh_tick.value += 1;
	ElMessage.success(t('book.hotkeysReset'));
}

function on_locale_change(value: AppLocale) {
	void locale_store.setLocale(value);
}

// 软件更新：当前版本号 + 手动检查入口（启动时另有静默检查，见 useUpdater）
const app_version = ref('');
onMounted(async () => {
	try {
		app_version.value = await getVersion();
	} catch {
		app_version.value = '';
	}
});

function on_check_update() {
	void manual_check_update();
}

onUnmounted(stop_capture);
</script>

<template>
	<div class="AppSettingsPanel panel-shell" :class="{ 'is-mobile': isMobile }">
		<template v-if="isMobile">
			<el-scrollbar class="mobile-settings-scroll">
				<div class="mobile-settings-body">
					<div class="mobile-section-label">{{ $t('appSettings.stats') }}</div>
					<div class="mobile-group">
						<div class="mobile-row">
							<el-icon :size="18" class="row-icon"><Timer /></el-icon>
							<span class="row-label">{{ $t('appSettings.todayReading') }}</span>
							<span class="row-value">{{ stats_store.today_label }}</span>
						</div>
						<div class="mobile-row">
							<el-icon :size="18" class="row-icon"><Timer /></el-icon>
							<span class="row-label">{{ $t('appSettings.totalReading') }}</span>
							<span class="row-value">{{ stats_store.total_label }}</span>
						</div>
						<div v-if="novel_store.isopen" class="mobile-row">
							<el-icon :size="18" class="row-icon"><Reading /></el-icon>
							<span class="row-label row-label--clip">{{ novel_store.name }}</span>
							<span class="row-value">{{ novel_store.progress_pct }}%</span>
						</div>
					</div>

					<div class="mobile-section-label">{{ $t('appSettings.appearance') }}</div>
					<div class="mobile-group">
						<button type="button" class="mobile-row mobile-row--btn" @click="on_toggle_theme">
							<!-- 通用主题图标：半填充对比圆（不绑定具体明暗形态） -->
							<svg class="row-icon theme-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
								<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2" />
								<path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
							</svg>
							<span class="row-label">{{ style_mode ? $t('theme.toLight') : $t('theme.toDark') }}</span>
							<span class="row-value">{{ style_mode ? $t('theme.dark') : $t('theme.light') }}</span>
						</button>
					</div>

					<div class="mobile-section-label">{{ $t('appSettings.language') }}</div>
					<div class="mobile-group">
						<div class="mobile-row mobile-row--field">
							<span class="row-label">{{ $t('appSettings.language') }}</span>
							<el-select
								:model-value="locale_store.locale"
								class="mobile-locale-select"
								size="small"
								@change="on_locale_change($event as AppLocale)"
							>
								<el-option
									v-for="opt in language_options"
									:key="opt.value"
									:label="$t(opt.labelKey)"
									:value="opt.value"
								/>
							</el-select>
						</div>
					</div>

					<div class="mobile-section-label">{{ $t('appSettings.update') }}</div>
					<div class="mobile-group">
						<button
							type="button"
							class="mobile-row mobile-row--btn"
							:disabled="update_checking"
							@click="on_check_update"
						>
							<span class="row-label">{{ $t('update.currentVersion') }}</span>
							<span class="row-value">
								{{ update_checking ? $t('update.checking') : `v${app_version}` }}
							</span>
						</button>
					</div>

					<div class="mobile-section-label">{{ $t('appSettings.backup') }}</div>
					<Toolbox variant="mobile-list" />
				</div>
			</el-scrollbar>
		</template>

		<template v-else>
			<div class="panel-title">{{ $t('appSettings.title') }}</div>
			<!-- P2-8：阅读统计（本地聚合） -->
			<div class="section-label">{{ $t('appSettings.stats') }}</div>
			<div class="stats-box">
				<div class="stat-row">
					<span class="stat-label">{{ $t('appSettings.todayReading') }}</span>
					<span class="stat-value">{{ stats_store.today_label }}</span>
				</div>
				<div class="stat-row">
					<span class="stat-label">{{ $t('appSettings.totalReading') }}</span>
					<span class="stat-value">{{ stats_store.total_label }}</span>
				</div>
				<div v-if="novel_store.isopen" class="stat-row">
					<span class="stat-label">{{ novel_store.name }} · {{ $t('common.progressSuffix') }}</span>
					<span class="stat-value">{{ novel_store.progress_pct }}%</span>
				</div>
			</div>
			<div class="section-label">{{ $t('appSettings.typography') }}</div>
			<div class="panel-hint">{{ $t('appSettings.typographyHint') }}</div>
			<div class="drawer-entry">
				<button
					class="entry-btn"
					@click="
						reader_store.set_settings_open(true);
						close_secondary_if_overlay();
					"
				>
					<el-icon size="14"><Setting /></el-icon>
					<span>{{ $t('appSettings.openReadingDrawer') }}</span>
				</button>
			</div>
			<!-- P2-10：快捷键自定义（仅桌面） -->
			<template v-if="platform_features.desktopHotkeys">
				<div class="section-label">
					{{ $t('appSettings.hotkeys') }}
					<button v-if="hotkey_rows.some((r) => r.overridden)" class="reset-all" @click="reset_all">
						{{ $t('appSettings.resetAllHotkeys') }}
					</button>
				</div>
				<div class="hotkey-box">
					<div v-if="conflicts.length > 0" class="hotkey-conflict">
						<el-icon size="13"><Warning /></el-icon>
						<span>{{ $t('appSettings.hotkeyConflict', { count: conflicts.length, detail: conflict_detail }) }}</span>
					</div>
					<div v-for="row in hotkey_rows" :key="row.id" class="hotkey-row">
						<span class="hk-label">{{ hotkey_label(row.id, row.label) }}</span>
						<span class="hk-actions">
							<button
								class="hk-keys clickable"
								:class="{ capturing: capturing_id === row.id, custom: row.overridden }"
								:title="capturing_id === row.id ? $t('appSettings.captureKeysTitle') : $t('appSettings.editKeysTitle')"
								@click="capturing_id === row.id ? stop_capture() : start_capture(row.id)"
							>
								{{ capturing_id === row.id ? $t('appSettings.captureKeys') : format_combo(row.combo) }}
							</button>
							<button
								v-if="row.overridden"
								class="hk-reset"
								:title="$t('appSettings.resetHotkey')"
								@click="reset_one(row.id)"
							>
								↺
							</button>
						</span>
					</div>
					<div class="hotkey-note">{{ $t('appSettings.hotkeyNote') }}</div>
				</div>
			</template>
			<div class="section-label">{{ $t('appSettings.language') }}</div>
			<div class="locale-box">
				<el-select
					:model-value="locale_store.locale"
					class="locale-select"
					@change="on_locale_change($event as AppLocale)"
				>
					<el-option v-for="opt in language_options" :key="opt.value" :label="$t(opt.labelKey)" :value="opt.value" />
				</el-select>
			</div>
			<!-- 软件更新：当前版本 + 手动检查 -->
			<div class="section-label">{{ $t('appSettings.update') }}</div>
			<div class="update-box">
				<div class="update-meta">
					<span class="update-label">{{ $t('update.currentVersion') }}</span>
					<span class="update-version">v{{ app_version }}</span>
				</div>
				<button
					type="button"
					class="update-check-btn"
					:class="{ 'is-checking': update_checking }"
					:disabled="update_checking"
					@click="on_check_update"
				>
					<span v-if="update_checking" class="update-check-spinner" aria-hidden="true"></span>
					<span>{{ update_checking ? $t('update.checking') : $t('update.check') }}</span>
				</button>
			</div>
			<div class="section-label">{{ $t('appSettings.backup') }}</div>
			<Toolbox />
		</template>
	</div>
</template>

<style scoped lang="scss">
.AppSettingsPanel {
	.section-label {
		flex-shrink: 0;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 2px 16px 6px;
		font-size: 11px;
		letter-spacing: 0.06em;
		color: var(--text-color1);

		.reset-all {
			border: none;
			background: transparent;
			color: var(--accent-strong);
			font-size: 11px;
			cursor: pointer;

			&:hover {
				text-decoration: underline;
			}
		}
	}

	// 排版入口说明：区分「应用设置」与顶栏「阅读排版」抽屉
	.panel-hint {
		flex-shrink: 0;
		padding: 0 16px 8px;
		font-size: 11px;
		line-height: 1.5;
		color: var(--text-color1);
	}

	// P2-8：阅读统计
	.stats-box {
		flex-shrink: 0;
		margin: 0 12px 10px;
		padding: 8px 12px;
		border: 1px solid var(--border-color);
		border-radius: var(--radius-md);
		background: var(--surface-raised);

		.stat-row {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 10px;
			padding: 3px 0;
			font-size: 12px;
			color: var(--text-color1);

			.stat-label {
				min-width: 0;
				overflow: hidden;
				text-overflow: ellipsis;
				white-space: nowrap;
			}

			.stat-value {
				flex-shrink: 0;
				color: var(--text-color);
				font-variant-numeric: tabular-nums;
			}
		}
	}

	.drawer-entry {
		flex-shrink: 0;
		padding: 0 12px 10px;

		.entry-btn {
			width: 100%;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			gap: 6px;
			padding: 6px 0;
			border: 1px solid var(--border-color);
			border-radius: var(--radius-sm);
			background: var(--surface-raised);
			color: var(--text-color1);
			font-size: 12px;
			cursor: pointer;
			transition:
				background-color 0.18s var(--ease),
				color 0.18s var(--ease);

			&:hover {
				background: var(--hover-color);
				color: var(--text-color);
			}
		}
	}

	.hotkey-box {
		flex-shrink: 0;
		margin: 0 12px 10px;
		padding: 6px 10px;
		border: 1px solid var(--border-color);
		border-radius: var(--radius-md);
		background: var(--surface-raised);

		.hotkey-conflict {
			display: flex;
			align-items: center;
			gap: 6px;
			padding: 4px 0;
			font-size: 11px;
			color: var(--warning-color, #d9a03c);
		}

		.hotkey-row {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 10px;
			padding: 3px 0;
			font-size: 12px;
			color: var(--text-color1);

			.hk-label {
				min-width: 0;
				overflow: hidden;
				text-overflow: ellipsis;
				white-space: nowrap;
			}

			.hk-actions {
				flex-shrink: 0;
				display: inline-flex;
				align-items: center;
				gap: 4px;
			}

			.hk-keys {
				padding: 1px 8px;
				border: 1px solid var(--border-color);
				border-radius: var(--radius-sm);
				background: var(--surface);
				font-size: 11px;
				font-family: Consolas, monospace;
				color: var(--text-color);
				cursor: default;
				white-space: nowrap;

				&.clickable {
					cursor: pointer;
					transition:
						border-color 0.15s var(--ease),
						color 0.15s var(--ease);

					&:hover {
						border-color: color-mix(in srgb, var(--accent) 55%, var(--border-color));
						color: var(--accent-strong);
					}
				}

				&.custom {
					border-color: color-mix(in srgb, var(--accent) 55%, var(--border-color));
					color: var(--accent-strong);
				}

				&.capturing {
					border-color: var(--accent);
					color: var(--accent-strong);
					animation: pulse-border 1s infinite;
				}
			}

			.hk-reset {
				width: 20px;
				height: 20px;
				border: 1px solid var(--border-color);
				border-radius: var(--radius-sm);
				background: var(--surface);
				color: var(--text-color1);
				font-size: 12px;
				line-height: 1;
				cursor: pointer;

				&:hover {
					color: var(--text-color);
				}
			}
		}

		.hotkey-note {
			padding: 5px 0 2px;
			font-size: 11px;
			color: var(--text-color1);
			opacity: 0.75;
		}
	}

	.locale-box {
		flex-shrink: 0;
		margin: 0 12px 10px;
		padding: 8px 10px;
		border: 1px solid var(--border-color);
		border-radius: var(--radius-md);
		background: var(--surface-raised);

		.locale-select {
			width: 100%;
		}
	}

	// 软件更新：当前版本 + 手动检查入口
	.update-box {
		flex-shrink: 0;
		margin: 0 12px 10px;
		padding: 8px 10px;
		border: 1px solid var(--border-color);
		border-radius: var(--radius-md);
		background: var(--surface-raised);
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;

		.update-meta {
			min-width: 0;
			display: flex;
			flex-direction: column;
			gap: 2px;
		}

		.update-label {
			font-size: 11px;
			color: var(--text-color1);
			line-height: 1.3;
		}

		.update-version {
			font-size: 12px;
			color: var(--text-color);
			font-variant-numeric: tabular-nums;
			font-weight: 500;
		}

		.update-check-btn {
			flex-shrink: 0;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			gap: 6px;
			padding: 5px 12px;
			border: 1px solid color-mix(in srgb, var(--accent) 32%, var(--border-color));
			border-radius: var(--radius-sm);
			background: color-mix(in srgb, var(--accent) 10%, var(--surface));
			color: var(--accent-strong);
			font-size: 11px;
			line-height: 1.35;
			white-space: nowrap;
			cursor: pointer;
			transition:
				background-color 0.18s var(--ease),
				border-color 0.18s var(--ease),
				color 0.18s var(--ease),
				opacity 0.18s var(--ease);

			&:hover:not(:disabled) {
				background: color-mix(in srgb, var(--accent) 18%, var(--surface));
				border-color: color-mix(in srgb, var(--accent) 50%, var(--border-color));
				color: var(--text-color);
			}

			&:active:not(:disabled) {
				background: color-mix(in srgb, var(--accent) 22%, var(--hover-color));
			}

			&:disabled {
				cursor: default;
				opacity: 0.85;
			}

			&.is-checking {
				border-color: var(--border-color);
				background: var(--surface);
				color: var(--text-color1);
			}
		}

		.update-check-spinner {
			width: 12px;
			height: 12px;
			border: 2px solid color-mix(in srgb, var(--text-color1) 35%, transparent);
			border-top-color: var(--accent-strong);
			border-radius: 50%;
			animation: update-spin 0.75s linear infinite;
		}
	}
}

@keyframes update-spin {
	to {
		transform: rotate(360deg);
	}
}

@keyframes pulse-border {
	0%,
	100% {
		border-color: var(--accent);
	}
	50% {
		border-color: color-mix(in srgb, var(--accent) 40%, transparent);
	}
}

.AppSettingsPanel.is-mobile {
	display: flex;
	flex-direction: column;
	min-height: 0;

	.mobile-settings-scroll {
		flex: 1;
		min-height: 0;
	}

	.mobile-settings-body {
		padding: 4px 12px calc(16px + env(safe-area-inset-bottom, 0px));
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.mobile-section-label {
		padding: 8px 4px 2px;
		font-size: 11px;
		letter-spacing: 0.06em;
		color: var(--text-color1);
	}

	.mobile-group {
		border: 1px solid var(--border-color);
		border-radius: var(--radius-md);
		background: var(--surface-raised);
		overflow: hidden;
	}

	.mobile-row {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 42px;
		padding: 8px 12px;
		font-size: 13px;
		color: var(--text-color);

		& + & {
			border-top: 1px solid var(--border-subtle);
		}
	}

	.row-icon {
		flex-shrink: 0;
		color: var(--text-color1);
	}

	.row-label {
		flex: 1;
		min-width: 0;
		line-height: 1.35;

		&--clip {
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
	}

	.row-value {
		flex-shrink: 0;
		max-width: 46%;
		font-size: 12px;
		color: var(--text-color1);
		font-variant-numeric: tabular-nums;
		text-align: right;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.row-chevron {
		flex-shrink: 0;
		color: var(--text-color1);
		opacity: 0.7;
	}

	.mobile-row--btn {
		width: 100%;
		border: none;
		background: transparent;
		text-align: left;
		cursor: pointer;

		&:active:not(:disabled) {
			background: var(--hover-color);
		}

		&:disabled {
			cursor: default;
			opacity: 0.75;
		}
	}

	.mobile-row--field {
		gap: 12px;

		.row-label {
			flex: 0 1 auto;
		}
	}

	.mobile-locale-select {
		flex: 1;
		min-width: 0;
		max-width: 11rem;
		margin-left: auto;

		:deep(.el-select__wrapper) {
			min-height: 32px;
		}
	}
}
</style>
