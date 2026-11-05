<script lang="ts">
const hdCache = shallowRef<{ id: string; data: string } | null>(null);
</script>

<script setup lang="ts">
import { useMediaStore } from "@/stores/media";
import type { PlayerLayout } from "@/types/settings";
import { useSettingsStore } from "@/stores/settings";
import { useStatusStore } from "@/stores/status";
import { playerLayoutTransitionActive } from "@/services/playerTransition";

const props = defineProps<{ layout: PlayerLayout }>();
const settings = useSettingsStore();
const media = useMediaStore();
const status = useStatusStore();
const coverVisible = computed(() => status.isPlayerExpanded && props.layout !== "fullLyric");

/** 加载中的歌曲使用队列当前项作为封面兜底 */
const displayTrack = computed(() => media.track ?? status.currentTrack);

const coverSrc = computed(() =>
  displayTrack.value?.source === "local" && hdCache.value?.id === displayTrack.value.id
    ? hdCache.value.data
    : displayTrack.value?.coverOriginal || displayTrack.value?.cover,
);

watchEffect(async () => {
  const id = displayTrack.value?.id;
  if (!coverVisible.value || status.trackLoading || !id) return;
  if (displayTrack.value?.source !== "local" || hdCache.value?.id === id) return;
  const r = await window.api.player.getCoverRaw();
  if (
    displayTrack.value?.source !== "local" ||
    displayTrack.value.id !== id ||
    !r.success ||
    !r.data
  )
    return;
  hdCache.value = { id, data: r.data };
});

let layerId = 0;

/** 创建封面图层，以递增标识丢弃迟到的解码结果 */
const createLayer = () => ({
  id: ++layerId,
  src: coverSrc.value,
  fallback: displayTrack.value?.cover,
});

const layers = shallowRef([createLayer()]);

// 新图解码后才淡入，淡入结束前底层旧图保持不动，最多两层
watch([coverSrc, () => displayTrack.value?.cover], async () => {
  const layer = createLayer();
  const decodes = [layer.src, layer.fallback].filter(Boolean).map((src) => {
    const image = new Image();
    image.src = src!;
    return image.decode();
  });
  await Promise.any(decodes).catch(() => {});
  if (layer.id === layerId) layers.value = [layers.value[0], layer];
});

const motion = shallowRef<{ key: string; src: string } | null>(null);
const motionReady = ref(false);
const videoRef = ref<HTMLVideoElement>();
const motionKey = computed(() =>
  JSON.stringify([
    settings.player.motionCoverSource,
    displayTrack.value?.source,
    displayTrack.value?.serverId,
    displayTrack.value?.serverRevision,
    displayTrack.value?.id,
  ]),
);
let motionRequest = 0;

watch(
  () =>
    [
      coverVisible.value && !status.trackLoading,
      settings.player.motionCoverSource,
      motionKey.value,
    ] as const,
  async ([active, source, key]) => {
    const request = ++motionRequest;
    if (motion.value && motion.value.key !== key) {
      motion.value = null;
      motionReady.value = false;
    }
    if (!active || source === "off" || !displayTrack.value || motion.value) return;
    const src = await window.api.motionCover.resolve(toRaw(displayTrack.value), source);
    if (src && request === motionRequest && motionKey.value === key) {
      motion.value = { key, src };
    }
  },
  { immediate: true },
);

const visibility = useDocumentVisibility();

// 跟随播放暂停，窗口隐藏时停止解码
watch(
  [videoRef, () => status.isPlaying, visibility, coverVisible],
  ([video, playing, visible, shown]) => {
    if (!video) {
      motionReady.value = false;
      return;
    }
    if (playing && shown && visible === "visible") video.play().catch(() => {});
    else video.pause();
  },
);

/**
 * 移除后立即释放解码器与缓冲，不等 GC
 * @param el - 离场的视频元素
 */
const releaseVideo = (el: Element): void => {
  const video = el as HTMLVideoElement;
  video.pause();
  video.removeAttribute("src");
  video.load();
};

onBeforeUnmount(() => {
  motionRequest++;
  if (videoRef.value) releaseVideo(videoRef.value);
});
</script>

<template>
  <!-- 同一封面随宿主移动，保留解码结果并按目标布局调整外观 -->
  <div
    data-player-cover="full"
    class="relative size-full overflow-hidden shrink-0"
    :class="[
      {
        paused: !status.isPlaying,
        'motion-reduced': settings.reducedMotion || playerLayoutTransitionActive,
      },
      props.layout === 'classic'
        ? 'classic-cover'
        : props.layout === 'apple'
          ? 'apple-cover'
          : 'full-cover',
    ]"
  >
    <!-- 切歌交叉淡入 -->
    <TransitionGroup
      :css="!settings.reducedMotion"
      enter-active-class="transition-opacity duration-500 ease-linear"
      enter-from-class="opacity-0"
      @after-enter="layers = layers.slice(-1)"
    >
      <DetailCover
        v-for="layer in layers"
        :key="layer.id"
        :src="layer.src"
        :fallback="layer.fallback"
        class="absolute! inset-0 size-full"
      />
    </TransitionGroup>
    <!-- 动态封面 -->
    <Transition
      leave-active-class="transition-opacity duration-500"
      leave-to-class="opacity-0"
      @after-leave="releaseVideo"
    >
      <video
        v-if="motion && coverVisible"
        ref="videoRef"
        :key="motion.src"
        :src="motion.src"
        muted
        loop
        playsinline
        class="absolute inset-0 z-2 size-full object-cover transition-opacity duration-500"
        :class="motionReady ? 'opacity-100' : 'opacity-0'"
        @loadeddata="motionReady = true"
      />
    </Transition>
  </div>
</template>

<style scoped>
.classic-cover {
  border-radius: 32px;
  box-shadow: 0 0 20px 10px rgba(0, 0, 0, 0.1);
  transform: scale(1);
  transition: transform 500ms cubic-bezier(0.34, 1.56, 0.64, 1);
}
.classic-cover.paused {
  transform: scale(0.9);
}
.full-cover {
  mask-image: linear-gradient(
    to right,
    rgba(0, 0, 0, 1) 0%,
    rgba(0, 0, 0, 0.98) 10%,
    rgba(0, 0, 0, 0.92) 22%,
    rgba(0, 0, 0, 0.82) 32%,
    rgba(0, 0, 0, 0.68) 42%,
    rgba(0, 0, 0, 0.52) 52%,
    rgba(0, 0, 0, 0.36) 62%,
    rgba(0, 0, 0, 0.22) 72%,
    rgba(0, 0, 0, 0.1) 82%,
    rgba(0, 0, 0, 0.03) 92%,
    rgba(0, 0, 0, 0) 100%
  );
}

.apple-cover {
  width: 100%;
  height: 100%;
  border-radius: max(2%, 0.7vh);
  filter: drop-shadow(0 1em 1.2em rgba(0, 0, 0, 0.19));
  transform: scale(1);
  transition:
    filter 0.5s ease,
    transform 0.5s cubic-bezier(0.3, 0.2, 0.2, 1.4);
}
.apple-cover.paused {
  filter: drop-shadow(0 0.8em 0.8em rgba(0, 0, 0, 0.19));
  transform: scale(0.75);
  transition:
    filter 0.5s ease,
    transform 0.6s cubic-bezier(0.4, 0.2, 0.1, 1);
}

.motion-reduced {
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  .classic-cover,
  .apple-cover {
    transition: none;
  }
}
</style>
