<script setup lang="ts">
import { computed, onBeforeMount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAppShell } from '../../composables/useAppShell';
import { platform_features } from '../../platform/features';
import { useStyleStore, PAPER_KINDS, PaperKind, TextAlign } from '../../store/style';
import { useLayoutStore } from '../../store/layout';
import { useReaderStore } from '../../store/reader';
import { useNovelStore } from '../../store/novel';
import { useAutoReadStore } from '../../store/autoread';
import { Novel } from '../../api/novel';
import { ElInputNumber, ElSelect, ElOption, ElSlider, ElSwitch, ElIcon, ElColorPicker, ElMessage } from 'element-plus';
import { Close } from '@element-plus/icons-vue';
import ReadingAaSlider from '../reading/ReadingAaSlider.vue';
import MobileSettingDisclosure from '../reading/MobileSettingDisclosure.vue';

const paper_swatches: Record<PaperKind, { bg: string; fg: string }> = {
	default: { bg: 'var(--surface)', fg: 'var(--text-color)' },
	classic: { bg: '#ffffff', fg: '#2f3238' },
	sepia: { bg: '#f6eedd', fg: '#4a4238' },
	parchment: { bg: '#f1e4cd', fg: '#5b4a35' },
	green: { bg: '#dce8d4', fg: '#2f3d2f' },
	darkgreen: { bg: '#24312a', fg: '#b8cabb' },
	dark: { bg: '#17181a', fg: '#c9c9c9' },
	custom: { bg: '#20242b', fg: '#cdd3de' },
};

const format_line_height = (v: number) => (v / 10).toFixed(1);
const format_paragraph_em = (v: number) => (v / 10).toFixed(1);
const format_auto_read_speed = (v: number) => `${v}s`;

/** 安卓端页边距超过约 30px 后视觉变化很小 */
const MOBILE_PAGE_MARGIN_MIN = 8;
const MOBILE_PAGE_MARGIN_MAX = 30;
const MOBILE_TEXT_INDENT_MIN = -4;
const MOBILE_TEXT_INDENT_MAX = 4;

const { t } = useI18n();
const { isMobile } = useAppShell();
const style_store = useStyleStore();
const layout_store = useLayoutStore();
const reader_store = useReaderStore();
const novel_store = useNovelStore();

const fonts = [
	{ value: '楷体', labelKey: 'fonts.kaiti' },
	{ value: '宋体', labelKey: 'fonts.songti' },
	{ value: '仿宋', labelKey: 'fonts.fangsong' },
	{ value: '黑体', labelKey: 'fonts.heiti' },
];

const paper_options = computed(() =>
	PAPER_KINDS.map((value) => ({
		value,
		label: t(`paper.${value}`),
	})),
);

const align_options = computed(() => [
	{ value: 'left' as TextAlign, label: t('readingSettings.alignLeft') },
	{ value: 'justify' as TextAlign, label: t('readingSettings.alignJustify') },
]);

const font_size = ref(0);
const font_weight = ref(0);
const line_height = ref(0);
const font_family = ref('');
const reading_mode = ref<'paged' | 'scroll'>('paged');
const reading_width = ref(780);
const page_margin = ref(40);
const paper = ref<PaperKind>('default');
// P2-1：纸张为 custom 时的自定义背景 / 字色
const custom_bg = ref('#20242b');
const custom_fg = ref('#cdd3de');
// P2-1：段距 / 首行缩进 / 对齐（缩进为字符数语义：正数额外缩进，负数移除行首空白）
const paragraph_spacing = ref(7);
const text_indent = ref(0);
const text_align = ref<TextAlign>('left');

const mobile_page_margin = computed({
	get: () => Math.min(MOBILE_PAGE_MARGIN_MAX, Math.max(MOBILE_PAGE_MARGIN_MIN, page_margin.value)),
	set: (v: number) => {
		page_margin.value = v;
	},
});
const mobile_text_indent = computed({
	get: () => Math.min(MOBILE_TEXT_INDENT_MAX, Math.max(MOBILE_TEXT_INDENT_MIN, text_indent.value)),
	set: (v: number) => {
		text_indent.value = v;
	},
});
// 首行缩进标签随取值正负变化（正数额外缩进 / 负数移除行首空白）
const indent_label = computed(() => {
	const v = text_indent.value;
	if (v > 0) return t('readingSettings.textIndent', { n: v });
	if (v < 0) return t('readingSettings.textIndentRemove', { n: -v });
	return t('readingSettings.textIndentZero');
});

type MobilePickKey = 'readingMode' | 'bodyFont' | 'paper' | 'textAlign';
const mobile_pick_open = ref<MobilePickKey | null>(null);

const reading_mode_summary = computed(() =>
	reading_mode.value === 'scroll' ? t('readingSettings.modeScroll') : t('readingSettings.modePaged'),
);

const font_family_summary = computed(() => {
	const item = fonts.find((f) => f.value === font_family.value);
	return item ? t(item.labelKey) : font_family.value;
});

const paper_summary = computed(() => t(`paper.${paper.value}`));

const text_align_summary = computed(() => {
	const item = align_options.value.find((a) => a.value === text_align.value);
	return item?.label ?? '';
});

function toggle_mobile_pick(key: MobilePickKey) {
	// 手风琴：同时只展开一项
	mobile_pick_open.value = mobile_pick_open.value === key ? null : key;
}

function close_mobile_pick() {
	mobile_pick_open.value = null;
}

watch(
	() => reader_store.settingsOpen,
	(open) => {
		if (!open) mobile_pick_open.value = null;
	},
);

// P2-2：本书独立排版开关（仅打开书后可用）
const book_mode = computed({
	get: () => !!novel_store.isopen && !!style_store.book_style_active,
	set: (on: boolean) => {
		if (!novel_store.isopen) return;
		void style_store.set_book_mode(on, novel_store.book_id);
	},
});
// P2-2：当前书籍是否存在已保存的独立设置（决定「清除」按钮显隐）
const has_book_override = ref(false);

// 打开书 / 切书 / 关书时同步「清除」按钮状态
watch(
	() => [novel_store.isopen, novel_store.book_id] as const,
	async ([open, book_id]) => {
		if (!open || !book_id) {
			has_book_override.value = false;
			return;
		}
		try {
			has_book_override.value = !!(await Novel.get_style_override(book_id));
		} catch {
			has_book_override.value = false;
		}
	},
	{ immediate: true },
);

async function clear_book_override() {
	if (!novel_store.isopen) return;
	await style_store.clear_book_style(novel_store.book_id);
	has_book_override.value = false;
	ElMessage.success(t('readingSettings.clearedGlobalTypography'));
}

// P2-2：store 值被外部改变（开书应用覆盖 / 清除覆盖 / 关书回退全局）时，
// 反向同步抽屉控件。仅当值确实不同才回写，避免与下方 watch 形成回环。
watch(
	() => [
		style_store.font_size,
		style_store.font_weight,
		style_store.line_height,
		style_store.font_family,
		style_store.reading_mode,
		style_store.reading_width,
		style_store.page_margin,
		style_store.paper,
		style_store.paragraph_spacing,
		style_store.text_indent,
		style_store.text_align,
		style_store.custom_bg,
		style_store.custom_fg,
	],
	([fs, fw, lh, ff, rm, rw, pm, pp, ps, ti, ta, cb, cf]) => {
		if (fs !== font_size.value) font_size.value = fs as number;
		if (fw !== font_weight.value) font_weight.value = fw as number;
		if (lh !== line_height.value) line_height.value = lh as number;
		if (ff !== font_family.value) font_family.value = ff as string;
		if (rm !== reading_mode.value) reading_mode.value = rm as 'paged' | 'scroll';
		if (rw !== reading_width.value) reading_width.value = rw as number;
		if (pm !== page_margin.value) page_margin.value = pm as number;
		if (pp !== paper.value) paper.value = pp as PaperKind;
		if (ps !== paragraph_spacing.value) paragraph_spacing.value = ps as number;
		if (ti !== text_indent.value) text_indent.value = ti as number;
		if (ta !== text_align.value) text_align.value = ta as TextAlign;
		if (cb !== custom_bg.value) custom_bg.value = cb as string;
		if (cf !== custom_fg.value) custom_fg.value = cf as string;
	},
);
// P2-7：自动阅读（开关 + 速度）
const auto_read_store = useAutoReadStore();
const auto_read = computed({
	get: () => auto_read_store.enabled,
	set: (on: boolean) => auto_read_store.set_enabled(on),
});
const auto_read_speed = computed({
	get: () => auto_read_store.speed,
	set: (v: number) => auto_read_store.set_speed(v),
});
// P1-6：鼠标交互配置（layout store 本地持久化）
const turn_zone_enabled = ref(layout_store.turnZoneEnabled);
const turn_zone_width = ref(layout_store.turnZoneWidth);
const chrome_autohide = ref(layout_store.chromeAutoHide);

watch(turn_zone_enabled, (v) => {
	layout_store.turnZoneEnabled = v;
});
watch(turn_zone_width, (v) => {
	layout_store.turnZoneWidth = v;
});
watch(chrome_autohide, (v) => {
	layout_store.chromeAutoHide = v;
});

watch(reading_mode, (mode) => {
	style_store.set_reading_mode(mode);
});

watch(font_size, () => {
	style_store.set_font_size(font_size.value);
	style_store.save();
});
watch(font_weight, () => {
	style_store.set_font_weight(font_weight.value);
	style_store.save();
});
watch(line_height, () => {
	style_store.set_line_height(line_height.value);
	style_store.save();
});
watch(font_family, () => {
	style_store.set_font_family(font_family.value);
	style_store.save();
});
watch(reading_width, () => {
	style_store.set_reading_width(reading_width.value);
});
watch(page_margin, () => {
	style_store.set_page_margin(page_margin.value);
});
watch(paper, () => {
	style_store.set_paper(paper.value);
});
watch(custom_bg, () => {
	style_store.set_custom_colors(custom_bg.value, null);
});
watch(custom_fg, () => {
	style_store.set_custom_colors(null, custom_fg.value);
});
watch(paragraph_spacing, () => {
	style_store.set_paragraph_spacing(paragraph_spacing.value);
});
watch(text_indent, () => {
	style_store.set_text_indent(text_indent.value);
});
watch(text_align, () => {
	style_store.set_text_align(text_align.value);
});

onBeforeMount(() => {
	font_size.value = style_store.font_size;
	font_family.value = style_store.font_family;
	font_weight.value = style_store.font_weight;
	line_height.value = style_store.line_height;
	reading_mode.value = style_store.reading_mode;
	reading_width.value = style_store.reading_width;
	page_margin.value = style_store.page_margin;
	paper.value = style_store.paper;
	custom_bg.value = style_store.custom_bg;
	custom_fg.value = style_store.custom_fg;
	paragraph_spacing.value = style_store.paragraph_spacing;
	text_indent.value = style_store.text_indent;
	text_align.value = style_store.text_align;
});

function close() {
	reader_store.set_settings_open(false);
}
</script>

<template>
	<div v-if="isMobile && reader_store.settingsOpen" class="settings-backdrop" aria-hidden="true" @click="close()"></div>
	<aside class="SettingsDrawer" :class="{ 'is-mobile-sheet': isMobile }" v-show="reader_store.settingsOpen">
		<div class="panel-head">
			<span class="panel-title">{{ $t('readingSettings.title') }}</span>
			<button class="close-btn" :title="$t('common.close')" @click="close">
				<el-icon size="15"><Close /></el-icon>
			</button>
		</div>
		<div class="set_list">
			<!-- P2-2：排版作用范围（全局 / 本书独立） -->
			<div class="set_card" v-if="novel_store.isopen">
				<div class="label auto-row">
					<span>{{ $t('readingSettings.bookOverride') }}</span>
					<el-switch v-model="book_mode" class="setting-switch" />
				</div>
				<div class="hint">
					{{ book_mode ? $t('readingSettings.bookOverrideOn') : $t('readingSettings.bookOverrideOff') }}
				</div>
				<button v-if="has_book_override" class="enc-btn" @click="clear_book_override">
					{{ $t('readingSettings.clearBookOverride') }}
				</button>
			</div>
			<div class="set_card" :class="{ 'set_card--mobile-slider': isMobile }">
				<div class="label">{{ $t('readingSettings.fontSize') }}</div>
				<ReadingAaSlider
					v-if="isMobile"
					v-model="font_size"
					variant="fontSize"
					:min="10"
					:max="25"
					:aria-label="$t('readingSettings.fontSize')"
				/>
				<el-input-number
					v-else
					v-model="font_size"
					:min="10"
					:max="25"
					class="setting-input-number"
					controls-position="right"
				/>
			</div>
			<div class="set_card" :class="{ 'set_card--mobile-slider': isMobile }">
				<div class="label">{{ $t('readingSettings.fontWeight') }}</div>
				<ReadingAaSlider
					v-if="isMobile"
					v-model="font_weight"
					variant="fontWeight"
					:min="100"
					:max="900"
					:step="100"
					:aria-label="$t('readingSettings.fontWeight')"
				/>
				<el-input-number
					v-else
					v-model="font_weight"
					:min="100"
					:max="900"
					:step="100"
					step-strictly
					class="setting-input-number"
					controls-position="right"
				/>
			</div>
			<div class="set_card" :class="{ 'set_card--mobile-slider': isMobile }">
				<div class="label">{{ $t('readingSettings.lineHeight', { em: format_line_height(line_height) }) }}</div>
				<ReadingAaSlider
					v-if="isMobile"
					v-model="line_height"
					variant="lineHeight"
					:min="10"
					:max="25"
					:step="1"
					:format="format_line_height"
					:aria-label="$t('readingSettings.lineHeight', { em: format_line_height(line_height) })"
				/>
				<el-input-number
					v-else
					v-model="line_height"
					:min="10"
					:max="25"
					:step="1"
					step-strictly
					class="setting-input-number"
					controls-position="right"
				/>
			</div>
			<div v-if="isMobile" class="set_card set_card--mobile-picks">
				<MobileSettingDisclosure
					:label="$t('readingSettings.readingMode')"
					:summary="reading_mode_summary"
					:open="mobile_pick_open === 'readingMode'"
					@toggle="toggle_mobile_pick('readingMode')"
				>
					<div class="mobile-seg" role="group" :aria-label="$t('readingSettings.readingMode')">
						<button
							type="button"
							class="mobile-seg-btn"
							:class="{ active: reading_mode === 'scroll' }"
							@click="
								reading_mode = 'scroll';
								close_mobile_pick();
							"
						>
							{{ $t('readingSettings.modeScroll') }}
						</button>
						<button
							type="button"
							class="mobile-seg-btn"
							:class="{ active: reading_mode === 'paged' }"
							@click="
								reading_mode = 'paged';
								close_mobile_pick();
							"
						>
							{{ $t('readingSettings.modePaged') }}
						</button>
					</div>
				</MobileSettingDisclosure>

				<MobileSettingDisclosure
					:label="$t('readingSettings.bodyFont')"
					:summary="font_family_summary"
					:open="mobile_pick_open === 'bodyFont'"
					@toggle="toggle_mobile_pick('bodyFont')"
				>
					<div class="font-chips" role="listbox" :aria-label="$t('readingSettings.bodyFont')">
						<button
							v-for="item in fonts"
							:key="item.value"
							type="button"
							class="font-chip"
							:class="{ on: font_family === item.value }"
							:aria-selected="font_family === item.value"
							@click="
								font_family = item.value;
								close_mobile_pick();
							"
						>
							{{ $t(item.labelKey) }}
						</button>
					</div>
				</MobileSettingDisclosure>

				<MobileSettingDisclosure
					:label="$t('readingSettings.paper')"
					:summary="paper_summary"
					:open="mobile_pick_open === 'paper'"
					@toggle="toggle_mobile_pick('paper')"
				>
					<template #summary-prefix>
						<span
							class="paper-dot paper-dot--summary"
							:style="{
								background: paper_swatches[paper].bg,
								color: paper_swatches[paper].fg,
							}"
							aria-hidden="true"
						></span>
					</template>
					<div class="paper-swatches" role="listbox" :aria-label="$t('readingSettings.paper')">
						<button
							v-for="item in paper_options"
							:key="item.value"
							type="button"
							class="paper-swatch"
							:class="{ on: paper === item.value }"
							:aria-selected="paper === item.value"
							:title="item.label"
							@click="
								paper = item.value;
								if (item.value !== 'custom') close_mobile_pick();
							"
						>
							<span
								class="paper-dot"
								:style="{
									background: paper_swatches[item.value].bg,
									color: paper_swatches[item.value].fg,
								}"
							></span>
							<span class="paper-name">{{ item.label }}</span>
						</button>
					</div>
					<div v-if="paper === 'custom'" class="custom-color-block">
						<div class="label auto-row">
							<span>{{ $t('readingSettings.customBg') }}</span>
							<el-color-picker v-model="custom_bg" size="small" />
						</div>
						<div class="label auto-row">
							<span>{{ $t('readingSettings.customFg') }}</span>
							<el-color-picker v-model="custom_fg" size="small" />
						</div>
						<div class="hint">{{ $t('readingSettings.customColorHint') }}</div>
					</div>
				</MobileSettingDisclosure>

				<MobileSettingDisclosure
					:label="$t('readingSettings.textAlign')"
					:summary="text_align_summary"
					:open="mobile_pick_open === 'textAlign'"
					@toggle="toggle_mobile_pick('textAlign')"
				>
					<div class="mobile-seg" role="group" :aria-label="$t('readingSettings.textAlign')">
						<button
							v-for="item in align_options"
							:key="item.value"
							type="button"
							class="mobile-seg-btn"
							:class="{ active: text_align === item.value }"
							@click="
								text_align = item.value;
								close_mobile_pick();
							"
						>
							{{ item.label }}
						</button>
					</div>
				</MobileSettingDisclosure>
			</div>
			<template v-else>
				<div class="set_card">
					<div class="label">{{ $t('readingSettings.readingMode') }}</div>
					<el-select
						v-model="reading_mode"
						:placeholder="$t('readingSettings.selectReadingMode')"
						class="setting-select"
					>
						<el-option :label="$t('readingSettings.modePaged')" value="paged" />
						<el-option :label="$t('readingSettings.modeScroll')" value="scroll" />
					</el-select>
				</div>
				<div class="set_card">
					<div class="label">{{ $t('readingSettings.bodyFont') }}</div>
					<el-select v-model="font_family" :placeholder="$t('readingSettings.selectFont')" class="setting-select">
						<el-option v-for="item in fonts" :key="item.value" :label="$t(item.labelKey)" :value="item.value" />
					</el-select>
				</div>
				<div class="set_card">
					<div class="label">{{ $t('readingSettings.paper') }}</div>
					<el-select v-model="paper" :placeholder="$t('readingSettings.selectPaper')" class="setting-select">
						<el-option v-for="item in paper_options" :key="item.value" :label="item.label" :value="item.value" />
					</el-select>
				</div>
			</template>
			<!-- P2-1：自定义纸张配色（背景 + 字色） -->
			<div class="set_card" v-if="!isMobile && paper === 'custom'">
				<div class="label auto-row">
					<span>{{ $t('readingSettings.customBg') }}</span>
					<el-color-picker v-model="custom_bg" size="small" />
				</div>
				<div class="label auto-row">
					<span>{{ $t('readingSettings.customFg') }}</span>
					<el-color-picker v-model="custom_fg" size="small" />
				</div>
				<div class="hint">{{ $t('readingSettings.customColorHint') }}</div>
			</div>
			<div v-if="!isMobile" class="set_card">
				<div class="label">{{ $t('readingSettings.readingWidth', { px: reading_width }) }}</div>
				<el-slider v-model="reading_width" class="setting-slider" :min="520" :max="1200" :step="20" />
			</div>
			<div class="set_card" :class="{ 'set_card--mobile-slider': isMobile }">
				<div class="label">{{ $t('readingSettings.pageMargin', { px: page_margin }) }}</div>
				<ReadingAaSlider
					v-if="isMobile"
					v-model="mobile_page_margin"
					variant="plain"
					:min="MOBILE_PAGE_MARGIN_MIN"
					:max="MOBILE_PAGE_MARGIN_MAX"
					:step="2"
					:aria-label="$t('readingSettings.pageMargin', { px: mobile_page_margin })"
				/>
				<el-slider v-else v-model="page_margin" class="setting-slider" :min="8" :max="96" :step="4" />
			</div>
			<div class="set_card" :class="{ 'set_card--mobile-slider': isMobile }">
				<div class="label">
					{{ $t('readingSettings.paragraphSpacing', { em: (paragraph_spacing / 10).toFixed(1) }) }}
				</div>
				<ReadingAaSlider
					v-if="isMobile"
					v-model="paragraph_spacing"
					variant="plain"
					:min="0"
					:max="20"
					:step="1"
					:format="format_paragraph_em"
					:aria-label="$t('readingSettings.paragraphSpacing', { em: (paragraph_spacing / 10).toFixed(1) })"
				/>
				<el-slider v-else v-model="paragraph_spacing" class="setting-slider" :min="0" :max="20" :step="1" />
			</div>
			<div class="set_card" :class="{ 'set_card--mobile-slider': isMobile }">
				<div class="label">{{ indent_label }}</div>
				<ReadingAaSlider
					v-if="isMobile"
					v-model="mobile_text_indent"
					variant="plain"
					:min="MOBILE_TEXT_INDENT_MIN"
					:max="MOBILE_TEXT_INDENT_MAX"
					:step="1"
					:aria-label="indent_label"
				/>
				<el-slider v-else v-model="text_indent" class="setting-slider" :min="-8" :max="8" :step="1" />
				<div class="hint">{{ $t('readingSettings.textIndentHint') }}</div>
			</div>
			<div v-if="!isMobile" class="set_card">
				<div class="label">{{ $t('readingSettings.textAlign') }}</div>
				<el-select v-model="text_align" :placeholder="$t('readingSettings.selectAlign')" class="setting-select">
					<el-option v-for="item in align_options" :key="item.value" :label="item.label" :value="item.value" />
				</el-select>
			</div>
			<!-- P2-7：自动阅读（滚动定时滚 / 分页定时翻，速度可调） -->
			<div class="set_card">
				<div class="label auto-row">
					<span>{{ $t('readingSettings.autoRead') }}</span>
					<el-switch
						v-model="auto_read"
						class="setting-switch"
						:disabled="!novel_store.isopen"
						:title="$t('readingSettings.autoReadDisabledTitle')"
					/>
				</div>
				<template v-if="auto_read">
					<ReadingAaSlider
						v-if="isMobile"
						v-model="auto_read_speed"
						variant="plain"
						:min="0.5"
						:max="15"
						:step="0.5"
						:format="format_auto_read_speed"
						:aria-label="$t('readingSettings.autoRead')"
					/>
					<el-slider v-else v-model="auto_read_speed" class="setting-slider" :min="0.5" :max="15" :step="0.5" />
					<div class="hint">{{ $t('readingSettings.autoReadSpeedHint', { speed: auto_read_speed }) }}</div>
				</template>
				<div v-else class="hint">{{ $t('readingSettings.autoReadOffHint') }}</div>
			</div>
			<!-- P1-6：鼠标低干扰交互配置 -->
			<div v-if="platform_features.sidebarResize" class="set_card">
				<div class="label auto-row">
					<span>{{ $t('readingSettings.turnZone') }}</span>
					<el-switch v-model="turn_zone_enabled" class="setting-switch" />
				</div>
				<template v-if="turn_zone_enabled">
					<el-slider v-model="turn_zone_width" class="setting-slider" :min="24" :max="160" :step="8" />
					<div class="hint">{{ $t('readingSettings.turnZoneHint', { width: turn_zone_width }) }}</div>
				</template>
			</div>
			<div v-if="platform_features.chromeAutohide" class="set_card">
				<div class="label auto-row">
					<span>{{ $t('readingSettings.chromeAutohide') }}</span>
					<el-switch v-model="chrome_autohide" class="setting-switch" />
				</div>
				<div class="hint">{{ $t('readingSettings.chromeAutohideHint') }}</div>
			</div>
			<!-- P0-6：编码入口从底栏迁到设置（次要位置），仅 TXT 生效 -->
			<div class="set_card" v-if="novel_store.isopen && novel_store.format === 'txt'">
				<div class="label">{{ $t('readingSettings.fileEncoding') }}</div>
				<button
					class="enc-btn"
					:title="$t('readingSettings.encodingTitle', { enc: novel_store.encoding })"
					@click="novel_store.show_encoding_picker()"
				>
					{{ $t('readingSettings.encodingChange', { enc: novel_store.encoding }) }}
				</button>
			</div>
		</div>
	</aside>
</template>

<style scoped lang="scss">
.settings-backdrop {
	position: fixed;
	inset: 0;
	z-index: 39;
	background: rgba(0, 0, 0, 0.35);
	animation: fade-in 0.18s var(--ease);
}

.SettingsDrawer {
	width: 300px;
	flex-shrink: 0;
	min-width: 300px;
	height: 100%;
	display: flex;
	flex-direction: column;
	background: var(--surface);
	border-left: 1px solid var(--border-color);
	animation: panel-enter-right 0.2s var(--ease);

	&.is-mobile-sheet {
		.set_card--mobile-slider {
			padding: 10px 12px 12px;
			-webkit-tap-highlight-color: transparent;

			.label,
			.hint {
				pointer-events: none;
			}
		}

		.set_card--mobile-picks {
			padding: 4px 12px 8px;
			gap: 0;
		}

		.paper-dot--summary {
			width: 18px;
			height: 18px;
			border-radius: 50%;
			border: 1px solid var(--border-color);
			flex-shrink: 0;
		}

		.custom-color-block {
			margin-top: 12px;
			padding-top: 12px;
			border-top: 1px solid var(--border-subtle);
			display: flex;
			flex-direction: column;
			gap: 8px;

			.label {
				font-size: 12px;
				color: var(--text-color1);
			}

			.hint {
				font-size: 11px;
				color: var(--text-color1);
				opacity: 0.75;
				line-height: 1.5;
			}
		}

		.mobile-seg {
			display: flex;
			border: 1px solid var(--border-color);
			border-radius: var(--radius-sm);
			overflow: hidden;
			background: var(--surface);

			.mobile-seg-btn {
				flex: 1;
				min-height: var(--tap-min, 44px);
				padding: 8px 10px;
				border: none;
				background: transparent;
				color: var(--text-color1);
				font-size: 13px;
				line-height: 1.3;
				cursor: pointer;
				transition:
					background-color 0.15s var(--ease),
					color 0.15s var(--ease);

				&:not(:last-child) {
					border-right: 1px solid var(--border-color);
				}

				&.active {
					background: var(--active-color);
					color: var(--accent-strong);
					font-weight: 500;
				}
			}
		}

		.font-chips {
			display: flex;
			flex-wrap: wrap;
			gap: 8px;

			.font-chip {
				min-height: 36px;
				padding: 6px 14px;
				border-radius: 999px;
				border: 1px solid var(--border-color);
				background: var(--surface);
				color: var(--text-color1);
				font-size: 13px;
				cursor: pointer;
				transition:
					border-color 0.15s var(--ease),
					background-color 0.15s var(--ease),
					color 0.15s var(--ease);

				&.on {
					border-color: var(--accent-strong);
					background: var(--active-color);
					color: var(--accent-strong);
					font-weight: 500;
				}
			}
		}

		.paper-swatches {
			display: grid;
			grid-template-columns: repeat(4, minmax(0, 1fr));
			gap: 8px;

			.paper-swatch {
				display: flex;
				flex-direction: column;
				align-items: center;
				gap: 6px;
				padding: 8px 4px;
				border: 1px solid transparent;
				border-radius: var(--radius-sm);
				background: transparent;
				cursor: pointer;
				transition:
					border-color 0.15s var(--ease),
					background-color 0.15s var(--ease);

				&.on {
					border-color: var(--accent-strong);
					background: var(--active-color);
				}

				.paper-dot {
					width: 32px;
					height: 32px;
					border-radius: 50%;
					border: 1px solid var(--border-color);
					box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.04);
				}

				.paper-name {
					width: 100%;
					font-size: 10px;
					line-height: 1.25;
					text-align: center;
					color: var(--text-color1);
					overflow: hidden;
					text-overflow: ellipsis;
					display: -webkit-box;
					-webkit-line-clamp: 2;
					-webkit-box-orient: vertical;
				}
			}
		}

		position: fixed;
		left: 0;
		right: 0;
		bottom: 0;
		top: auto;
		width: 100%;
		min-width: 0;
		max-height: min(88dvh, 640px);
		height: auto;
		z-index: 40;
		border-left: none;
		border-top: 1px solid var(--border-color);
		border-radius: var(--radius-lg) var(--radius-lg) 0 0;
		box-shadow: var(--shadow-md);
		animation: sheet-enter 0.24s var(--ease);
		padding-bottom: env(safe-area-inset-bottom, 0px);

		.panel-head {
			padding: 16px 16px 12px;

			.panel-title {
				font-size: 16px;
			}

			.close-btn {
				width: var(--tap-min, 44px);
				height: var(--tap-min, 44px);
			}
		}
	}

	.panel-head {
		flex-shrink: 0;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 14px 16px 10px;

		.panel-title {
			font-size: 13px;
			font-weight: 500;
			letter-spacing: 0.04em;
			color: var(--text-color);
		}

		.close-btn {
			width: 26px;
			height: 26px;
			border: none;
			border-radius: var(--radius-sm);
			background: transparent;
			color: var(--text-color1);
			display: inline-flex;
			align-items: center;
			justify-content: center;
			cursor: pointer;
			transition:
				background-color 0.15s var(--ease),
				color 0.15s var(--ease);

			&:hover {
				background: var(--hover-color);
				color: var(--text-color);
			}
		}
	}

	.set_list {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 4px 12px 16px;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.set_card {
		padding: 12px;
		border-radius: var(--radius-md);
		border: 1px solid var(--border-color);
		background: var(--surface-raised);
		display: flex;
		flex-direction: column;
		gap: 8px;

		.label {
			font-size: 12px;
			color: var(--text-color1);
			letter-spacing: 0.04em;

			&.auto-row {
				display: flex;
				align-items: center;
				justify-content: space-between;
			}
		}

		.hint {
			font-size: 11px;
			color: var(--text-color1);
			opacity: 0.75;
			line-height: 1.5;
		}

		:deep(.setting-input-number) {
			width: 100%;

			.el-input__wrapper {
				min-height: 36px;
				padding: 2px 40px 2px 12px;
			}

			.el-input__inner {
				font-size: 13px;
				text-align: left;
			}

			.el-input-number__decrease,
			.el-input-number__increase {
				width: 34px;
			}
		}

		:deep(.setting-select) {
			width: 100%;

			.el-select__wrapper {
				min-height: 36px;
				padding: 4px 12px;
				font-size: 13px;
			}
		}

		:deep(.setting-switch) {
			flex-shrink: 0;
			height: 22px;

			.el-switch__core {
				min-width: 40px;
				height: 22px;
			}

			.el-switch__action {
				width: 18px;
				height: 18px;
			}
		}

		:deep(.setting-slider) {
			--el-slider-height: 5px;
			--el-slider-button-size: 14px;
			padding: 8px 4px 2px;
		}
	}

	.enc-btn {
		width: 100%;
		padding: 6px 0;
		border: 1px solid var(--border-color);
		border-radius: var(--radius-sm);
		background: var(--surface);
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

@keyframes fade-in {
	from {
		opacity: 0;
	}
	to {
		opacity: 1;
	}
}

@keyframes sheet-enter {
	from {
		opacity: 0;
		transform: translateY(100%);
	}
	to {
		opacity: 1;
		transform: translateY(0);
	}
}
</style>
