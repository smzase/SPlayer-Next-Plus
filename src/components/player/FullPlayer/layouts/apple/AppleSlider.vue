<script setup lang="ts">
import { useSettingsStore } from "@/stores/settings";
import { useFullPlayer } from "../../context";

// 移植 AMLL react-full/BouncingSlider 的尺寸、弹簧参数与边界阻尼
const props = withDefaults(
  defineProps<{
    modelValue: number;
    min?: number;
    max: number;
    label: string;
    changeOnDrag?: boolean;
    playing?: boolean;
    /** 滑轨在播放器布局间的匹配标识 */
    control?: string;
  }>(),
  { min: 0, changeOnDrag: false, playing: false },
);
const emit = defineEmits<{
  change: [value: number];
  commit: [value: number];
  boundary: [edge: "min" | "max"];
}>();
const settings = useSettingsStore();
const { contentActive } = useFullPlayer();
const track = ref<HTMLElement>();
const value = ref(props.modelValue);
const dragging = ref(false);
const hovering = ref(false);
const bounce = ref(0);
const inset = ref(6);
const progress = computed(() =>
  props.max > props.min
    ? Math.max(0, Math.min(1, (value.value - props.min) / (props.max - props.min)))
    : 0,
);
let rect: DOMRect | null = null;
let bounceTarget = 0;
let bounceVelocity = 0;
let insetVelocity = 0;
let expandStarted = 0;
let expandFrom = 6;
let frame = 0;
let lastTime = 0;
let pointer: number | null = null;
let captured: HTMLElement | null = null;

/** 停止隐藏或已收敛滑条的动画帧 */
const stop = (): void => {
  cancelAnimationFrame(frame);
  frame = 0;
  lastTime = 0;
};

/**
 * 按官方弹簧参数推进回弹，仅播放或交互期间运行
 * @param now - 当前动画帧时间
 */
const tick = (now: number): void => {
  frame = 0;
  if (!contentActive.value) return;
  const elapsed = lastTime ? Math.min(now - lastTime, 32) : 16;
  lastTime = now;
  const dt = elapsed / 1000;
  const insetTarget = dragging.value || hovering.value ? 0 : 6;
  bounceVelocity += ((bounceTarget - bounce.value) * 300 - bounceVelocity * 12) * dt;
  bounce.value += bounceVelocity * dt;
  if (insetTarget === 0) {
    const fraction = Math.min(1, (now - expandStarted) / 280);
    inset.value = expandFrom * (1 - fraction) ** 3;
    insetVelocity = 0;
  } else {
    insetVelocity += ((insetTarget - inset.value) * 200 - insetVelocity * 12) * dt;
    inset.value += insetVelocity * dt;
  }
  if (settings.reducedMotion) {
    bounce.value = bounceTarget;
    inset.value = insetTarget;
    bounceVelocity = insetVelocity = 0;
  }
  if (props.playing && !dragging.value) value.value = Math.min(props.max, value.value + elapsed);
  const moving =
    Math.abs(bounceTarget - bounce.value) +
      Math.abs(bounceVelocity) +
      Math.abs(insetTarget - inset.value) +
      Math.abs(insetVelocity) >
    0.01;
  if (moving || props.playing) frame = requestAnimationFrame(tick);
  else {
    bounce.value = bounceTarget;
    inset.value = insetTarget;
    lastTime = 0;
  }
};

/** 在可见状态下启动有限的交互动画 */
const animate = (): void => {
  if (!frame && contentActive.value) frame = requestAnimationFrame(tick);
};

/**
 * 设置拖动值并在首次抵达边界时触发图标动画
 * @param next - 已限制到有效范围的值
 */
const updateValue = (next: number): void => {
  if (next !== value.value) {
    if (next === props.min) emit("boundary", "min");
    if (next === props.max) emit("boundary", "max");
  }
  value.value = next;
};

/**
 * 用拖动开始前的轨道位置计算进度，避免回弹位移反过来影响指针
 * @param event - 当前指针事件
 */
const move = (event: PointerEvent): void => {
  if (event.pointerId !== pointer || !rect?.width) return;
  const position = (event.clientX - rect.left) / rect.width;
  bounceTarget =
    position < 0
      ? Math.tanh(position * 2) * 12
      : position > 1
        ? Math.tanh((position - 1) * 2) * 12
        : 0;
  updateValue(props.min + Math.max(0, Math.min(1, position)) * (props.max - props.min));
  if (props.changeOnDrag) emit("change", value.value);
  animate();
};

/**
 * 捕获指针，使越界拖动及窗口外释放仍能正确收尾
 * @param event - 按下事件
 */
const start = (event: PointerEvent): void => {
  if (event.button !== 0 || props.max <= props.min || pointer !== null) return;
  rect = track.value!.getBoundingClientRect();
  pointer = event.pointerId;
  captured = event.currentTarget as HTMLElement;
  captured.setPointerCapture(pointer);
  dragging.value = true;
  move(event);
};

/**
 * 结束拖动并释放捕获，取消手势时恢复实际播放值
 * @param commit - 是否提交本次拖动
 */
const finish = (commit: boolean): void => {
  if (pointer === null) return;
  const id = pointer;
  pointer = null;
  dragging.value = false;
  rect = null;
  if (captured?.hasPointerCapture(id)) captured.releasePointerCapture(id);
  captured = null;
  bounceTarget = 0;
  if (commit) {
    emit("change", value.value);
    emit("commit", value.value);
  } else value.value = props.modelValue;
  animate();
};

/**
 * 支持键盘微调和直接跳到两端
 * @param event - 键盘事件
 */
const keydown = (event: KeyboardEvent): void => {
  const step = (props.max - props.min) / 100;
  const next =
    event.key === "Home"
      ? props.min
      : event.key === "End"
        ? props.max
        : ["ArrowRight", "ArrowUp"].includes(event.key)
          ? value.value + step
          : ["ArrowLeft", "ArrowDown"].includes(event.key)
            ? value.value - step
            : null;
  if (next === null) return;
  event.preventDefault();
  updateValue(Math.max(props.min, Math.min(props.max, next)));
  emit("change", value.value);
  emit("commit", value.value);
};

watch(
  () => props.modelValue,
  (next) => {
    if (!dragging.value) value.value = next;
  },
);
watch([hovering, dragging], () => {
  expandStarted = performance.now();
  expandFrom = inset.value;
  animate();
});
watch(() => props.playing, animate);
watch(
  contentActive,
  (active) => {
    if (active) animate();
    else {
      finish(false);
      stop();
      bounce.value = bounceTarget = bounceVelocity = insetVelocity = 0;
      inset.value = 6;
      hovering.value = false;
    }
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  finish(false);
  stop();
});
</script>

<template>
  <div
    class="apple-slider"
    :style="{ transform: `translateX(${bounce}px)` }"
    role="slider"
    tabindex="0"
    :aria-label="label"
    :aria-valuemin="min"
    :aria-valuemax="max"
    :aria-valuenow="Math.round(value * 100) / 100"
    :aria-disabled="max <= min"
    @pointerenter="hovering = true"
    @pointerleave="hovering = false"
    @pointerdown.prevent="start"
    @pointermove="move"
    @pointerup="finish(true)"
    @pointercancel="finish(false)"
    @lostpointercapture="finish(false)"
    @keydown="keydown"
  >
    <slot name="before" />
    <div
      ref="track"
      :data-player-control="control"
      class="apple-slider-track"
      :style="{ clipPath: `inset(${inset}px 0px round 100px)` }"
    >
      <div class="apple-slider-fill" :style="{ transform: `scaleX(${progress})` }" />
    </div>
    <slot name="after" />
  </div>
</template>

<style scoped>
.apple-slider {
  touch-action: none;
  cursor: pointer;
  display: flex;
  align-items: center;
  min-height: 24px;
  outline: none;
}
.apple-slider:focus-visible {
  border-radius: 8px;
  outline: 2px solid rgb(var(--s-cover) / 0.6);
  outline-offset: 4px;
}
.apple-slider-track {
  flex: 1;
  min-width: 0;
  height: 20px;
  background: rgb(var(--s-cover) / 0.15);
}
.apple-slider-fill {
  width: 100%;
  height: 100%;
  background: rgb(var(--s-cover));
  opacity: 0.4;
  transform-origin: left center;
}
</style>
