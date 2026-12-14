use super::TtsVoiceDto;
use tts::Tts as SysTts;

pub struct DesktopEngine {
    engine: SysTts,
}

impl DesktopEngine {
    pub fn new() -> Result<Self, tts::Error> {
        Ok(Self {
            engine: SysTts::default()?,
        })
    }

    pub fn list_voices(&mut self) -> Result<Vec<TtsVoiceDto>, String> {
        let voices = self.engine.voices().map_err(|e| e.to_string())?;
        Ok(voices
            .into_iter()
            .map(|v| TtsVoiceDto {
                id: v.id(),
                name: v.name(),
                language: v.language().to_string(),
            })
            .collect())
    }

    pub fn apply_options(&mut self, voice_id: Option<&str>, rate: Option<f32>) -> Result<(), String> {
        if let Some(id) = voice_id {
            if !id.is_empty() {
                let voices = self.engine.voices().map_err(|e| e.to_string())?;
                let voice = voices
                    .into_iter()
                    .find(|v| v.id() == id)
                    .ok_or_else(|| format!("找不到语音: {id}"))?;
                self.engine
                    .set_voice(&voice)
                    .map_err(|e| format!("设置语音失败: {e}"))?;
            }
        }
        if let Some(r) = rate {
            let clamped = r.clamp(0.25, 3.0);
            self.engine
                .set_rate(clamped)
                .map_err(|e| format!("设置语速失败: {e}"))?;
        }
        Ok(())
    }

    pub fn speak(&mut self, text: &str, should_stop: impl Fn() -> bool) -> Result<(), String> {
        self.engine
            .speak(text, true)
            .map_err(|e| e.to_string())?;
        while self
            .engine
            .is_speaking()
            .map_err(|e| e.to_string())?
        {
            if should_stop() {
                let _ = self.engine.stop();
                return Ok(());
            }
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
        Ok(())
    }

    pub fn stop(&mut self) -> Result<(), String> {
        let _ = self.engine.stop().map_err(|e| e.to_string())?;
        Ok(())
    }
}