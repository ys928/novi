use super::TtsVoiceDto;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::plugin::{PluginApi, PluginHandle};
use tauri::Runtime;

pub struct AndroidTts {
    handle: PluginHandle,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SpeakArgs<'a> {
    id: &'a str,
    text: &'a str,
    voice: Option<&'a str>,
    rate: f32,
}

impl AndroidTts {
    pub fn new<R: Runtime, C: serde::de::DeserializeOwned>(
        api: PluginApi<R, C>,
    ) -> Result<Self, String> {
        let handle = api
            .register_android_plugin("com.novi", "TtsPlugin")
            .map_err(|e| e.to_string())?;
        Ok(Self { handle })
    }

    pub fn list_voices(&self) -> Result<Vec<TtsVoiceDto>, String> {
        let raw: Value = self
            .handle
            .run_mobile_plugin("list_voices", Option::<()>::None)
            .map_err(|e| e.to_string())?;
        #[derive(Deserialize)]
        struct VoiceRow {
            id: String,
            name: String,
            language: String,
        }
        let rows: Vec<VoiceRow> = serde_json::from_value(raw.get("voices").cloned().unwrap_or(Value::Null))
            .map_err(|e| format!("解析语音列表失败: {e}"))?;
        Ok(rows
            .into_iter()
            .map(|v| TtsVoiceDto {
                id: v.id,
                name: v.name,
                language: v.language,
            })
            .collect())
    }

    pub fn speak(
        &self,
        id: &str,
        text: &str,
        voice: Option<&str>,
        rate: Option<f32>,
    ) -> Result<(), String> {
        let args = SpeakArgs {
            id,
            text,
            voice,
            rate: rate.unwrap_or(1.0),
        };
        self.handle
            .run_mobile_plugin("speak", args)
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn stop(&self) -> Result<(), String> {
        self.handle
            .run_mobile_plugin("stop", Option::<()>::None)
            .map_err(|e| e.to_string())?;
        Ok(())
    }
}