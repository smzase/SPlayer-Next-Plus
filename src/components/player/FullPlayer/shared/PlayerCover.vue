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

/** 加载中的歌曲使用队列当前项作为封面兜底 */
const displayTrack = computed(() => media.track ?? status.currentTrack);

const coverSrc = computed(() =>
  hdCache.value && hdCache.value.id === displayTrack.value?.id
    ? hdCache.value.data
    : displayTrack.value?.coverOriginal || displayTrack.value?.cover,
);

watchEffect(async () => {
  const id = displayTrack.value?.id;
  if (!status.isPlayerExpanded || status.trackLoading || !id) return;
  if (displayTrack.value?.source !== "local" || hdCache.value?.id === id) return;
  const r = await window.api.player.getCoverRaw();
  if (displayTrack.value?.id !== id || !r.success || !r.data) return;
  hdCache.value = { id, data: r.data };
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
    <Transition
      :duration="500"
      enter-active-class="z-1 transition-opacity duration-500 ease-linear"
      enter-from-class="opacity-0"
    >
      <DetailCover
        :key="displayTrack?.id"
        :src="coverSrc"
        :fallback="displayTrack?.cover"
        class="absolute! inset-0 size-full"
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
