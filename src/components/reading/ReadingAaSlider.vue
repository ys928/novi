<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
	defineProps<{
		modelValue: number;
		min: number;
		max: number;
		step?: number;
		/** 滑块圆钮内展示的文字 */
		format?: (value: number) => string;
		/** 左右端视觉：字号 / 字重 / 行距 / 纯数字（无端标） */
		variant?: 'fontSize' | 'fontWeight' | 'lineHeight' | 'plain';
		ariaLabel?: string;
	}>(),
	{
		step: 1,
		variant: 'plain',
	},
);

const emit = defineEmits<{
	'update:modelValue': [value: number];
}>();

const range = computed(() => Math.max(props.max - props.min, 0));

const percent = computed(() => {
	if (range.value <= 0) return 0;
	return ((props.modelValue - props.min) / range.value) * 100;
});

const thumb_label = computed(() =>
	props.format ? props.format(props.modelValue) : String(props.modelValue),
);

function on_input(event: Event) {
	const el = event.target as HTMLInputElement;
	const next = Number(el.value);
	if (Number.isFinite(next)) emit('update:modelValue', next);
}
</script>

<template>
	<div class="ReadingAaSlider" :class="[`variant-${variant}`]">
		<span v-if="variant === 'fontSize'" class="end-mark end-mark--a end-mark--small" aria-hidden="true">A</span>
		<span v-else-if="variant === 'fontWeight'" class="end-mark end-mark--a end-mark--light" aria-hidden="true">A</span>
		<span v-else-if="variant === 'lineHeight'" class="end-mark end-mark--lines end-mark--tight" aria-hidden="true">
			<i /><i /><i />
		</span>
		<span v-else-if="variant !== 'plain'" class="end-mark end-mark--spacer" aria-hidden="true" />

		<div class="track-shell">
			<div class="track">
				<div class="track-fill" :style="{ width: `${percent}%` }" />
			</div>
			<div class="thumb" :style="{ left: `${percent}%` }" aria-hidden="true">
				<span class="thumb-label">{{ thumb_label }}</span>
			</div>
			<input
				class="range-input"
				type="range"
				:min="min"
				:max="max"
				:step="step"
				:value="modelValue"
				:aria-label="ariaLabel"
				@input="on_input"
			/>
		</div>

		<span v-if="variant === 'fontSize'" class="end-mark end-mark--a end-mark--large" aria-hidden="true">A</span>
		<span v-else-if="variant === 'fontWeight'" class="end-mark end-mark--a end-mark--bold" aria-hidden="true">A</span>
		<span v-else-if="variant === 'lineHeight'" class="end-mark end-mark--lines end-mark--loose" aria-hidden="true">
			<i /><i /><i />
		</span>
		<span v-else-if="variant !== 'plain'" class="end-mark end-mark--spacer" aria-hidden="true" />
	</div>
</template>

<style scoped lang="scss">
.ReadingAaSlider {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 4px 0 2px;
	touch-action: pan-y;
	user-select: none;

	&.variant-plain {
		gap: 0;

		.track-shell {
			flex: 1;
		}
	}
}

.end-mark {
	flex-shrink: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 28px;
	color: var(--text-color1);

	&--spacer {
		width: 0;
	}

	&--a {
		font-family: var(--reading-ui-serif, ui-serif, 'Songti SC', 'SimSun', serif);
		line-height: 1;
	}

	&--small {
		font-size: 13px;
	}

	&--large {
		font-size: 21px;
	}

	&--light {
		font-size: 17px;
		font-weight: 300;
	}

	&--bold {
		font-size: 17px;
		font-weight: 700;
	}

	&--lines {
		flex-direction: column;
		width: 22px;
		gap: 0;

		i {
			display: block;
			width: 100%;
			height: 2px;
			border-radius: 1px;
			background: currentColor;
		}

		&.end-mark--tight {
			gap: 2px;
		}

		&.end-mark--loose {
			gap: 5px;
		}
	}
}

.track-shell {
	position: relative;
	flex: 1;
	min-width: 0;
	height: 36px;
	display: flex;
	align-items: center;
}

.track {
	position: absolute;
	left: 0;
	right: 0;
	height: 4px;
	border-radius: 999px;
	background: var(--border-color);
	overflow: hidden;
	pointer-events: none;
}

.track-fill {
	height: 100%;
	border-radius: inherit;
	background: var(--accent-strong, var(--accent));
	transition: width 0.08s linear;
}

.thumb {
	position: absolute;
	top: 50%;
	width: 36px;
	height: 36px;
	margin-left: -18px;
	transform: translateY(-50%);
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: var(--surface);
	border: 1px solid var(--border-color);
	box-shadow: var(--shadow-sm, 0 1px 4px rgba(0, 0, 0, 0.12));
	pointer-events: none;
	transition: left 0.08s linear;

	.thumb-label {
		font-size: 12px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		color: var(--text-color);
		line-height: 1;
	}
}

.range-input {
	position: relative;
	z-index: 1;
	width: 100%;
	height: 36px;
	margin: 0;
	opacity: 0;
	cursor: pointer;
	-webkit-appearance: none;
	appearance: none;
	background: transparent;

	&::-webkit-slider-thumb {
		-webkit-appearance: none;
		width: 36px;
		height: 36px;
	}

	&::-moz-range-thumb {
		width: 36px;
		height: 36px;
		border: none;
		background: transparent;
	}
}
</style>