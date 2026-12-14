//! 系统 TTS：桌面用 `tts` crate，Android 走 Kotlin `TextToSpeech` 插件。

pub mod commands;

use parking_lot::Mutex;
use serde::Serialize;
use std::sync::Arc;
use tauri::{plugin::PluginApi, AppHandle, Emitter, Manager, Runtime};

#[cfg(desktop)]
mod desktop;
#[cfg(mobile)]
mod mobile;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TtsVoiceDto {
    pub id: String,
    pub name: String,
    pub language: String,
}

pub struct TtsState {
    stop: Arc<std::sync::atomic::AtomicBool>,
    #[cfg(desktop)]
    desktop: Mutex<desktop::DesktopEngine>,
    #[cfg(target_os = "android")]
    android: mobile::AndroidTts,
}

impl TtsState {
    pub fn request_stop(&self) {
        self.stop
            .store(true, std::sync::atomic::Ordering::SeqCst);
        #[cfg(desktop)]
        {
            let _ = self.desktop.lock().stop();
        }
        #[cfg(target_os = "android")]
        {
            let _ = self.android.stop();
        }
    }

    fn clear_stop(&self) {
        self.stop
            .store(false, std::sync::atomic::Ordering::SeqCst);
    }

    pub fn list_voices(&self) -> Result<Vec<TtsVoiceDto>, String> {
        #[cfg(desktop)]
        {
            return self.desktop.lock().list_voices();
        }
        #[cfg(target_os = "android")]
        {
            return self.android.list_voices();
        }
        #[cfg(all(not(desktop), not(target_os = "android")))]
        {
            Err("当前平台不支持朗读".to_string())
        }
    }

    pub fn speak_blocking(
        &self,
        app: &AppHandle,
        utterance_id: String,
        text: String,
        voice_id: Option<String>,
        rate: Option<f32>,
    ) -> Result<(), String> {
        if text.trim().is_empty() {
            return Ok(());
        }
        self.clear_stop();
        #[cfg(desktop)]
        {
            if self.stop.load(std::sync::atomic::Ordering::SeqCst) {
                return Ok(());
            }
            let mut eng = self.desktop.lock();
            eng.apply_options(voice_id.as_deref(), rate)?;
            let stop = self.stop.clone();
            eng.speak(&text, move || stop.load(std::sync::atomic::Ordering::SeqCst))?;
        }
        #[cfg(target_os = "android")]
        {
            if self.stop.load(std::sync::atomic::Ordering::SeqCst) {
                return Ok(());
            }
            self.android
                .speak(&utterance_id, &text, voice_id.as_deref(), rate)?;
        }
        let _ = app.emit(
            "tts-utterance-end",
            serde_json::json!({
                "id": utterance_id,
                "cancelled": self.stop.load(std::sync::atomic::Ordering::SeqCst),
            }),
        );
        Ok(())
    }
}

/// 在插件 setup 中注册 Android 插件并初始化状态。
pub fn init<R: Runtime, C: serde::de::DeserializeOwned>(
    app: &AppHandle<R>,
    _api: PluginApi<R, C>,
) -> Result<(), String> {
    let stop = Arc::new(std::sync::atomic::AtomicBool::new(false));
    #[cfg(desktop)]
    let desktop = desktop::DesktopEngine::new().map_err(|e: tts::Error| e.to_string())?;
    #[cfg(target_os = "android")]
    let android = mobile::AndroidTts::new(_api).map_err(|e| e.to_string())?;
    app.manage(TtsState {
        stop,
        #[cfg(desktop)]
        desktop: Mutex::new(desktop),
        #[cfg(target_os = "android")]
        android,
    });
    Ok(())
}

pub(crate) fn speech_plugin<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("novi-speech-bootstrap")
        .setup(|app, api| {
            init(app, api)?;
            Ok(())
        })
        .build()
}