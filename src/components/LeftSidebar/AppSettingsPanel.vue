<script setup lang="ts">
// P0-3：应用设置面板 —— 一级导航「设置」的二级内容
// 当前包含原「工具箱」的数据备份能力；阅读排版设置在右侧设置抽屉（P0-4 起为唯一入口）
// P1-4：快捷键只读键位表 + 冲突提示
// P2-10：快捷键自定义 —— 单击键位按钮捕获新组合，写入 localStorage 持久化，可恢复默认
import Toolbox from './Toolbox.vue';
import { close_secondary_if_overlay } from '../../composables/useOverlayNavigation';
import { platform_features } from '../../platform/features';
import { useLayoutStore } from '../../store/layout';
import { useNovelStore } from '../../store/novel';
import { useStatsStore } from '../../store/stats';
import {
	list_hotkeys,
	format_combo,
	set_hotkey_override,
	detect_hotkey_conflicts,
	HotkeyCombo,
} from '../../composables/useHotkeys';
import { computed, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElIcon, ElMessage, ElSelect, ElOption, ElScrollbar, ElTooltip } from 'element-plus';
import { Setting, Warning, Timer, Reading, InfoFilled } from '@element-plus/icons-vue';
import { useAppShell } from '../../composables/useAppShell';
import { resolveHotkeyLabel } from '../../i18n';
import { useLocaleStore } from '../../store/locale';
import type { AppLocale } from '../../i18n';

const { t } = useI18n();
const { isMobile } = useAppShell();
const layout_store = useLayoutStore();
const locale_store = useLocaleStore();
const novel_store = useNovelStore();
// P2-8：阅读统计（今日时长 / 累计时长 / 当前书完成度）
const stats_store = useStatsStore();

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

onUnmounted(stop_capture);
</script>

<template>
	<div class="AppSettingsPanel panel-shell" :class="{ 'is-mobile': isMobile }">
		<template v-if="isMobile">
			<el-scrollbar class="mobile-settings-scroll">
				<div class="mobile-settings-body">
					<div class="mobile-tile-grid cols-2">
						<div class="mobile-stat-tile">
							<el-icon :size="26" class="tile-icon"><Timer /></el-icon>
							<span class="tile-label">{{ $t('appSettings.todayReading') }}</span>
							<span class="tile-value">{{ stats_store.today_label }}</span>
						</div>
						<div class="mobile-stat-tile">
							<el-icon :size="26" class="tile-icon"><Timer /></el-icon>
							<span class="tile-label">{{ $t('appSettings.totalReading') }}</span>
							<span class="tile-value">{{ stats_store.total_label }}</span>
						</div>
						<div v-if="novel_store.isopen" class="mobile-stat-tile span-2">
							<span class="tile-label">{{ novel_store.name }}</span>
							<span class="tile-value">{{ novel_store.progress_pct }}% {{ $t('common.progressSuffix') }}</span>
						</div>
					</div>

					<div class="mobile-tile-grid cols-2">
						<button
							type="button"
							class="mobile-action-tile"
							@click="
								layout_store.set_settings_open(true);
								close_secondary_if_overlay();
							"
						>
							<el-icon :size="28" class="tile-icon"><Reading /></el-icon>
							<span class="tile-label">{{ $t('appSettings.typography') }}</span>
						</button>
					</div>

					<div class="mobile-group-head">
						<span>{{ $t('appSettings.language') }}</span>
						<el-tooltip :content="$t('appSettings.languageHint')" placement="top" :show-after="400">
							<span class="group-info" role="img" :aria-label="$t('appSettings.languageHint')">
								<el-icon :size="16"><InfoFilled /></el-icon>
							</span>
						</el-tooltip>
					</div>
					<div class="mobile-tile-grid cols-2">
						<button
							v-for="opt in language_options"
							:key="opt.value"
							type="button"
							class="mobile-action-tile"
							:class="{ active: locale_store.locale === opt.value }"
							@click="on_locale_change(opt.value)"
						>
							<span class="tile-label">{{ $t(opt.labelKey) }}</span>
						</button>
					</div>

					<div class="mobile-group-head">
						<span>{{ $t('appSettings.backup') }}</span>
					</div>
					<Toolbox variant="mobile-grid" />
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
		<div class="drawer-entry">
			<button
				class="entry-btn"
				@click="
					layout_store.set_settings_open(true);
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
			<div class="locale-hint">{{ $t('appSettings.languageHint') }}</div>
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

		.locale-hint {
			margin-top: 6px;
			font-size: 11px;
			color: var(--text-color1);
			opacity: 0.75;
			line-height: 1.45;
		}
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
		padding: 16px 16px calc(24px + env(safe-area-inset-bottom, 0px));
		display: flex;
		flex-direction: column;
		gap: 20px;
	}

	.mobile-tile-grid {
		display: grid;
		gap: 12px;

		&.cols-2 {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		&.cols-3 {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}

	.mobile-stat-tile,
	.mobile-action-tile {
		min-height: 100px;
		padding: 14px 12px;
		border: 1px solid var(--border-color);
		border-radius: var(--radius-lg, 12px);
		background: var(--surface-raised);
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 8px;
		text-align: center;
	}

	.mobile-stat-tile {
		.tile-icon {
			color: var(--accent-strong);
		}

		.tile-label {
			font-size: 14px;
			color: var(--text-color1);
			line-height: 1.3;
		}

		.tile-value {
			font-size: 17px;
			font-weight: 600;
			color: var(--text-color);
			font-variant-numeric: tabular-nums;
		}

		&.span-2 {
			grid-column: span 2;
			min-height: 72px;
			flex-direction: row;
			justify-content: space-between;
			padding: 16px 18px;

			.tile-label {
				flex: 1;
				min-width: 0;
				text-align: left;
				font-size: 15px;
				color: var(--text-color);
				overflow: hidden;
				text-overflow: ellipsis;
				white-space: nowrap;
			}

			.tile-value {
				flex-shrink: 0;
				font-size: 16px;
			}
		}
	}

	.mobile-action-tile {
		background: var(--surface-raised);
		color: var(--text-color);
		cursor: pointer;
		transition:
			background-color 0.15s var(--ease),
			box-shadow 0.15s var(--ease);

		.tile-icon {
			color: var(--accent-strong);
		}

		.tile-label {
			font-size: 15px;
			font-weight: 500;
			line-height: 1.35;
		}

		&:active {
			background: var(--hover-color);
		}

		&.active {
			box-shadow: inset 0 0 0 2px var(--accent-strong);
			color: var(--accent-strong);
		}
	}

	.mobile-group-head {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 4px;
		font-size: 13px;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--text-color1);

		.group-info {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			width: 28px;
			height: 28px;
			border-radius: 50%;
			cursor: help;
			opacity: 0.9;
		}
	}
}
</style>
