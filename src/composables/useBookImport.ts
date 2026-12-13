import * as dialog from '../platform/dialog';
import { Novel, LibraryRecord } from '../api/novel';
import { run_book_import, type BookImportMode } from './bookImportFlow';
import { i18n } from '../i18n';

export type BatchImportOutcome = {
	all: LibraryRecord[];
	added: number;
};

/** 统一「导入」：选择来源 → 多本时确认 → 写入书库 */
export async function import_to_library(mode: BookImportMode = 'library'): Promise<BatchImportOutcome | null> {
	const files = await run_book_import({ mode });
	if (!files || files.length === 0) return null;

	const before_list = await Novel.check_missing();
	const before = before_list.length;
	const { records: all } = await Novel.add_book_files(files);
	return {
		all,
		added: Math.max(0, all.length - before),
	};
}

export function import_result_message(added: number): string {
	const t = i18n.global.t;
	if (added === 0) return t('importResult.allInLibrary');
	if (added === 1) return t('importResult.oneImported');
	return t('importResult.manyImported', { n: added });
}

/** 打开书籍：走同一套导入向导，返回要打开的第一本路径（已按路径排序） */
export async function resolve_books_for_open(initialSelections?: string[]): Promise<string[] | null> {
	return run_book_import({
		mode: 'open',
		initialSelections,
	});
}

export async function warn_no_books() {
	const t = i18n.global.t;
	await dialog.message(t('importResult.noFiles'), { title: t('book.openFailed'), kind: 'warning' });
}
