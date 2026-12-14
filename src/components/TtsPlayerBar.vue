<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { VideoPause, VideoPlay } from '@element-plus/icons-vue';
import { ElButton, ElIcon, ElOption, ElSelect, ElSlider } from 'element-plus';
import { useTtsStore } from '../store/tts';

const { t } = useI18n();
const tts_store = useTtsStore();

const play_label = computed(() =>
	tts_store.playing && !tts_store.paused
		? t('tts.pause')
		: t('tts.play'),
);
</script>

<template>
	<div v-if="tts_store.can_use" class="tts-bar" @mousedown.stop @click.stop>
		<el-button
			type="primary"
			circle
			:disabled="!tts_store.can_use"
			:title="play_label"
			@click="tts_store.toggle_play()"
		>
			<el-icon>
				<VideoPause v-if="tts_store.playing && !tts_store.paused" />
				<VideoPlay v-else />
			</el-icon>
		</el-button>
		<el-slider
			v-model="tts_store.rate"
			class="tts-rate"
			:min="0.5"
			:max="2.5"
			:step="0.1"
			:show-tooltip="true"
			@change="tts_store.set_rate(tts_store.rate)"
		/>
		<span class="tts-rate-label">{{ t('tts.rateLabel', { rate: tts_store.rate.toFixed(1) }) }}</span>
		<el-select
			v-if="tts_store.voices.length > 0"
			v-model="tts_store.voice_id"
			class="tts-voice"
			filterable
			:placeholder="t('tts.voicePlaceholder')"
			@visible-change="(v: boolean) => v && tts_store.ensure_voices()"
		>
			<el-option
				v-for="v in tts_store.voices"
				:key="v.id"
				:label="`${v.name} (${v.language})`"
				:value="v.id"
			/>
		</el-select>
		<el-button text type="danger" @click="tts_store.stop()">{{ t('tts.stop') }}</el-button>
	</div>
</template>

<style scoped lang="scss">
.tts-bar {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 8px 12px;
	margin: 0 8px 8px;
	border-radius: 10px;
	background: color-mix(in srgb, var(--base-bgc2) 92%, transparent);
	box-shadow: var(--shadow-sm);
	flex-wrap: wrap;
}

.tts-rate {
	flex: 1;
	min-width: 100px;
	max-width: 160px;
}

.tts-rate-label {
	font-size: 12px;
	color: var(--text-muted, #888);
	white-space: nowrap;
}

.tts-voice {
	min-width: 140px;
	max-width: 220px;
}
</style>