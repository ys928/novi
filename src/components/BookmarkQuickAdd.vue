<script setup lang="ts">
// P2-6：Ctrl+B 一键加书签 —— 取当前阅读位置（分页=当前页起始行 / 滚动=当前行 / EPUB=当前 CFI），
// 弹备注输入框（可选），确认后写入书签。挂在 App.vue，全局可用。
import { reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useNovelStore } from '../store/novel';
import { Bookmark } from '../api/novel';
import { ElMessage, ElInput, ElDialog, ElButton } from 'element-plus';

const { t } = useI18n();
const novel_store = useNovelStore();

const show = ref(false);
const label = ref('');
const form = reactive<Bookmark>({
	id: '',
	chapter: 0,
	line: 0,
	label: '',
	datetime: '',
	content: '',
	cfi: null,
});

function generateUUID() {
	return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
		const r = (Math.random() * 16) | 0;
		const v = c === 'x' ? r : (r & 0x3) | 0x8;
		return v.toString(16);
	});
}

function current_datetime() {
	const d = new Date();
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function quick_add() {
	if (!novel_store.isopen) {
		ElMessage.info(t('reader.openBookForBookmark'));
		return;
	}
	const sel = (window.getSelection()?.toString() || '').trim();
	form.id = generateUUID();
	form.chapter = novel_store.cur_ch_idx;
	form.line = novel_store.format === 'epub' ? 0 : Math.max(0, novel_store.cur_line_idx);
	form.datetime = current_datetime();
	form.cfi = novel_store.format === 'epub' ? novel_store.epub_cfi || null : null;
	const chapter_title =
		novel_store.format === 'epub'
			? novel_store.cata.find((c) => c.idx === novel_store.cur_ch_idx)?.title || novel_store.name
			: novel_store.show_chapter.title;
	form.content =
		sel.slice(0, 50) ||
		(novel_store.format === 'epub'
			? chapter_title
			: (novel_store.show_chapter.lines[novel_store.cur_line_idx] || chapter_title || '').trim());
	label.value = '';
	show.value = true;
}

async function on_confirm() {
	await novel_store.add_bookmark({ ...form, label: label.value });
	show.value = false;
	ElMessage.success(t('reader.bookmarkAdded'));
}

function on_cancel() {
	show.value = false;
	ElMessage.info(t('reader.bookmarkCancelled'));
}

defineExpose({ quick_add });
</script>

<template>
	<el-dialog v-model="show" width="420" class="bookmark-dialog">
		<template #header>
			<div>{{ $t('reader.addBookmarkTitle') }}</div>
		</template>
		<div class="bm-pos">
			<span>
				{{
					t('highlightPanel.chapterLabel', {
						n: form.chapter + 1,
						unit: novel_store.format === 'epub' ? t('common.sectionUnit') : t('common.chapterUnit'),
					})
				}}{{ novel_store.format === 'epub' ? '' : t('bookmarkPanel.paragraphLine', { line: form.line + 1 }) }}
			</span>
			<span class="bm-content" :title="form.content">{{ form.content }}</span>
		</div>
		<el-input
			:placeholder="$t('reader.bookmarkNoteOptional')"
			v-model="label"
			@keyup.enter="on_confirm"
		/>
		<template #footer>
			<div class="dialog-footer">
				<el-button @click="on_cancel">{{ $t('common.cancel') }}</el-button>
				<el-button type="primary" @click="on_confirm">{{ $t('common.confirm') }}</el-button>
			</div>
		</template>
	</el-dialog>
</template>

<style scoped lang="scss">
.bm-pos {
	display: flex;
	flex-direction: column;
	gap: 4px;
	margin-bottom: 10px;
	font-size: 12px;
	color: var(--text-color1);

	.bm-content {
		color: var(--text-color);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
}
</style>
