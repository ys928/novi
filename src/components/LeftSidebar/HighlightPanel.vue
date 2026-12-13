<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { invoke } from '@tauri-apps/api/core';
import { writeTextFile } from '@tauri-apps/plugin-fs';
import * as dialog from '../../platform/dialog';
import { useNovelStore } from '../../store/novel';
import { close_secondary_if_overlay } from '../../composables/useOverlayNavigation';
import { useLibraryStore } from '../../store/library';
import { Novel, Highlight, LibraryRecord } from '../../api/novel';
import {
	exportHighlightsJson,
	exportHighlightsMarkdown,
	exportHighlightsTxt,
	type ExportBookMeta,
} from '../../reader/highlights';
import {
	ElScrollbar,
	ElPopover,
	ElMessage,
	ElInput,
	ElDialog,
	ElButton,
	ElDropdown,
	ElDropdownMenu,
	ElDropdownItem,
} from 'element-plus';

const { t } = useI18n();
const novel_store = useNovelStore();
const library_store = useLibraryStore();

const scope = ref<'book' | 'all'>(novel_store.isopen ? 'book' : 'all');

type AllItem = {
	book_id: string;
	book_name: string;
	path: string;
	path_missing: boolean;
	format: string;
	hl: Highlight;
};

const all_items = ref<AllItem[]>([]);
const records_cache = ref<LibraryRecord[]>([]);

async function refresh_all() {
	try {
		records_cache.value = await Novel.check_missing();
	} catch {
		records_cache.value = [];
		all_items.value = [];
		return;
	}
	const out: AllItem[] = [];
	for (const rec of records_cache.value) {
		for (const hl of rec.highlights ?? []) {
			out.push({
				book_id: rec.book_id,
				book_name: rec.name,
				path: rec.path,
				path_missing: !!rec.path_missing,
				format: rec.format,
				hl,
			});
		}
	}
	all_items.value = out;
}

const book_items = computed(() =>
	novel_store.highlight.map((hl) => ({
		book_id: novel_store.book_id,
		book_name: novel_store.name,
		path: novel_store.path,
		path_missing: false,
		format: novel_store.format,
		hl,
	})),
);

const items = computed(() => (scope.value === 'book' && novel_store.isopen ? book_items.value : all_items.value));

watch(
	[scope, () => novel_store.highlight, () => novel_store.isopen, () => library_store.version],
	() => {
		if (scope.value === 'all' || !novel_store.isopen) void refresh_all();
	},
	{ immediate: true },
);

watch(
	() => novel_store.isopen,
	(open) => {
		scope.value = open ? 'book' : 'all';
	},
);

const is_show_menu = ref(false);
const dev_menu = ref();
const menu_item = ref<AllItem | null>(null);

function on_item_menu(item: AllItem, e: MouseEvent) {
	menu_item.value = item;
	dev_menu.value.style.left = e.pageX + 'px';
	dev_menu.value.style.top = e.pageY + 'px';
	is_show_menu.value = true;
}

function on_document_click(e: MouseEvent) {
	if (dev_menu.value && !dev_menu.value.contains(e.target as Node)) {
		is_show_menu.value = false;
	}
}

onMounted(() => document.addEventListener('click', on_document_click));
onUnmounted(() => document.removeEventListener('click', on_document_click));

const pending_jump = ref<AllItem | null>(null);

async function jump(item: AllItem) {
	is_show_menu.value = false;
	if (novel_store.isopen && novel_store.book_id === item.book_id) {
		const idx = novel_store.highlight.findIndex((h) => h.id === item.hl.id);
		if (idx >= 0) await novel_store.jump_to_highlight(idx);
		close_secondary_if_overlay();
		return;
	}
	if (item.path_missing) {
		ElMessage.warning(t('bookmarkPanel.missingFile'));
		return;
	}
	pending_jump.value = item;
	await novel_store.open(item.path);
}

watch(
	() => novel_store.isopen,
	async (open) => {
		if (!open) return;
		const p = pending_jump.value;
		if (!p) return;
		pending_jump.value = null;
		if (novel_store.book_id !== p.book_id) return;
		await nextTick();
		const idx = novel_store.highlight.findIndex((h) => h.id === p.hl.id);
		if (idx >= 0) await novel_store.jump_to_highlight(idx);
		close_secondary_if_overlay();
	},
);

const edit_dialog = reactive({
	visible: false,
	book_id: '',
	id: '',
	label: '',
});

function open_edit() {
	const it = menu_item.value;
	if (!it) return;
	is_show_menu.value = false;
	edit_dialog.book_id = it.book_id;
	edit_dialog.id = it.hl.id;
	edit_dialog.label = it.hl.label || '';
	edit_dialog.visible = true;
}

async function save_edit() {
	const ok = await Novel.edit_highlight(edit_dialog.book_id, edit_dialog.id, edit_dialog.label);
	if (!ok) {
		ElMessage.error(t('highlightPanel.notFound'));
	} else {
		const in_store = novel_store.highlight.find((h) => h.id === edit_dialog.id);
		if (in_store) in_store.label = edit_dialog.label;
		const in_all = all_items.value.find((x) => x.hl.id === edit_dialog.id);
		if (in_all) in_all.hl.label = edit_dialog.label;
		ElMessage.success(t('bookmarkPanel.noteSaved'));
	}
	edit_dialog.visible = false;
}

async function del_mark() {
	const it = menu_item.value;
	if (!it) return;
	is_show_menu.value = false;
	if (novel_store.isopen && novel_store.book_id === it.book_id) {
		const idx = novel_store.highlight.findIndex((h) => h.id === it.hl.id);
		if (idx >= 0) {
			await novel_store.del_highlight(idx);
			return;
		}
	}
	await invoke('cfg_nov_del_highlight', { bookId: it.book_id, id: it.hl.id });
	await refresh_all();
}

function chapter_title_for(rec: LibraryRecord, chapter: number): string {
	const unit = rec.format === 'epub' ? t('common.sectionUnit') : t('common.chapterUnit');
	return t('highlightPanel.chapterLabel', { n: chapter + 1, unit });
}

function books_for_export() {
	if (scope.value === 'book' && novel_store.isopen) {
		const meta: ExportBookMeta = {
			book_id: novel_store.book_id,
			name: novel_store.name,
			path: novel_store.path,
			format: novel_store.format,
		};
		const chapterTitle = (ch: number) =>
			novel_store.cata.find((c) => c.idx === ch)?.title ||
			t('highlightPanel.chapterLabel', {
				n: ch + 1,
				unit: novel_store.format === 'epub' ? t('common.sectionUnit') : t('common.chapterUnit'),
			});
		return [{ meta, highlights: [...novel_store.highlight], chapterTitle }];
	}
	return records_cache.value.map((rec) => ({
		meta: {
			book_id: rec.book_id,
			name: rec.name,
			path: rec.path,
			format: rec.format,
		} as ExportBookMeta,
		highlights: [...(rec.highlights ?? [])],
		chapterTitle: (ch: number) => chapter_title_for(rec, ch),
	}));
}

const export_ext: Record<string, string> = { json: 'json', md: 'md', txt: 'txt' };

async function export_as(fmt: 'json' | 'md' | 'txt') {
	const books = books_for_export();
	const total = books.reduce((n, b) => n + b.highlights.length, 0);
	if (total === 0) {
		ElMessage.info(t('highlightPanel.nothingToExport'));
		return;
	}
	const defaultName =
		scope.value === 'book' && novel_store.isopen
			? `${novel_store.name}-annotations.${export_ext[fmt]}`
			: `novi-annotations.${export_ext[fmt]}`;
	const path = await dialog.save({
		defaultPath: defaultName,
		filters: [{ name: t('highlightPanel.exportFilter'), extensions: [export_ext[fmt]] }],
	});
	if (!path) return;
	const body =
		fmt === 'json'
			? exportHighlightsJson(books)
			: fmt === 'md'
				? exportHighlightsMarkdown(books)
				: exportHighlightsTxt(books);
	try {
		await writeTextFile(path, body);
		ElMessage.success(t('highlightPanel.exported'));
	} catch (e) {
		await dialog.message(String(e), { title: t('highlightPanel.exportFailed'), kind: 'error' });
	}
}
</script>

<template>
	<div class="Highlight panel-shell">
		<div class="panel-title">
			<span>{{ $t('highlightPanel.title') }}</span>
			<div class="scope-tabs">
				<button
					:class="{ on: scope === 'book' && novel_store.isopen }"
					:disabled="!novel_store.isopen"
					@click="scope = 'book'"
				>
					{{ $t('bookmarkPanel.thisBook') }}
				</button>
				<button :class="{ on: scope === 'all' }" @click="scope = 'all'">{{ $t('common.all') }}</button>
			</div>
			<el-dropdown trigger="click" @command="export_as">
				<button class="export-btn" type="button">{{ $t('highlightPanel.export') }}</button>
				<template #dropdown>
					<el-dropdown-menu>
						<el-dropdown-item command="json">JSON</el-dropdown-item>
						<el-dropdown-item command="md">Markdown</el-dropdown-item>
						<el-dropdown-item command="txt">{{ $t('highlightPanel.exportTxt') }}</el-dropdown-item>
					</el-dropdown-menu>
				</template>
			</el-dropdown>
		</div>
		<div class="panel-list content">
			<el-scrollbar>
				<template v-if="items.length">
					<el-popover
						v-for="item in items"
						:key="item.book_id + item.hl.id"
						placement="right"
						:title="$t('bookmarkPanel.noteTitle')"
						:width="220"
						trigger="hover"
						:content="item.hl.label || $t('common.noNote')"
					>
						<template #reference>
							<div class="mark_item" @dblclick="jump(item)" @contextmenu.prevent="on_item_menu(item, $event)">
								<div class="label">{{ item.hl.content }}</div>
								<div v-if="scope === 'all'" class="book-name">{{ item.book_name }}</div>
								<div class="bottom">
									<span>{{
										t('highlightPanel.chapterLabel', {
											n: item.hl.chapter + 1,
											unit: item.format === 'epub' ? t('common.sectionUnit') : t('common.chapterUnit'),
										})
									}}</span>
									<span>{{ item.hl.datetime }}</span>
								</div>
							</div>
						</template>
					</el-popover>
				</template>
				<div v-else class="panel-empty">
					{{ scope === 'book' ? $t('highlightPanel.emptyBook') : $t('highlightPanel.emptyAll') }}
				</div>
			</el-scrollbar>
		</div>
		<div class="ctx-menu" ref="dev_menu" v-show="is_show_menu">
			<div class="item" @click="menu_item && jump(menu_item)">{{ $t('bookmarkPanel.jump') }}</div>
			<div class="item" @click="open_edit">{{ $t('bookmarkPanel.editNote') }}</div>
			<div class="item" @click="del_mark">{{ $t('bookmarkPanel.deleteHighlight') }}</div>
		</div>
		<el-dialog v-model="edit_dialog.visible" width="420" class="bookmark-dialog">
			<template #header>
				<div>{{ $t('bookmarkPanel.editNote') }}</div>
			</template>
			<el-input
				v-model="edit_dialog.label"
				:placeholder="$t('highlightPanel.notePlaceholder')"
				maxlength="200"
				@keyup.enter="save_edit"
			/>
			<template #footer>
				<div class="dialog-footer">
					<el-button @click="edit_dialog.visible = false">{{ $t('common.cancel') }}</el-button>
					<el-button type="primary" @click="save_edit">{{ $t('common.save') }}</el-button>
				</div>
			</template>
		</el-dialog>
	</div>
</template>

<style scoped lang="scss">
.Highlight {
	.panel-title {
		gap: 8px;
		flex-wrap: wrap;

		&::after {
			display: none;
		}
	}

	.scope-tabs {
		margin-left: auto;
		display: flex;
		border: 1px solid var(--border-color);
		border-radius: var(--radius-sm);
		overflow: hidden;

		button {
			padding: 2px 10px;
			border: none;
			background: var(--surface-raised);
			color: var(--text-color1);
			font-size: 11px;
			cursor: pointer;

			&:disabled {
				opacity: 0.4;
			}

			&.on {
				background: var(--active-color);
				color: var(--accent-strong);
			}
		}
	}

	.export-btn {
		padding: 2px 10px;
		border: 1px solid var(--border-color);
		border-radius: var(--radius-sm);
		background: var(--surface-raised);
		color: var(--text-color1);
		font-size: 11px;
		cursor: pointer;

		&:hover {
			background: var(--hover-color);
		}
	}

	.mark_item {
		margin: 4px 4px 8px;
		padding: 10px 12px;
		border-radius: var(--radius-md);
		border: 1px solid var(--border-color);
		background: var(--surface-raised);
		cursor: pointer;
		color: var(--text-color1);

		.label {
			overflow: hidden;
			display: -webkit-box;
			-webkit-line-clamp: 3;
			-webkit-box-orient: vertical;
			font-size: 13px;
			color: var(--text-color);
			margin-bottom: 6px;
		}

		.book-name {
			font-size: 11px;
			color: var(--accent-strong);
			margin-bottom: 4px;
		}

		.bottom {
			display: flex;
			justify-content: space-between;
			font-size: 11px;
			opacity: 0.8;
		}
	}
}
</style>
