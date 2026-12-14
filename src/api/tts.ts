import { invoke } from '@tauri-apps/api/core';

export type TtsVoice = {
	id: string;
	name: string;
	language: string;
};

export async function list_voices(): Promise<TtsVoice[]> {
	return invoke<TtsVoice[]>('tts_list_voices');
}

export async function speak(opts: {
	id: string;
	text: string;
	voiceId?: string | null;
	rate?: number;
}): Promise<void> {
	await invoke('tts_speak', {
		id: opts.id,
		text: opts.text,
		voiceId: opts.voiceId ?? null,
		rate: opts.rate,
	});
}

export async function stop(): Promise<void> {
	await invoke('tts_stop');
}