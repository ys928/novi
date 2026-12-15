use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use percent_encoding::percent_decode_str;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Runtime};

#[cfg(any(target_os = "android", target_os = "ios"))]
use tauri::Manager;

#[cfg(any(target_os = "android", target_os = "ios"))]
use std::str::FromStr;
#[cfg(any(target_os = "android", target_os = "ios"))]
use tauri_plugin_fs::{FilePath, FsExt, OpenOptions};

use super::{get_config, with_config, with_config_deferred};

/// 正文高亮标注（TXT 用章内字符区间；EPUB 用 CFI 起止）
#[derive(Debug, Serialize, Deserialize, Clone, Default, PartialEq)]
pub struct Highlight {
    pub id: String,
    pub label: String,
    pub chapter: u64,
    pub datetime: String,
    pub content: String,
    #[serde(default)]
    pub start_char: Option<u64>,
    #[serde(default)]
    pub end_char: Option<u64>,
    #[serde(default)]
    pub cfi_start: Option<String>,
    #[serde(default)]
    pub cfi_end: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default, PartialEq)]
pub struct Bookmark {
    pub id: String,       //识别该书签的唯一id
    pub label: String,    //该标签的额外标注信息
    pub chapter: u64,     //所属章节（EPUB 下为 spine 索引）
    pub line: u64,        //所属行（EPUB 下不使用）
    pub datetime: String, //创建日期
    pub content: String,  //简短内容，用于快捷展示
    /// EPUB 书签的 CFI 定位（需求 §4.5：标注须保留可恢复的定位信息）
    #[serde(default)]
    pub cfi: Option<String>,
}

#[derive(Debug, Default, Clone, Deserialize, Serialize)]
pub struct Chapter {
    /// 每章标题
    pub title: String,
    /// 每章内容，按行分割（Arc 共享，克隆章节时只增引用计数）
    pub lines: Vec<Arc<str>>,
}

#[derive(Debug, Default, Clone, PartialEq, Eq, Deserialize, Serialize)]
pub struct Progress {
    /// 章节索引
    pub chapter: u64,
    /// 章节内的行数
    pub line: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum BookFormat {
    #[default]
    Txt,
    Epub,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize)]
pub struct NovelInfo {
    /// 书籍稳定身份，与文件路径无关
    #[serde(default)]
    pub book_id: String,
    pub path: String,
    pub name: String,
    #[serde(default)]
    pub format: BookFormat,
    /// 本地文件暂不可用（待用户重定位）
    #[serde(default)]
    pub path_missing: bool,
    /// 元数据：作者（阶段 B 书库产品化；EPUB 打开时抽取，TXT 暂为占位）
    #[serde(default)]
    pub author: Option<String>,
    /// P2-3：封面图片路径（存于配置目录 covers/ 下；无封面为 None，前端用占位图）
    #[serde(default)]
    pub cover_path: Option<String>,
    /// P2-3：最近一次阅读的 Unix 时间戳（秒）；书架「最近阅读」排序用
    #[serde(default)]
    pub last_read_at: Option<u64>,
    /// P2-4：分类标签（一本书可挂多个标签，同一标签可挂在多本书上 —— 多对多）
    #[serde(default)]
    pub tags: Vec<String>,
    pub bookmarks: Vec<Bookmark>,
    /// 正文高亮与备注（阶段 B）
    #[serde(default)]
    pub highlights: Vec<Highlight>,
    pub record: Progress,
    /// 阅读进度百分比（0-100，M6 书库展示）；未读过为 None
    #[serde(default)]
    pub progress_pct: Option<u32>,
    /// EPUB 阅读位置（CFI）；TXT 继续使用 `record`（需求 §5.2）
    #[serde(default)]
    pub position: Option<crate::book::BookPosition>,
    #[serde(default)]
    pub encoding: Option<String>,
    /// P2-2：本书独立排版设置（可选字段，与全局默认 merge）
    #[serde(default)]
    pub style_override: Option<super::style::StyleOverride>,
    /// 书籍正文 SHA-256（十六进制），用于导入去重（尤其移动端每次复制路径不同）
    #[serde(default)]
    pub content_hash: Option<String>,
}

impl NovelInfo {
    /// 以路径新建一条书库记录：自动生成 book_id、推断格式、
    /// 书名取 title（为空回退文件名主干），其余字段为空缺省。
    /// 导入（批量入库）与打开书籍（登记书库）两条路径共用，避免字段清单漂移。
    pub fn new(path: &str, title: Option<&str>) -> Self {
        let name = title
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .unwrap_or_else(|| {
                Path::new(path)
                    .file_stem()
                    .map(|s| s.to_string_lossy().to_string())
                    .unwrap_or_else(|| "未命名".to_string())
            });
        Self {
            book_id: uuid::Uuid::new_v4().to_string(),
            path: path.to_string(),
            name,
            format: infer_format(path),
            path_missing: false,
            author: None,
            cover_path: None,
            last_read_at: None,
            tags: Vec::new(),
            bookmarks: Vec::new(),
            highlights: Vec::new(),
            record: Progress::default(),
            progress_pct: None,
            position: None,
            encoding: None,
            style_override: None,
            content_hash: None,
        }
    }
}

fn infer_format(path: &str) -> BookFormat {
    if path.to_ascii_lowercase().ends_with(".epub") {
        BookFormat::Epub
    } else {
        BookFormat::Txt
    }
}

fn get_novel_record_by_id(book_id: &str) -> Option<NovelInfo> {
    let cfg = get_config();
    cfg.record.into_iter().find(|r| r.book_id == book_id)
}

fn get_novel_record_by_path(path: &str) -> Option<NovelInfo> {
    let cfg = get_config();
    let key = library_paths_equal_key(path);
    cfg.record
        .into_iter()
        .find(|r| library_paths_equal_key(&r.path) == key)
}

fn library_paths_equal_key(path: &str) -> String {
    let p = Path::new(path);
    std::fs::canonicalize(p)
        .ok()
        .map(|c| path_to_string(&c))
        .unwrap_or_else(|| path.replace('/', "\\"))
        .to_ascii_lowercase()
}

fn library_paths_equal(a: &str, b: &str) -> bool {
    library_paths_equal_key(a) == library_paths_equal_key(b)
}

fn sha256_file_on_disk(path: &Path) -> Result<String, String> {
    use std::io::Read;
    let mut file = std::fs::File::open(path).map_err(|e| format!("无法读取文件：{e}"))?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        let n = file
            .read(&mut buf)
            .map_err(|e| format!("读取文件失败：{e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

#[cfg(any(target_os = "android", target_os = "ios"))]
fn sha256_import_source<R: Runtime>(app: &AppHandle<R>, src: &str) -> Result<String, String> {
    use std::io::Read;

    if is_content_uri(src) || !Path::new(src).is_file() {
        let file_path = FilePath::from_str(src).map_err(|_| "无法解析所选文件路径".to_string())?;
        let mut file = app
            .fs()
            .open(file_path, OpenOptions::default())
            .map_err(|e| format!("无法读取所选文件：{e}"))?;
        let mut hasher = Sha256::new();
        let mut buf = [0u8; 64 * 1024];
        loop {
            let n = file
                .read(&mut buf)
                .map_err(|e| format!("读取文件失败：{e}"))?;
            if n == 0 {
                break;
            }
            hasher.update(&buf[..n]);
        }
        return Ok(format!("{:x}", hasher.finalize()));
    }
    sha256_file_on_disk(Path::new(src))
}

fn sha256_import_source_opt<R: Runtime>(
    app: Option<&AppHandle<R>>,
    src: &str,
) -> Result<String, String> {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let _ = app;
        sha256_file_on_disk(Path::new(src))
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let app = app.ok_or_else(|| "内部错误：无法访问所选文件".to_string())?;
        sha256_import_source(app, src)
    }
}

fn stored_book_file_exists(path: &str) -> bool {
    Path::new(path).is_file()
}

fn ensure_record_content_hash<R: Runtime>(
    rec: &mut NovelInfo,
    app: Option<&AppHandle<R>>,
) -> Option<String> {
    if let Some(h) = rec.content_hash.clone() {
        return Some(h);
    }
    if !stored_book_file_exists(&rec.path) {
        return None;
    }
    let fp = sha256_import_source_opt(app, &rec.path).ok()?;
    rec.content_hash = Some(fp.clone());
    Some(fp)
}

/// 按内容哈希或规范化路径查找已有书记录的下标
fn find_existing_record_index<R: Runtime>(
    cfg: &mut super::AppConfigInfo,
    content_hash: &str,
    import_src: &str,
    app: Option<&AppHandle<R>>,
) -> Option<usize> {
    for (i, rec) in cfg.record.iter().enumerate() {
        if rec.content_hash.as_deref() == Some(content_hash) {
            return Some(i);
        }
    }
    for i in 0..cfg.record.len() {
        if let Some(fp) = ensure_record_content_hash(&mut cfg.record[i], app) {
            if fp == content_hash {
                return Some(i);
            }
        }
    }
    let import_key = library_paths_equal_key(import_src);
    cfg.record
        .iter()
        .position(|r| library_paths_equal_key(&r.path) == import_key)
}

#[tauri::command(async)]
pub fn cfg_nov_get_records() -> Vec<NovelInfo> {
    let cfg = get_config();
    cfg.record
}

/// 批量导入书籍（M6：多选 TXT / EPUB 一次加入书库），返回导入后的完整列表
#[tauri::command(async)]
pub fn cfg_nov_add_records(app: AppHandle, paths: Vec<String>) -> Vec<NovelInfo> {
    add_nov_records(&paths, Some(&app))
}

/// 将用户选择的文件 / 文件夹路径展开为可导入的书籍文件列表（递归扫描、去重、排序）。
#[tauri::command(async)]
pub fn cfg_nov_expand_import_paths(paths: Vec<String>) -> Vec<String> {
    collect_book_paths(&paths)
}

/// 将指定路径的书籍加入书库；按 path 去重。返回 `book_id`。
pub fn add_nov_record(path: &str, encoding: Option<&str>) -> String {
    let mut book_id = String::new();
    with_config(|cfg| {
        if let Some(pos) = cfg
            .record
            .iter()
            .position(|r| library_paths_equal(&r.path, path))
        {
            let rec = &mut cfg.record[pos];
            book_id = rec.book_id.clone();
            rec.path_missing = false;
            if let Some(enc) = encoding {
                rec.encoding = Some(enc.to_string());
            }
            return;
        }
        let mut rec = NovelInfo::new(path, None);
        // 打开书籍时登记探测到的编码
        rec.encoding = encoding.map(|s| s.to_string());
        book_id = rec.book_id.clone();
        cfg.record.push(rec);
    });
    book_id
}

/// 支持的书籍文件扩展名（小写，含点）
fn is_book_file(path: &str) -> bool {
    let lower = path.to_ascii_lowercase();
    lower.ends_with(".txt") || lower.ends_with(".epub")
}

fn is_content_uri(path: &str) -> bool {
    path.starts_with("content://")
}

/// 从普通路径或 Android content URI 中取文件名（用于扩展名判断；显示名优先用 [`import_source_file_name`]）
fn import_path_file_hint(path_str: &str) -> String {
    if is_content_uri(path_str) {
        if let Ok(url) = url::Url::parse(path_str) {
            if let Some(seg) = url.path_segments().and_then(|mut s| s.next_back()) {
                return percent_decode_str(seg).decode_utf8_lossy().into_owned();
            }
        }
    }
    Path::new(path_str)
        .file_name()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_default()
}

/// 导入来源的文件名（含扩展名）；Android `content://` 走系统 DISPLAY_NAME，避免 `document:1000` 这类段名
fn import_source_file_name<R: Runtime>(app: Option<&AppHandle<R>>, path_str: &str) -> String {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    if is_content_uri(path_str) {
        if let Some(app) = app {
            if let Some(name) = app.path().file_name(path_str) {
                if !name.is_empty() {
                    return name;
                }
            }
        }
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    let _ = app;
    import_path_file_hint(path_str)
}

fn book_title_from_file_name(file_name: &str) -> String {
    Path::new(file_name)
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "未命名".to_string())
}

/// 是否为可导入的书籍来源（含 Android 文档选择器返回的 content URI）
fn is_importable_book_source(path_str: &str) -> bool {
    if is_book_file(path_str) {
        return true;
    }
    if is_book_file(&import_path_file_hint(path_str)) {
        return true;
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        if is_content_uri(path_str) {
            return true;
        }
    }
    false
}

fn import_source_is_file(path: &Path, path_str: &str) -> bool {
    if path.is_file() {
        return true;
    }
    cfg!(any(target_os = "android", target_os = "ios")) && is_content_uri(path_str)
}

#[cfg(any(target_os = "android", target_os = "ios"))]
fn infer_import_extension(path_str: &str, magic: &[u8]) -> &'static str {
    let hint = import_path_file_hint(path_str);
    let lower = hint.to_ascii_lowercase();
    if lower.ends_with(".epub") {
        return "epub";
    }
    if lower.ends_with(".txt") {
        return "txt";
    }
    if magic.len() >= 2 && magic[0] == b'P' && magic[1] == b'K' {
        "epub"
    } else {
        "txt"
    }
}

/// 把对话框或拖拽传入的路径（文件或文件夹）展开为书籍文件绝对路径列表。
/// 文件：仅保留 TXT / EPUB；文件夹：**仅扫描直接子级**中的书籍文件（不递归子目录）。
pub fn collect_book_paths(inputs: &[String]) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for input in inputs {
        collect_book_paths_one(&PathBuf::from(input), &mut out, &mut seen);
    }
    out.sort();
    out
}

fn collect_book_paths_one(path: &Path, out: &mut Vec<String>, seen: &mut HashSet<String>) {
    let s = path_to_string(path);
    if import_source_is_file(path, &s) {
        if is_importable_book_source(&s) && seen.insert(s.clone()) {
            out.push(s);
        }
        return;
    }
    if !path.is_dir() {
        return;
    }
    let read_dir = match std::fs::read_dir(path) {
        Ok(rd) => rd,
        Err(e) => {
            log::warn!("无法读取目录 {}: {}", path.display(), e);
            return;
        }
    };
    for entry in read_dir.flatten() {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        let s = path_to_string(&p);
        if is_book_file(&s) && seen.insert(s.clone()) {
            out.push(s);
        }
    }
}

fn path_to_string(path: &Path) -> String {
    path.to_string_lossy().to_string()
}

#[cfg(any(target_os = "android", target_os = "ios"))]
fn library_dir() -> PathBuf {
    let dir = super::storage_dir().join("library");
    if let Err(e) = std::fs::create_dir_all(&dir) {
        log::error!("创建书库目录失败：{e}");
    }
    dir
}

#[cfg(any(target_os = "android", target_os = "ios"))]
fn copy_mobile_import_to_library<R: Runtime>(
    app: &AppHandle<R>,
    src: &str,
) -> Result<String, String> {
    use std::io::{Read, Write};

    let lib = library_dir();
    let hint = import_source_file_name(Some(app), src);
    let stem = Path::new(&hint)
        .file_stem()
        .and_then(|s| s.to_str())
        .filter(|s| !s.is_empty())
        .unwrap_or("book");

    let file_path = match FilePath::from_str(src) {
        Ok(p) => p,
        Err(e) => match e {},
    };
    let mut src_file = app
        .fs()
        .open(file_path, OpenOptions::default())
        .map_err(|e| format!("无法读取所选文件：{e}"))?;

    let mut magic = [0u8; 4];
    let n = src_file
        .read(&mut magic)
        .map_err(|e| format!("读取文件失败：{e}"))?;
    let ext = infer_import_extension(src, &magic[..n]);

    let dest_name = format!("{stem}_{}.{}", uuid::Uuid::new_v4(), ext);
    let dest = lib.join(&dest_name);
    let mut dest_file = std::fs::File::create(&dest).map_err(|e| format!("复制到书库失败：{e}"))?;
    if n > 0 {
        dest_file
            .write_all(&magic[..n])
            .map_err(|e| format!("复制到书库失败：{e}"))?;
    }
    std::io::copy(&mut src_file, &mut dest_file).map_err(|e| format!("复制到书库失败：{e}"))?;
    Ok(path_to_string(&dest))
}

/// 移动端把用户选取的书复制到应用私有书库，桌面端直接使用原路径。
fn resolve_import_path<R: Runtime>(
    src: &str,
    app: Option<&AppHandle<R>>,
) -> Result<String, String> {
    let src_path = Path::new(src);
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let lib = library_dir();
        if src_path.is_file() && src_path.starts_with(&lib) {
            return Ok(src.to_string());
        }
        if is_content_uri(src) || !src_path.is_file() {
            let app = app.ok_or_else(|| "内部错误：无法访问所选文件".to_string())?;
            return copy_mobile_import_to_library(app, src);
        }
        let stem = src_path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("book");
        let ext = src_path
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("txt");
        let dest_name = format!("{stem}_{}.{}", uuid::Uuid::new_v4(), ext);
        let dest = lib.join(&dest_name);
        std::fs::copy(src_path, &dest).map_err(|e| format!("复制到书库失败：{e}"))?;
        return Ok(path_to_string(&dest));
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        if !src_path.is_file() {
            return Err(format!("不是有效文件：{src}"));
        }
        let _ = app;
        Ok(std::fs::canonicalize(src_path)
            .map(|c| path_to_string(&c))
            .unwrap_or_else(|_| src.to_string()))
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct AddBookFilesResult {
    pub records: Vec<NovelInfo>,
    /// 与入参 `paths` 顺序一致的最终可读路径（移动导入后可能与原路径不同）
    pub resolved_paths: Vec<String>,
}

fn push_new_book_record(
    cfg: &mut super::AppConfigInfo,
    path: &str,
    title: Option<&str>,
    content_hash: Option<&str>,
) {
    if !is_book_file(path) {
        return;
    }
    if cfg
        .record
        .iter()
        .any(|r| library_paths_equal(&r.path, path))
    {
        return;
    }
    if let Some(fp) = content_hash {
        if cfg
            .record
            .iter()
            .any(|r| r.content_hash.as_deref() == Some(fp))
        {
            return;
        }
    }
    let mut rec = NovelInfo::new(path, title);
    rec.content_hash = content_hash.map(|s| s.to_string());
    cfg.record.push(rec);
}

fn import_one_book_path<R: Runtime>(
    cfg: &mut super::AppConfigInfo,
    src: &str,
    app: Option<&AppHandle<R>>,
) -> Result<Option<String>, String> {
    let title = book_title_from_file_name(&import_source_file_name(app, src));
    let content_hash = sha256_import_source_opt(app, src)?;

    if let Some(idx) = find_existing_record_index(cfg, &content_hash, src, app) {
        let rec = &mut cfg.record[idx];
        rec.path_missing = false;
        if !stored_book_file_exists(&rec.path) {
            let stored = resolve_import_path(src, app)?;
            rec.path = stored.clone();
            rec.content_hash = Some(content_hash);
            return Ok(Some(stored));
        }
        if rec.content_hash.is_none() {
            rec.content_hash = Some(content_hash);
        }
        return Ok(Some(rec.path.clone()));
    }

    let stored = resolve_import_path(src, app)?;
    push_new_book_record(cfg, &stored, Some(&title), Some(&content_hash));
    Ok(Some(stored))
}

/// 批量导入：多选文件或文件夹一次加入书库（按 path 去重，忽略不支持的扩展名）。
/// 返回导入后的完整书库列表，前端直接用它刷新界面。
pub fn add_nov_records<R: Runtime>(paths: &[String], app: Option<&AppHandle<R>>) -> Vec<NovelInfo> {
    let book_paths = collect_book_paths(paths);
    add_nov_book_files(&book_paths, app).records
}

/// 将已解析出的书籍文件路径写入书库（不再做文件夹展开）。
pub fn add_nov_book_files<R: Runtime>(
    paths: &[String],
    app: Option<&AppHandle<R>>,
) -> AddBookFilesResult {
    let mut resolved_paths = Vec::with_capacity(paths.len());
    let records = with_config(|cfg| {
        for path in paths {
            match import_one_book_path(cfg, path, app) {
                Ok(Some(stored)) => resolved_paths.push(stored),
                Ok(None) => {}
                Err(e) => log::warn!("跳过导入 {path}: {e}"),
            }
        }
        cfg.record.clone()
    });
    AddBookFilesResult {
        records,
        resolved_paths,
    }
}

/// 按文件路径列表导入书库（导入确认弹窗选定后的最终列表）
#[tauri::command(async)]
pub fn cfg_nov_add_book_files(app: AppHandle, paths: Vec<String>) -> AddBookFilesResult {
    add_nov_book_files(&paths, Some(&app))
}

/// 更新书籍显示名（EPUB 打开时用元数据 title 统一 `name` 字段，搜索口径一致）
pub fn set_nov_name(book_id: &str, name: &str) {
    with_config(|cfg| {
        if let Some(rec) = cfg.record.iter_mut().find(|r| r.book_id == book_id) {
            if rec.name != name {
                rec.name = name.to_string();
            }
        }
    });
}

/// P2-3：更新书籍作者（EPUB 打开时从元数据抽取；空串忽略）
pub fn set_nov_author(book_id: &str, author: &str) {
    let author = author.trim();
    if author.is_empty() {
        return;
    }
    with_config(|cfg| {
        if let Some(rec) = cfg.record.iter_mut().find(|r| r.book_id == book_id) {
            rec.author = Some(author.to_string());
        }
    });
}

/// P2-3：记录封面文件相对路径（covers 目录下的文件名）
pub fn set_nov_cover(book_id: &str, file_name: &str) {
    with_config(|cfg| {
        if let Some(rec) = cfg.record.iter_mut().find(|r| r.book_id == book_id) {
            rec.cover_path = Some(file_name.to_string());
        }
    });
}

/// P2-3：covers 目录路径（应用数据 / covers），不存在则创建
pub fn covers_dir() -> Option<std::path::PathBuf> {
    let dir = super::storage_dir().join("covers");
    if !dir.exists() {
        std::fs::create_dir_all(&dir).ok()?;
    }
    Some(dir)
}

/// P2-3：读取封面文件并转为 data URL（前端 <img> 直接可用）；无封面返回 None
#[tauri::command(async)]
pub fn cfg_nov_get_cover(book_id: String) -> Option<String> {
    use base64::Engine as _;
    let cover_path = get_novel_record_by_id(&book_id)?.cover_path?;
    let dir = covers_dir()?;
    let full = dir.join(&cover_path);
    let bytes = std::fs::read(&full).ok()?;
    let mime = match full
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
    {
        Some(e) if e == "png" => "image/png",
        Some(e) if e == "gif" => "image/gif",
        Some(e) if e == "webp" => "image/webp",
        Some(e) if e == "svg" => "image/svg+xml",
        _ => "image/jpeg",
    };
    Some(format!(
        "data:{mime};base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    ))
}

pub fn get_nov_encoding_by_path(path: &str) -> Option<String> {
    get_novel_record_by_path(path).and_then(|r| r.encoding)
}

/// 兼容旧调用名
pub fn get_nov_encoding(path: &str) -> Option<String> {
    get_nov_encoding_by_path(path)
}

/// 书籍显示名：优先书库记录（移动端复制入库后路径带 UUID 后缀），否则回退路径文件名主干。
pub fn get_nov_display_name(path: &str) -> String {
    if let Some(rec) = get_novel_record_by_path(path) {
        if !rec.name.is_empty() {
            return rec.name;
        }
    }
    book_title_from_file_name(&import_path_file_hint(path))
}

/// 删除指定书籍记录（按 `book_id`）
#[tauri::command(async)]
pub fn cfg_nov_del_record(book_id: &str) {
    with_config(|cfg| {
        if let Some(pos) = cfg.record.iter().position(|r| r.book_id == book_id) {
            cfg.record.remove(pos);
        }
    });
}

/// P2-5：批量移出书库。`delete_files` 为 true 时同时删除本地文件（仅磁盘上存在的书籍文件）。
/// 返回移出的记录数；删除文件失败不影响移出（失败路径在 Err 中汇总提示）。
#[tauri::command(async)]
pub fn cfg_nov_remove_records(book_ids: Vec<String>, delete_files: bool) -> Result<usize, String> {
    // 先取出要处理的记录（路径 + 是否存在），再在锁外删文件，最后在锁内移记录
    let targets: Vec<(String, String)> = {
        let cfg = get_config();
        cfg.record
            .iter()
            .filter(|r| book_ids.contains(&r.book_id))
            .map(|r| (r.book_id.clone(), r.path.clone()))
            .collect()
    };
    let mut file_errors: Vec<String> = Vec::new();
    if delete_files {
        for (_, path) in &targets {
            let p = std::path::Path::new(path);
            if p.exists() {
                if let Err(e) = std::fs::remove_file(p) {
                    file_errors.push(format!("{}：{}", path, e));
                }
            }
        }
    }
    let ids: Vec<String> = targets.into_iter().map(|(id, _)| id).collect();
    with_config(|cfg| {
        cfg.record.retain(|r| !ids.contains(&r.book_id));
    });
    if file_errors.is_empty() {
        Ok(ids.len())
    } else {
        Err(format!(
            "已移出 {} 条记录，但部分文件删除失败：{}",
            ids.len(),
            file_errors.join("；")
        ))
    }
}

/// 记录阅读进度（高频写：只更新内存缓存，防抖落盘）
/// `pct`：前端计算的阅读进度百分比（0-100），供书库列表展示
pub fn set_nov_progress(book_id: &str, record: Progress, pct: Option<u32>) -> Result<(), String> {
    with_config_deferred(|cfg| {
        let nov = cfg.record.iter_mut().find(|r| r.book_id == book_id);
        match nov {
            Some(nov) => {
                nov.record = record;
                nov.last_read_at = Some(unix_now());
                if pct.is_some() {
                    nov.progress_pct = pct;
                }
            }
            None => return Err("没有找到该书籍".to_string()),
        }
        Ok(())
    })
}

/// 当前 Unix 时间戳（秒）
fn unix_now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn get_nov_progress(book_id: &str) -> Result<Progress, &'static str> {
    let nov = get_novel_record_by_id(book_id);
    if nov.is_none() {
        return Err("没有找到该书籍");
    }
    Ok(nov.unwrap().record)
}

pub fn get_nov_bookmarks(book_id: &str) -> Vec<Bookmark> {
    get_novel_record_by_id(book_id)
        .map(|n| n.bookmarks)
        .unwrap_or_default()
}

pub fn add_nov_bookmark(book_id: &str, bookmark: Bookmark) {
    with_config(|cfg| {
        if let Some(nov) = cfg.record.iter_mut().find(|r| r.book_id == book_id) {
            nov.bookmarks.push(bookmark);
        }
    });
}

pub fn del_nov_bookmark(book_id: &str, id: &str) {
    with_config(|cfg| {
        if let Some(nov) = cfg.record.iter_mut().find(|r| r.book_id == book_id) {
            if let Some(pos) = nov.bookmarks.iter().position(|b| b.id == id) {
                nov.bookmarks.remove(pos);
            }
        }
    });
}

/// P2-6：编辑书签备注（label）。找到书签返回 true；书或书签不存在返回 false。
#[tauri::command(async)]
pub fn cfg_nov_edit_bookmark(book_id: String, id: String, label: String) -> bool {
    with_config(|cfg| {
        if let Some(nov) = cfg.record.iter_mut().find(|r| r.book_id == book_id) {
            if let Some(bm) = nov.bookmarks.iter_mut().find(|b| b.id == id) {
                bm.label = label;
                return true;
            }
        }
        false
    })
}

/// P2-6：跨书删除书签（按 book_id 定位，不要求该书处于打开状态）
#[tauri::command(async)]
pub fn cfg_nov_del_bookmark(book_id: String, id: String) {
    del_nov_bookmark(&book_id, &id);
}

pub fn get_nov_highlights(book_id: &str) -> Vec<Highlight> {
    get_novel_record_by_id(book_id)
        .map(|n| n.highlights)
        .unwrap_or_default()
}

pub fn add_nov_highlight(book_id: &str, highlight: Highlight) {
    with_config(|cfg| {
        if let Some(nov) = cfg.record.iter_mut().find(|r| r.book_id == book_id) {
            nov.highlights.push(highlight);
        }
    });
}

pub fn del_nov_highlight(book_id: &str, id: &str) {
    with_config(|cfg| {
        if let Some(nov) = cfg.record.iter_mut().find(|r| r.book_id == book_id) {
            if let Some(pos) = nov.highlights.iter().position(|h| h.id == id) {
                nov.highlights.remove(pos);
            }
        }
    });
}

/// 编辑高亮备注（label）
#[tauri::command(async)]
pub fn cfg_nov_edit_highlight(book_id: String, id: String, label: String) -> bool {
    with_config(|cfg| {
        if let Some(nov) = cfg.record.iter_mut().find(|r| r.book_id == book_id) {
            if let Some(h) = nov.highlights.iter_mut().find(|x| x.id == id) {
                h.label = label;
                return true;
            }
        }
        false
    })
}

#[tauri::command(async)]
pub fn cfg_nov_del_highlight(book_id: String, id: String) {
    del_nov_highlight(&book_id, &id);
}

/// P2-4：覆盖某本书的标签集合（多对多：同一标签可挂多本书）。空标签与重复项被过滤。
#[tauri::command(async)]
pub fn cfg_nov_set_tags(book_id: String, tags: Vec<String>) {
    let mut clean: Vec<String> = Vec::new();
    for t in tags {
        let t = t.trim().to_string();
        if !t.is_empty() && !clean.contains(&t) {
            clean.push(t);
        }
    }
    clean.sort();
    with_config(|cfg| {
        if let Some(rec) = cfg.record.iter_mut().find(|r| r.book_id == book_id) {
            rec.tags = clean;
        }
    });
}

/// P2-4：书库中所有出现过的标签（去重排序，供筛选 chips 与打标弹窗使用）
#[tauri::command(async)]
pub fn cfg_nov_all_tags() -> Vec<String> {
    let cfg = get_config();
    let mut tags: Vec<String> = Vec::new();
    for rec in &cfg.record {
        for t in &rec.tags {
            if !tags.contains(t) {
                tags.push(t.clone());
            }
        }
    }
    tags.sort();
    tags
}

/// 按路径查找已有记录的 `book_id`（打开文件时用）
pub fn book_id_for_path(path: &str) -> Option<String> {
    get_novel_record_by_path(path).map(|r| r.book_id)
}

/// 检查书库中每个记录的文件是否仍然存在，更新 `path_missing` 标记并返回全量记录。
/// 历史面板打开时调用一次；文件移动后由此引导重定位（M7）。
/// 仅当有记录的存在性标记实际变化时才落盘，避免每次打开面板都全量重写配置。
#[tauri::command(async)]
pub fn cfg_nov_check_missing() -> Vec<NovelInfo> {
    let needs_update = get_config().record.iter().any(|rec| {
        let missing = !std::path::Path::new(&rec.path).exists();
        rec.path_missing != missing
    });
    if needs_update {
        with_config(|cfg| {
            for rec in cfg.record.iter_mut() {
                rec.path_missing = !std::path::Path::new(&rec.path).exists();
            }
        });
    }
    get_config().record
}

/// 重定位：把 `book_id` 对应记录指向新路径（文件移动 / 改名后找回进度与书签）。
/// 校验新文件存在且为支持的格式；格式随扩展名更新。
#[tauri::command(async)]
pub fn cfg_nov_relocate(book_id: String, new_path: String) -> Result<NovelInfo, String> {
    let lower = new_path.to_ascii_lowercase();
    if !(lower.ends_with(".txt") || lower.ends_with(".epub")) {
        return Err("仅支持 TXT / EPUB 文件".to_string());
    }
    if !Path::new(&new_path).exists() {
        return Err("所选文件不存在".to_string());
    }
    let mut relocated: Option<NovelInfo> = None;
    with_config(|cfg| {
        if let Some(rec) = cfg.record.iter_mut().find(|r| r.book_id == book_id) {
            rec.path = new_path.clone();
            rec.path_missing = false;
            rec.format = infer_format(&new_path);
            relocated = Some(rec.clone());
        }
    });
    relocated.ok_or_else(|| "没有找到该书籍".to_string())
}

/// 记录 EPUB 阅读位置（CFI，高频写：防抖落盘）；`pct` 同步书库展示进度
pub fn set_nov_epub_progress(book_id: &str, cfi: &str, pct: Option<u32>) -> Result<(), String> {
    with_config_deferred(
        |cfg| match cfg.record.iter_mut().find(|r| r.book_id == book_id) {
            Some(nov) => {
                nov.position = Some(crate::book::BookPosition::Epub(crate::book::EpubPosition {
                    cfi: cfi.to_string(),
                }));
                nov.last_read_at = Some(unix_now());
                if pct.is_some() {
                    nov.progress_pct = pct;
                }
                Ok(())
            }
            None => Err("没有找到该书籍".to_string()),
        },
    )
}

/// 读取 EPUB 阅读位置（CFI）
pub fn get_nov_epub_progress(book_id: &str) -> Option<String> {
    get_novel_record_by_id(book_id)
        .and_then(|r| r.position)
        .and_then(|p| match p {
            crate::book::BookPosition::Epub(e) => Some(e.cfi),
            _ => None,
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn novel_info_missing_progress_pct_defaults_to_none() {
        // M6 之前的旧记录 JSON：无 progress_pct 字段，反序列化应为 None
        let json = r#"{
            "book_id": "id1",
            "path": "/books/a.txt",
            "name": "a",
            "bookmarks": [],
            "record": { "chapter": 1, "line": 2 }
        }"#;
        let info: NovelInfo = serde_json::from_str(json).expect("parse legacy record");
        assert_eq!(info.progress_pct, None);
        assert!(!info.path_missing);
    }

    #[test]
    fn novel_info_progress_pct_roundtrip() {
        let json = r#"{
            "book_id": "id1",
            "path": "/books/a.epub",
            "name": "a",
            "format": "epub",
            "bookmarks": [],
            "record": { "chapter": 0, "line": 0 },
            "progress_pct": 42
        }"#;
        let info: NovelInfo = serde_json::from_str(json).unwrap();
        assert_eq!(info.progress_pct, Some(42));
        let back: NovelInfo = serde_json::from_str(&serde_json::to_string(&info).unwrap()).unwrap();
        assert_eq!(back.progress_pct, Some(42));
    }

    #[test]
    fn content_uri_file_hint_and_importable_by_name() {
        let uri = "content://com.example.provider/document/novel.txt";
        assert_eq!(import_path_file_hint(uri), "novel.txt");
        assert!(is_importable_book_source(uri));
    }

    #[test]
    fn android_document_uri_hint_is_not_display_name() {
        let uri = "content://com.android.providers.media.documents/document/document:1000";
        assert_eq!(import_path_file_hint(uri), "document:1000");
        assert_eq!(book_title_from_file_name("我的小说.txt"), "我的小说");
    }

    #[test]
    fn collect_book_paths_shallow_folder_only_direct_children() {
        let base = std::env::temp_dir().join(format!("novi_collect_{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&base).unwrap();
        std::fs::write(base.join("root.txt"), b"x").unwrap();
        std::fs::write(base.join("skip.pdf"), b"x").unwrap();
        let sub = base.join("nested");
        std::fs::create_dir_all(&sub).unwrap();
        std::fs::write(sub.join("inner.epub"), b"x").unwrap();

        let root = path_to_string(&base);
        let from_parent = collect_book_paths(std::slice::from_ref(&root));
        assert_eq!(from_parent.len(), 1);
        assert!(from_parent[0].ends_with("root.txt"));

        let from_sub = collect_book_paths(&[path_to_string(&sub)]);
        assert_eq!(from_sub.len(), 1);
        assert!(from_sub[0].ends_with("inner.epub"));

        let _ = std::fs::remove_dir_all(&base);
    }

    #[test]
    fn novel_info_new_sets_defaults_and_infers_format() {
        // title 为空回退文件名主干；格式按扩展名（大小写不敏感）推断
        let rec = NovelInfo::new("/books/demo.EPUB", Some(""));
        assert!(!rec.book_id.is_empty());
        assert_eq!(rec.name, "demo");
        assert_eq!(rec.format, BookFormat::Epub);
        assert_eq!(rec.encoding, None);
        assert!(!rec.path_missing);

        let rec2 = NovelInfo::new("/books/x.txt", Some("自定义书名"));
        assert_eq!(rec2.name, "自定义书名");
        assert_eq!(rec2.format, BookFormat::Txt);
    }
}
