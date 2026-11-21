<script setup lang="ts">
export interface SMarqueeProps {
  /** 滚动速度（px/s） */
  speed?: number;
  /** 开始滚动前的延迟（ms） */
  delay?: number;
  /** 两段文本之间的间距（px） */
  gap?: number;
  /** 收缩适应内容 */
  fit?: boolean;
  /** 是否在超出滚动时启用边缘渐变遮罩 */
  mask?: boolean;
  /** 渐变遮罩宽度（px） */
  maskWidth?: number;
}

const props = withDefaults(defineProps<SMarqueeProps>(), {
  speed: 30,
  delay: 2000,
  gap: 50,
  fit: false,
  mask: true,
  maskWidth: 8,
});

const containerRef = ref<HTMLElement>();
const textRef = ref<HTMLElement>();
const textWidth = ref(0);
const containerWidth = ref(0);
const isOverflowing = computed(() => textWidth.value > containerWidth.value);
const animDuration = computed(() => `${textWidth.value / props.speed}s`);

let resizeObserver: ResizeObserver | null = null;

/**
 * 使用浏览器完成布局后的尺寸，避免组件更新时同步读取宽度触发整页重排
 * @param entries - 容器与原始文本的尺寸变化
 */
const check = (entries: ResizeObserverEntry[]): void => {
  for (const entry of entries) {
    if (entry.target === containerRef.value) containerWidth.value = entry.contentRect.width;
    if (entry.target === textRef.value) textWidth.value = entry.contentRect.width;
  }
};

onMounted(() => {
  resizeObserver = new ResizeObserver(check);
  if (containerRef.value) resizeObserver.observe(containerRef.value);
  if (textRef.value) resizeObserver.observe(textRef.value);
});

onUnmounted(() => {
  resizeObserver?.disconnect();
});
</script>

<template>
  <div
    ref="containerRef"
    class="overflow-x-clip overflow-y-visible"
    :class="[fit ? 'max-w-full' : 'w-full', isOverflowing && mask && 's-marquee-mask']"
    :style="{
      '--marquee-duration': animDuration,
      '--marquee-delay': `${delay}ms`,
      '--marquee-gap': `${gap}px`,
      '--marquee-mask-width': `${maskWidth}px`,
    }"
  >
    <div
      class="inline-flex whitespace-nowrap min-w-full"
      :class="isOverflowing && 's-marquee-scrolling'"
    >
      <span ref="textRef" class="inline-flex items-center whitespace-nowrap shrink-0">
        <slot />
      </span>
      <span
        v-if="isOverflowing"
        class="inline-flex items-center whitespace-nowrap shrink-0 pl-[var(--marquee-gap,50px)]"
        aria-hidden="true"
      >
        <slot />
      </span>
    </div>
  </div>
</template>

<style scoped>
.s-marquee-scrolling {
  will-change: transform;
  animation: s-marquee-scroll var(--marquee-duration, 10s) linear var(--marquee-delay, 2s) infinite;
}
@keyframes s-marquee-scroll {
  0% {
    transform: translateX(0);
  }
  100% {
    transform: translateX(calc(-50% - var(--marquee-gap, 50px) / 2));
  }
}

.s-marquee-mask {
  mask-image: linear-gradient(
    to right,
    black 0%,
    black calc(100% - var(--marquee-mask-width, 8px)),
    transparent 100%
  );
  -webkit-mask-image: linear-gradient(
    to right,
    black 0%,
    black calc(100% - var(--marquee-mask-width, 8px)),
    transparent 100%
  );
  animation: s-marquee-mask-fade var(--marquee-duration, 10s) linear var(--marquee-delay, 2s)
    infinite;
}

@keyframes s-marquee-mask-fade {
  0%,
  100% {
    mask-image: linear-gradient(
      to right,
      transparent 0%,
      black var(--marquee-mask-width, 8px),
      black calc(100% - var(--marquee-mask-width, 8px)),
      transparent 100%
    );
    -webkit-mask-image: linear-gradient(
      to right,
      transparent 0%,
      black var(--marquee-mask-width, 8px),
      black calc(100% - var(--marquee-mask-width, 8px)),
      transparent 100%
    );
  }
}
</style>
