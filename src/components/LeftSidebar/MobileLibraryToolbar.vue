<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { ElDropdown, ElDropdownMenu, ElDropdownItem, ElIcon } from 'element-plus';
import { Search, MoreFilled } from '@element-plus/icons-vue';
defineProps<{
	searchOpen: boolean;
	importing: boolean;
	showManage: boolean;
	showViewToggle: boolean;
	viewMode: 'list' | 'grid';
	sort: 'recent' | 'title' | 'progress';
}>();

const emit = defineEmits<{
	(e: 'toggle-search'): void;
	(e: 'import'): void;
	(e: 'manage'): void;
	(e: 'sort', value: 'recent' | 'title' | 'progress'): void;
	(e: 'view', value: 'list' | 'grid'): void;
}>();

const { t } = useI18n();

function on_menu(cmd: string) {
	if (cmd === 'import') emit('import');
	else if (cmd === 'manage') emit('manage');
	else if (cmd.startsWith('sort:')) emit('sort', cmd.slice(5) as 'recent' | 'title' | 'progress');
	else if (cmd === 'view:list') emit('view', 'list');
	else if (cmd === 'view:grid') emit('view', 'grid');
}
</script>

<template>
	<button
		v-if="!searchOpen"
		type="button"
		class="mobile-overlay-icon-btn"
		:aria-label="t('library.searchPlaceholder')"
		@click="emit('toggle-search')"
	>
		<el-icon :size="22"><Search /></el-icon>
	</button>
	<el-dropdown
		trigger="click"
		placement="bottom-end"
		popper-class="mobile-library-dropdown"
		:popper-options="{ modifiers: [{ name: 'offset', options: { offset: [-12, 8] } }] }"
		@command="on_menu"
	>
		<button type="button" class="mobile-overlay-icon-btn" :aria-label="t('mobileNav.more')">
			<el-icon :size="22"><MoreFilled /></el-icon>
		</button>
		<template #dropdown>
			<el-dropdown-menu>
				<el-dropdown-item command="import" :disabled="importing">
					{{ importing ? t('common.importing') : t('common.import') }}
				</el-dropdown-item>
				<el-dropdown-item v-if="showManage" command="manage">
					{{ t('common.manage') }}
				</el-dropdown-item>
				<el-dropdown-item divided disabled>{{ t('library.sort') }}</el-dropdown-item>
				<el-dropdown-item command="sort:recent" :class="{ 'is-active-sort': sort === 'recent' }">
					{{ t('library.sortRecent') }}
				</el-dropdown-item>
				<el-dropdown-item command="sort:title" :class="{ 'is-active-sort': sort === 'title' }">
					{{ t('library.sortTitle') }}
				</el-dropdown-item>
				<el-dropdown-item command="sort:progress" :class="{ 'is-active-sort': sort === 'progress' }">
					{{ t('library.sortProgress') }}
				</el-dropdown-item>
				<template v-if="showViewToggle">
					<el-dropdown-item divided disabled>{{ t('library.viewToggle') }}</el-dropdown-item>
					<el-dropdown-item command="view:list" :class="{ 'is-active-sort': viewMode === 'list' }">
						{{ t('library.listView') }}
					</el-dropdown-item>
					<el-dropdown-item command="view:grid" :class="{ 'is-active-sort': viewMode === 'grid' }">
						{{ t('library.gridView') }}
					</el-dropdown-item>
				</template>
			</el-dropdown-menu>
		</template>
	</el-dropdown>
</template>
