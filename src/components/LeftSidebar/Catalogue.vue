<script setup lang="ts">
import { ComputedRef, Ref, computed, nextTick, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useNovelStore } from '../../store/novel';
import { close_secondary_if_overlay } from '../../composables/useOverlayNavigation';
import { useAppShell } from '../../composables/useAppShell';
import { CataItem } from '../../api/novel';
import { ElIcon, ElInput } from 'element-plus';
import { Aim, Search, ArrowUp } from '@element-plus/icons-vue';

// P1-2：目录体验 —— 单击跳转、当前章高亮、「定位当前」、大目录虚拟滚动
// 章节数超过阈值启用虚拟列表（windowing），万章级目录滚动不卡死
const VIRTUAL_THRESHOLD = 500;
// 固定行高：.cata-item 高 34px + 上下 margin 2px*2（见样式）
const ITEM_H = 38;
// 上下多渲染的缓冲行数，避免快速滚动露白
const OVERSCAN = 10;

useI18n();
const { isMobile } = useAppShell();
const search_input = ref('');
const novel_store = useNovelStore();

// 移动端：章节搜索默认收起为图标，点击后展开输入框（目录页更清爽）
const mobile_search_open = ref(false);
const search_field = ref<InstanceType<typeof ElInput> | null>(null);

async function open_mobile_search() {
	mobile_search_open.value = true;
	await nextTick();
	search_field.value?.focus();
}

function close_mobile_search() {
	mobile_search_open.value = false;
	// 收起即退出搜索态：清空关键词，恢复完整目录并回到当前章
	if (search_input.value) {
		search_input.value = '';
		search_fun();
	}
}

// 过滤后的目录（computed 依赖 cata 与搜索词，打开书 / 搜索均自动更新）
const show_novel_cata = computed(() => {
	const cata = novel_store.cata;
	const kw = search_input.value.trim();
	if (!kw) return cata;
	return cata.filter((e) => e.title?.includes(kw));
}) as ComputedRef<Array<CataItem>>;

const viewport = ref() as Ref<HTMLElement>;
const viewport_h = ref(400);

function on_viewport_scroll() {
	viewport_h.value = viewport.value?.clientHeight || viewport_h.value;
	viewport_scroll_top.value = viewport.value?.scrollTop || 0;
}

const viewport_scroll_top = ref(0);

const use_virtual = computed(() => show_novel_cata.value.length > VIRTUAL_THRESHOLD);
const total_height = computed(() => show_novel_cata.value.length * ITEM_H);

// 可视窗口内的条目（含缓冲）；非虚拟模式渲染全部
const virtual_start = computed(() => {
	if (!use_virtual.value) return 0;
	return Math.max(0, Math.floor(viewport_scroll_top.value / ITEM_H) - OVERSCAN);
});
const virtual_end = computed(() => {
	const len = show_novel_cata.value.length;
	if (!use_virtual.value) return len;
	return Math.min(len, Math.ceil((viewport_scroll_top.value + viewport_h.value) / ITEM_H) + OVERSCAN);
});
const visible_items = computed(() => {
	if (!use_virtual.value) {
		return show_novel_cata.value.map((item, index) => ({ item, index }));
	}
	const arr: Array<{ item: CataItem; index: number }> = [];
	for (let i = virtual_start.value; i < virtual_end.value; i++) {
		arr.push({ item: show_novel_cata.value[i], index: i });
	}
	return arr;
});

function click_cata_item(item: CataItem) {
	// 用 item.idx（章节 / spine 索引）跳转，目录过滤后的列表位置不等于章节索引
	novel_store.call_jump_fun(item.idx, 0);
	close_secondary_if_overlay();
}

const is_current = (item: CataItem) => novel_store.cur_ch_idx === item.idx;

// 「定位当前」：把当前章滚到可视区中部。
// 虚拟模式按固定行高换算 scrollTop（scrollToIndex）；非虚拟模式用 scrollIntoView。
// 定位后让当前章短促高亮一次，即使无需滚动也有可见反馈。
function locate_current() {
	const list = show_novel_cata.value;
	if (!list.length) return;
	const idx = list.findIndex((e) => e.idx === novel_store.cur_ch_idx);
	if (idx < 0) return;
	if (use_virtual.value) {
		const el = viewport.value;
		if (!el) return;
		const target = Math.max(0, idx * ITEM_H - (el.clientHeight - ITEM_H) / 2);
		el.scrollTop = target;
		viewport_scroll_top.value = el.scrollTop;
	} else {
		void nextTick().then(() => {
			viewport.value?.querySelector<HTMLElement>('.panel-item.is-active')?.scrollIntoView({ block: 'center' });
		});
	}
	void nextTick().then(() => {
		const active = viewport.value?.querySelector<HTMLElement>('.panel-item.is-active');
		if (!active) return;
		active.classList.remove('locate-flash');
		void active.offsetWidth; // 重启动画
		active.classList.add('locate-flash');
	});
}

// 打开书 / 章节变化 / 目录更新后自动跟随当前章（仅在未搜索过滤时）
watch([() => novel_store.cata, () => novel_store.cur_ch_idx], () => {
	if (!novel_store.isopen || search_input.value) return;
	locate_current();
});

// 初始挂载后按当前章定位一次（续读场景）
onMounted(() => {
	viewport_h.value = viewport.value?.clientHeight || 400;
	locate_current();
});

function search_fun() {
	// computed 过滤自动生效；输入变化后回到顶部避免停留在超出范围的滚动位置
	viewport_scroll_top.value = 0;
	if (viewport.value) viewport.value.scrollTop = 0;
}
</script>

<template>
	<div class="Catalogue panel-shell">
		<div class="panel-title">
			{{ $t('catalogue.title') }}
			<button class="locate-btn" :title="$t('catalogue.locateCurrent')" @click="locate_current">
				<el-icon size="13"><Aim /></el-icon>
				<span>{{ $t('catalogue.locateNow') }}</span>
			</button>
		</div>
		<!-- 移动端：搜索收起为图标（点击展开），定位当前收进同一工具条；桌面端保持原样 -->
		<div v-if="isMobile && !mobile_search_open" class="mobile-tools">
			<button
				class="tool-btn"
				:class="{ 'has-query': !!search_input }"
				:title="$t('catalogue.searchChapter')"
				@click="open_mobile_search"
			>
				<el-icon size="18"><Search /></el-icon>
			</button>
			<button class="tool-btn" :title="$t('catalogue.locateCurrent')" @click="locate_current">
				<el-icon size="18"><Aim /></el-icon>
			</button>
			<span v-if="search_input" class="query-chip" @click="close_mobile_search">
				{{ search_input }}
				<el-icon size="12"><ArrowUp /></el-icon>
			</span>
		</div>
		<div v-else class="panel-search">
			<el-input
				ref="search_field"
				v-model="search_input"
				class="panel-search-input"
				:placeholder="$t('catalogue.searchChapter')"
				clearable
				@input="search_fun"
			/>
			<button v-if="isMobile" class="collapse-btn" :title="$t('common.close')" @click="close_mobile_search">
				<el-icon size="14"><ArrowUp /></el-icon>
			</button>
		</div>
		<div class="panel-list cata-list" ref="viewport" @scroll="on_viewport_scroll">
			<!-- 虚拟模式：占位总高 + 绝对定位窗口切片 -->
			<template v-if="use_virtual">
				<div class="cata-spacer" :style="{ height: total_height + 'px' }">
					<div class="cata-window" :style="{ top: virtual_start * ITEM_H + 'px' }">
						<div
							v-for="{ item } in visible_items"
							:key="item.idx"
							class="panel-item cata-item"
							:class="{ 'is-active': is_current(item) }"
							@click="click_cata_item(item)"
							:title="item.title"
						>
							{{ item.title }}
						</div>
					</div>
				</div>
			</template>
			<!-- 常规模式：直接渲染 -->
			<template v-else>
				<div
					v-for="item in show_novel_cata"
					:key="item.idx"
					class="panel-item cata-item"
					:class="{ 'is-active': is_current(item) }"
					@click="click_cata_item(item)"
					:title="item.title"
				>
					{{ item.title }}
				</div>
			</template>
			<div v-if="show_novel_cata.length === 0" class="panel-empty">
				{{ novel_store.isopen ? $t('catalogue.noMatch') : $t('catalogue.openBookHint') }}
			</div>
		</div>
	</div>
</template>

<style scoped lang="scss">
.Catalogue {
	.locate-btn {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		margin-left: 8px;
		padding: 2px 8px;
		border: 1px solid var(--border-color);
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--text-color1);
		font-size: 11px;
		cursor: pointer;
		transition:
			background-color 0.18s var(--ease),
			color 0.18s var(--ease);

		&:hover {
			background: var(--hover-color);
			color: var(--text-color);
		}
	}

	// 移动端工具条：章节搜索收为图标（点击展开输入框），「定位当前」并列其右
	.mobile-tools {
		flex-shrink: 0;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 2px 12px 12px;

		.tool-btn {
			flex-shrink: 0;
			width: 40px;
			height: 36px;
			border: 1px solid var(--border-color);
			border-radius: var(--radius-sm);
			background: var(--surface-raised);
			color: var(--text-color1);
			display: inline-flex;
			align-items: center;
			justify-content: center;
			cursor: pointer;
			transition:
				background-color 0.15s var(--ease),
				color 0.15s var(--ease),
				border-color 0.15s var(--ease);

			&:active {
				background: var(--hover-color);
				color: var(--text-color);
			}

			&.has-query {
				border-color: color-mix(in srgb, var(--accent) 55%, var(--border-color));
				color: var(--accent-strong);
			}
		}

		.query-chip {
			min-width: 0;
			display: inline-flex;
			align-items: center;
			gap: 5px;
			max-width: 62%;
			height: 30px;
			padding: 0 12px;
			border-radius: 999px;
			background: var(--active-color);
			color: var(--accent-strong);
			font-size: 12px;
			cursor: pointer;
			overflow: hidden;
			white-space: nowrap;
			text-overflow: ellipsis;

			&:active {
				opacity: 0.8;
			}
		}
	}

	// 展开态：输入框 + 收起按钮（移动端）；桌面端仅输入框
	.panel-search {
		display: flex;
		align-items: center;
		gap: 8px;

		.panel-search-input {
			flex: 1;
			min-width: 0;
		}

		.collapse-btn {
			flex-shrink: 0;
			width: 36px;
			height: 36px;
			border: 1px solid var(--border-color);
			border-radius: var(--radius-sm);
			background: var(--surface-raised);
			color: var(--text-color1);
			display: inline-flex;
			align-items: center;
			justify-content: center;
			cursor: pointer;
			transition:
				background-color 0.15s var(--ease),
				color 0.15s var(--ease);

			&:active {
				background: var(--hover-color);
				color: var(--text-color);
			}
		}
	}
}

// 虚拟滚动要求固定行高：覆盖 .panel-item 的 min-height，统一 34px + 2px 上下 margin
.cata-list {
	overflow-y: auto;
	overflow-x: hidden;
	position: relative;

	.cata-item {
		height: 34px;
		margin: 2px 0;
		padding: 0 10px;
		display: flex;
		align-items: center;
	}
}

.cata-spacer {
	position: relative;
}

.cata-window {
	position: absolute;
	left: 0;
	right: 0;
}

// 「定位当前」点击后的短促高亮反馈（当前章已有底色，用描边光晕才可见）
.panel-item.locate-flash {
	animation: locate-flash 0.9s var(--ease);
}

@keyframes locate-flash {
	0%,
	55% {
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 55%, transparent);
	}
	100% {
		box-shadow: 0 0 0 0 transparent;
	}
}
</style>
