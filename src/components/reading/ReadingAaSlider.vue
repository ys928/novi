<script setup lang="ts">
import { computed, ref } from 'vue';

/** 可见圆钮直径；交互热区与此对齐，避免整行误触高亮 */
const THUMB_PX = 44;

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
		format: undefined,
		ariaLabel: undefined,
	},
);

const emit = defineEmits<{
	'update:modelValue': [value: number];
}>();

const track_ref = ref<HTMLElement | null>(null);
const dragging = ref(false);

const range = computed(() => Math.max(props.max - props.min, 0));

const thumb_ratio = computed(() => {
	if (range.value <= 0) return 0;
	return (props.modelValue - props.min) / range.value;
});

const track_fill_width = computed(() => `${thumb_ratio.value * 100}%`);

const thumb_left = computed(() => `calc(${THUMB_PX / 2}px + (100% - ${THUMB_PX}px) * ${thumb_ratio.value})`);

const thumb_label = computed(() => (props.format ? props.format(props.modelValue) : String(props.modelValue)));

const thumb_size_css = `${THUMB_PX}px`;

function snap(raw: number) {
	if (!Number.isFinite(raw)) return props.modelValue;
	const steps = Math.round((raw - props.min) / props.step);
	const snapped = props.min + steps * props.step;
	const precision = String(props.step).includes('.') ? (String(props.step).split('.')[1]?.length ?? 1) : 0;
	const rounded = precision > 0 ? Number(snapped.toFixed(precision)) : snapped;
	return Math.min(props.max, Math.max(props.min, rounded));
}

function value_from_client_x(client_x: number) {
	const el = track_ref.value;
	if (!el) return props.modelValue;
	const rect = el.getBoundingClientRect();
	const inset = THUMB_PX / 2;
	const usable = Math.max(rect.width - THUMB_PX, 1);
	const x = client_x - rect.left - inset;
	const ratio = Math.min(1, Math.max(0, x / usable));
	return snap(props.min + ratio * range.value);
}

function emit_at(client_x: number) {
	emit('update:modelValue', value_from_client_x(client_x));
}

function on_thumb_pointer_down(event: PointerEvent) {
	if (event.button !== 0 && event.pointerType === 'mouse') return;
	event.preventDefault();
	event.stopPropagation();
	const el = event.currentTarget as HTMLElement;
	el.setPointerCapture(event.pointerId);
	dragging.value = true;
}

function on_thumb_pointer_move(event: PointerEvent) {
	if (!dragging.value) return;
	emit_at(event.clientX);
}

function end_thumb_pointer(event: PointerEvent) {
	if (!dragging.value) return;
	dragging.value = false;
	try {
		(event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
	} catch {
		/* already released */
	}
}

function on_keydown(event: KeyboardEvent) {
	let delta = 0;
	if (event.key === 'ArrowRight' || event.key === 'ArrowUp') delta = props.step;
	if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') delta = -props.step;
	if (!delta) return;
	event.preventDefault();
	emit('update:modelValue', snap(props.modelValue + delta));
}
</script>

<template>
	<div class="ReadingAaSlider" :class="[`variant-${variant}`]">
		<span v-if="variant === 'fontSize'" class="end-mark end-mark--a end-mark--small" aria-hidden="true">A</span>
		<span v-else-if="variant === 'fontWeight'" class="end-mark end-mark--a end-mark--light" aria-hidden="true">A</span>
		<span v-else-if="variant === 'lineHeight'" class="end-mark end-mark--lines end-mark--tight" aria-hidden="true">
			<i></i><i></i><i></i>
		</span>

		<div ref="track_ref" class="track-shell" :style="{ '--thumb-size': thumb_size_css }">
			<div class="track">
				<div class="track-fill" :style="{ width: track_fill_width }"></div>
			</div>
			<div
				class="thumb"
				:class="{ 'is-dragging': dragging }"
				:style="{ left: thumb_left }"
				role="slider"
				tabindex="0"
				:aria-label="ariaLabel"
				:aria-valuemin="min"
				:aria-valuemax="max"
				:aria-valuenow="modelValue"
				@pointerdown="on_thumb_pointer_down"
				@pointermove="on_thumb_pointer_move"
				@pointerup="end_thumb_pointer"
				@pointercancel="end_thumb_pointer"
				@keydown="on_keydown"
			>
				<span class="thumb-label">{{ thumb_label }}</span>
			</div>
		</div>

		<span v-if="variant === 'fontSize'" class="end-mark end-mark--a end-mark--large" aria-hidden="true">A</span>
		<span v-else-if="variant === 'fontWeight'" class="end-mark end-mark--a end-mark--bold" aria-hidden="true">A</span>
		<span v-else-if="variant === 'lineHeight'" class="end-mark end-mark--lines end-mark--loose" aria-hidden="true">
			<i></i><i></i><i></i>
		</span>
	</div>
</template>

<style scoped lang="scss">
.ReadingAaSlider {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 2px 0;
	user-select: none;
	-webkit-tap-highlight-color: transparent;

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
	pointer-events: none;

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
	--thumb-size: 44px;
	position: relative;
	flex: 1;
	min-width: 0;
	height: var(--thumb-size);
	display: flex;
	align-items: center;
	pointer-events: none;
	-webkit-tap-highlight-color: transparent;
}

.track {
	position: absolute;
	left: calc(var(--thumb-size) / 2);
	right: calc(var(--thumb-size) / 2);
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
	transition: width 0.06s linear;
}

.thumb {
	position: absolute;
	top: 50%;
	width: var(--thumb-size);
	height: var(--thumb-size);
	transform: translate(-50%, -50%);
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: var(--surface);
	border: 1px solid var(--border-color);
	box-shadow: var(--shadow-sm, 0 1px 4px rgba(0, 0, 0, 0.12));
	pointer-events: auto;
	touch-action: none;
	cursor: grab;
	outline: none;
	-webkit-tap-highlight-color: transparent;
	transition:
		left 0.06s linear,
		box-shadow 0.12s var(--ease);

	&.is-dragging {
		transition: left 0s;
		cursor: grabbing;
	}

	&:focus-visible {
		box-shadow:
			var(--shadow-sm, 0 1px 4px rgba(0, 0, 0, 0.12)),
			0 0 0 2px var(--accent-strong, var(--accent));
	}

	.thumb-label {
		font-size: 13px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		color: var(--text-color);
		line-height: 1;
		pointer-events: none;
	}
}
</style>
