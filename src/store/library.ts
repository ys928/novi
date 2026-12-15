import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import { platform_features } from '../platform/features';

// 书库变更信号：备份导入 / 批量导入等改动画面的操作 bump 版本号，
// 历史面板 watch 该值刷新列表（避免面板间直接依赖）
export const useLibraryStore = defineStore('library', () => {
	const version = ref(0);

	// P2-3：书架展示形态（列表 / 网格）与排序（最近阅读 / 书名 / 进度），本地持久化
	const viewMode = ref<'list' | 'grid'>(load_mode());
	const sort = ref<'recent' | 'title' | 'progress'>(load_sort());

	function load_mode(): 'list' | 'grid' {
		try {
			const v = localStorage.getItem('novi.shelf.viewMode');
			if (v === 'grid' || v === 'list') return v;
		} catch {
			/* ignore */
		}
		return platform_features.shellKind === 'mobile' ? 'grid' : 'list';
	}

	function load_sort(): 'recent' | 'title' | 'progress' {
		try {
			const v = localStorage.getItem('novi.shelf.sort');
			if (v === 'recent' || v === 'title' || v === 'progress') return v;
		} catch {
			/* ignore */
		}
		return 'recent';
	}

	watch([viewMode, sort], () => {
		try {
			localStorage.setItem('novi.shelf.viewMode', viewMode.value);
			localStorage.setItem('novi.shelf.sort', sort.value);
		} catch {
			/* ignore */
		}
	});

	// P2-4：书架标签筛选（会话内状态，不持久化；空串 = 全部）
	const filterTag = ref('');

	/** 书架 / 历史批量管理（多选）；供安卓返回层栈消费 */
	const batchSelectActive = ref(false);

	function set_batch_select_active(active: boolean) {
		batchSelectActive.value = active;
	}

	function bump() {
		version.value += 1;
	}

	return { version, viewMode, sort, filterTag, batchSelectActive, set_batch_select_active, bump };
});
