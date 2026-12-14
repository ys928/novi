use super::{TtsState, TtsVoiceDto};
use tauri::{async_runtime, AppHandle, Manager, State};

#[tauri::command(async)]
pub fn tts_list_voices(state: State<'_, TtsState>) -> Result<Vec<TtsVoiceDto>, String> {
    state.list_voices()
}

#[tauri::command(async)]
pub async fn tts_speak(
    app: AppHandle,
    id: String,
    text: String,
    voice_id: Option<String>,
    rate: Option<f32>,
) -> Result<(), String> {
    async_runtime::spawn_blocking(move || {
        let state = app.state::<TtsState>();
        state.speak_blocking(&app, id, text, voice_id, rate)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command(async)]
pub fn tts_stop(state: State<'_, TtsState>) -> Result<(), String> {
    state.request_stop();
    Ok(())
}