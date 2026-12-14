import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import * as TtsApi from '../api/tts';
import type { TtsUtterance } from '../reader/ttsSegment';
import { useAutoReadStore } from './autoread';
import { useNovelStore } from './novel';

const KEY_VOICE = 'novi.tts.voice';
const KEY_RATE = 'novi.tts.rate';

function load_voice(): string {
	try {
		return localStorage.getItem(KEY_VOICE) ?? '';
	} catch {
		return '';
	}
}

function load_rate(): number {
	try {
		const n = Number(localStorage.getItem(KEY_RATE));
		if (Number.isFinite(n) && n >= 0.5 && n <= 2.5) return n;
	} catch {
		// ignore
	}
	return 1;
}

export type TtsReaderProvider = {
	buildQueue: () => Promise<TtsUtterance[]>;
	onUtterance?: (u: TtsUtterance) => void;
	/** 本章队列读完；返回 true 表示已进入下一章并可继续 */
	onChapterExhausted?: () => Promise<boolean>;
};

export const useTtsStore = defineStore('tts', () => {
	const novel_store = useNovelStore();
	const auto_read_store = useAutoReadStore();

	const playing = ref(false);
	const paused = ref(false);
	const voices = ref<TtsApi.TtsVoice[]>([]);
	const voice_id = ref(load_voice());
	const rate = ref(load_rate());
	const active_utterance = ref<TtsUtterance | null>(null);
	const loading_voices = ref(false);

	let provider: TtsReaderProvider | null = null;
	let queue: TtsUtterance[] = [];
	let queue_idx = 0;
	let run_gen = 0;

	const can_use = computed(() => novel_store.isopen);

	function register_provider(p: TtsReaderProvider): () => void {
		provider = p;
		return () => {
			if (provider === p) provider = null;
		};
	}

	async function ensure_voices() {
		if (voices.value.length > 0 || loading_voices.value) return;
		loading_voices.value = true;
		try {
			voices.value = await TtsApi.list_voices();
			if (!voice_id.value && voices.value.length > 0) {
				const zh = voices.value.find((v) => v.language.toLowerCase().startsWith('zh'));
				voice_id.value = (zh ?? voices.value[0]).id;
			}
		} catch {
			voices.value = [];
		} finally {
			loading_voices.value = false;
		}
	}

	watch([voice_id, rate], () => {
		try {
			localStorage.setItem(KEY_VOICE, voice_id.value);
			localStorage.setItem(KEY_RATE, String(rate.value));
		} catch {
			// ignore
		}
	});

	watch(
		() => novel_store.isopen,
		(open) => {
			if (!open) void stop();
		},
	);

	async function stop() {
		run_gen += 1;
		playing.value = false;
		paused.value = false;
		queue = [];
		queue_idx = 0;
		active_utterance.value = null;
		await TtsApi.stop().catch(() => {});
	}

	async function speak_queue(items: TtsUtterance[]) {
		const gen = ++run_gen;
		queue = items;
		queue_idx = 0;
		playing.value = true;
		paused.value = false;
		if (auto_read_store.enabled) auto_read_store.set_enabled(false);

		while (queue_idx < queue.length && playing.value && !paused.value && gen === run_gen) {
			const u = queue[queue_idx];
			active_utterance.value = u;
			provider?.onUtterance?.(u);
			try {
				await TtsApi.speak({
					id: u.id,
					text: u.text,
					voiceId: voice_id.value || null,
					rate: rate.value,
				});
			} catch {
				break;
			}
			if (gen !== run_gen) break;
			queue_idx += 1;
		}

		if (gen !== run_gen || paused.value) return;

		playing.value = false;
		active_utterance.value = null;

		if (provider?.onChapterExhausted) {
			const more = await provider.onChapterExhausted();
			if (more && gen === run_gen) {
				const next_q = await provider.buildQueue();
				if (next_q.length > 0) {
					await speak_queue(next_q);
				}
			}
		}
	}

	async function toggle_play() {
		if (!can_use.value || !provider) return;
		await ensure_voices();
		if (playing.value && !paused.value) {
			paused.value = true;
			await TtsApi.stop();
			playing.value = false;
			active_utterance.value = null;
			return;
		}
		if (paused.value) {
			paused.value = false;
			const rest = queue.slice(queue_idx);
			if (rest.length > 0) {
				await speak_queue(rest);
				return;
			}
		}
		const q = await provider.buildQueue();
		if (q.length === 0) return;
		await speak_queue(q);
	}

	async function speak_selection(text: string) {
		if (!text.trim()) return;
		await ensure_voices();
		await stop();
		const u: TtsUtterance = {
			id: `sel-${Date.now()}`,
			text: text.trim(),
			chapter: novel_store.cur_ch_idx,
		};
		await speak_queue([u]);
	}

	function set_rate(v: number) {
		rate.value = Math.min(2.5, Math.max(0.5, v));
	}

	function set_voice(id: string) {
		voice_id.value = id;
	}

	return {
		playing,
		paused,
		voices,
		voice_id,
		rate,
		active_utterance,
		loading_voices,
		can_use,
		register_provider,
		ensure_voices,
		toggle_play,
		stop,
		speak_selection,
		set_rate,
		set_voice,
	};
});