//! 应用内更新：启动检测 + 用户确认后安装。
//!
//! - 桌面端：官方 `tauri-plugin-updater`，更新清单为 GitHub Release 上的
//!   `latest.json`（由 CI 的 tauri-action 自动生成并用 minisign 签名），
//!   下载与安装（含签名校验）全部在插件内完成，成功后重启应用。
//! - 移动端（Android / iOS）：updater 插件不支持，改为请求 GitHub Releases
//!   API 比较版本号，命中新版本时由前端引导用户跳转浏览器下载 APK 安装。

use serde::Serialize;
use tauri::AppHandle;
#[cfg(desktop)]
use tauri::Emitter;

/// 下载页地址（自动安装失败或移动端时由前端用浏览器打开）
const RELEASE_PAGE_URL: &str = "https://github.com/ys928/XunYou/releases/latest";
/// 移动端版本检查用的 GitHub Releases API（桌面端由 updater 插件接管，仅测试引用）
#[cfg_attr(desktop, allow(dead_code))]
const RELEASE_API_URL: &str = "https://api.github.com/repos/ys928/XunYou/releases/latest";

/// 启动检测 / 手动检查共用的结果结构
#[derive(Clone, Serialize)]
pub struct UpdateInfo {
    pub available: bool,
    pub current_version: String,
    /// 新版本号（available = true 时有效）
    pub version: String,
    /// 更新说明 / release notes（available = true 时有效）
    pub notes: String,
    /// 是否支持应用内自动安装（桌面 = true；移动端 = false，走外部下载）
    pub can_auto_install: bool,
    /// 下载页地址（自动安装失败或移动端时由前端用浏览器打开）
    pub url: String,
}

impl UpdateInfo {
    fn not_available(current_version: String) -> Self {
        Self {
            available: false,
            current_version,
            version: String::new(),
            notes: String::new(),
            can_auto_install: false,
            url: RELEASE_PAGE_URL.to_string(),
        }
    }
}

/// 下载进度事件（前端监听 `update-progress`）
#[derive(Clone, Serialize)]
#[cfg(desktop)]
struct UpdateProgress {
    downloaded: u64,
    total: Option<u64>,
}

/// 当前版本号（来自 package.json，由 tauri-build 注入）
fn current_version(app: &AppHandle) -> String {
    app.package_info().version.to_string()
}

/// 检查更新（启动时与设置页手动检查共用）
#[tauri::command(async)]
pub async fn update_check(app: AppHandle) -> Result<UpdateInfo, String> {
    #[cfg(desktop)]
    let info = check_with_updater(&app).await?;
    #[cfg(not(desktop))]
    let info = check_with_remote_api(&app).await?;
    log::info!(
        "update check: current={}, available={}, remote={}",
        info.current_version,
        info.available,
        info.version
    );
    Ok(info)
}

/// 应用内下载并安装更新（仅桌面；成功后自动重启应用，不返回）
#[cfg(desktop)]
#[tauri::command(async)]
pub async fn update_install(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_updater::UpdaterExt;

    let updater = app.updater().map_err(|e| e.to_string())?;
    let Some(update) = updater.check().await.map_err(|e| e.to_string())? else {
        return Ok(());
    };

    let handle = app.clone();
    let mut downloaded: u64 = 0;
    update
        .download_and_install(
            move |chunk, total| {
                downloaded += chunk as u64;
                let _ = handle.emit("update-progress", UpdateProgress { downloaded, total });
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())?;

    log::info!("update installed, restarting");
    // restart() 不返回：进程被替换为新版本
    app.restart();
}

/// 桌面端：通过 updater 插件读取 GitHub Release 上的 latest.json
#[cfg(desktop)]
async fn check_with_updater(app: &AppHandle) -> Result<UpdateInfo, String> {
    use tauri_plugin_updater::UpdaterExt;

    let current = current_version(app);
    let updater = app.updater().map_err(|e| e.to_string())?;
    match updater.check().await {
        Ok(Some(update)) => Ok(UpdateInfo {
            available: true,
            current_version: current,
            version: update.version.clone(),
            notes: update.body.clone().unwrap_or_default(),
            can_auto_install: true,
            url: RELEASE_PAGE_URL.to_string(),
        }),
        Ok(None) => Ok(UpdateInfo::not_available(current)),
        Err(e) => Err(e.to_string()),
    }
}

/// 移动端：GitHub Releases API 检查最新版本
#[cfg(not(desktop))]
async fn check_with_remote_api(app: &AppHandle) -> Result<UpdateInfo, String> {
    use serde::Deserialize;

    #[derive(Deserialize)]
    struct RemoteRelease {
        tag_name: String,
        #[serde(default)]
        body: Option<String>,
    }

    let current = current_version(app);
    let client = reqwest::Client::builder()
        .user_agent("novi-updater")
        .build()
        .map_err(|e| e.to_string())?;
    let release: RemoteRelease = client
        .get(RELEASE_API_URL)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .error_for_status()
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    if version_is_newer(&release.tag_name, &current) {
        Ok(UpdateInfo {
            available: true,
            current_version: current,
            version: release.tag_name.trim_start_matches('v').to_string(),
            notes: release.body.unwrap_or_default(),
            can_auto_install: false,
            url: RELEASE_PAGE_URL.to_string(),
        })
    } else {
        Ok(UpdateInfo::not_available(current))
    }
}

/// 比较 `x.y.z` 形式的版本号（容忍 `v` 前缀与非数字尾巴），remote 严格大于 current 时为 true
#[cfg_attr(desktop, allow(dead_code))]
fn version_is_newer(remote: &str, current: &str) -> bool {
    let parse = |v: &str| -> Vec<u64> {
        v.trim()
            .trim_start_matches('v')
            .split('.')
            .map(|seg| {
                let digits: String = seg.chars().take_while(char::is_ascii_digit).collect();
                digits.parse().unwrap_or(0)
            })
            .collect()
    };
    let (a, b) = (parse(remote), parse(current));
    let len = a.len().max(b.len());
    for i in 0..len {
        let (x, y) = (
            a.get(i).copied().unwrap_or(0),
            b.get(i).copied().unwrap_or(0),
        );
        if x != y {
            return x > y;
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::version_is_newer;

    #[test]
    fn version_comparison() {
        assert!(version_is_newer("2.6.0", "2.5.1"));
        assert!(version_is_newer("v2.5.2", "2.5.1"));
        assert!(version_is_newer("2.5.10", "2.5.9"));
        assert!(version_is_newer("3.0", "2.9.9"));
        assert!(!version_is_newer("2.5.1", "2.5.1"));
        assert!(!version_is_newer("2.5.0", "2.5.1"));
        assert!(!version_is_newer("", "2.5.1"));
    }
}
