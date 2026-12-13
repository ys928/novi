<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElIcon } from 'element-plus';
import {
	Reading,
	Clock,
	CollectionTag,
	Setting,
	Tickets,
	Search,
	Notebook,
} from '@element-plus/icons-vue';
import { useLayoutStore, type NavTab } from '../store/layout';
import { useNovelStore } from '../store/novel';
import { MOBILE_TABS_IDLE, MOBILE_TABS_READING_EXTRA } from './navModel';

const { t } = useI18n();
const layout_store = useLayoutStore();
const novel_store = useNovelStore();

type TabItem = {
	id: NavTab | 'reader';
	labelKey: string;
	icon: typeof Reading;
};

const tabs = computed<TabItem[]>(() => {
	if (!novel_store.isopen) {
		return MOBILE_TABS_IDLE.map((id) => item_for(id));
	}
	const reading: TabItem = { id: 'reader', labelKey: 'mobileNav.reader', icon: Notebook };
	const extras = MOBILE_TABS_READING_EXTRA.map((id) => item_for(id));
	// 阅读态：书架/历史/书签仍可进，中间插入「阅读」与目录/搜索
	return [
		item_for('library'),
		item_for('history'),
		...extras,
		reading,
		item_for('bookmark'),
		item_for('settings'),
	];
});

function item_for(tab: NavTab): TabItem {
	const icons: Record<NavTab, typeof Reading> = {
		library: Reading,
		discover: Reading,
		history: Clock,
		bookmark: CollectionTag,
		toc: Tickets,
		find: Search,
		settings: Setting,
	};
	return { id: tab, labelKey: nav_label_key(tab), icon: icons[tab] };
}

function nav_label_key(tab: NavTab): string {
	if (tab === 'find') return 'nav.find';
	return `nav.${tab}` as 'nav.library';
}

function is_active(item: TabItem): boolean {
	if (item.id === 'reader') {
		return novel_store.isopen && !layout_store.secondaryOpen;
	}
	return layout_store.secondaryOpen && layout_store.navTab === item.id;
}

function on_tab_click(item: TabItem) {
	layout_store.set_settings_open(false);
	if (item.id === 'reader') {
		layout_store.close_secondary();
		return;
	}
	const tab = item.id as NavTab;
	// 移动端：已展开的 Tab 再点不收起（避免误触露出底层欢迎页）
	if (layout_store.navTab === tab && layout_store.secondaryOpen) {
		return;
	}
	layout_store.set_nav_tab(tab);
	layout_store.open_secondary();
}
</script>

<template>
	<nav class="MobileBottomNav fill-width" :aria-label="t('mobileNav.aria')">
		<button
			v-for="item in tabs"
			:key="item.id"
			type="button"
			class="tab"
			:class="{ active: is_active(item) }"
			@click="on_tab_click(item)"
		>
			<el-icon :size="22"><component :is="item.icon" /></el-icon>
			<span class="label">{{ t(item.labelKey) }}</span>
		</button>
	</nav>
</template>

<style scoped lang="scss">
.MobileBottomNav {
	flex-shrink: 0;
	display: flex;
	align-items: stretch;
	gap: 0;
	padding: 2px 0 calc(2px + env(safe-area-inset-bottom, 0px));
	border-top: 1px solid var(--border-color);
	background: var(--base-bgc);
	overflow-x: auto;
	scrollbar-width: none;

	&::-webkit-scrollbar {
		display: none;
	}

	&.fill-width .tab {
		flex: 1 1 0;
		min-width: 0;
		max-width: none;
	}

	.tab {
		flex: 1 1 auto;
		min-width: 3.5rem;
		max-width: none;
		min-height: var(--bottom-nav-item-h, 52px);
		padding: 4px 4px;
		border: none;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--text-color1);
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 3px;
		cursor: pointer;
		transition:
			color 0.15s var(--ease),
			background-color 0.15s var(--ease);

		.label {
			font-size: 10px;
			line-height: 1.2;
			max-width: 100%;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		&.active {
			color: var(--accent-strong);
			background: var(--active-color);
		}

		&:active:not(.active) {
			background: var(--hover-color);
		}
	}
}
</style>