<script setup lang="ts">
import { useStatusStore } from "@/stores/status";
import { useMediaStore } from "@/stores/media";
import { setPlayerExpanded } from "@/services/playerTransition";
import { useFullPlayer } from "../../context";
import { useSettingsStore } from "@/stores/settings";
import AppleControlThumb from "./AppleControlThumb.vue";

const { t } = useI18n();
const status = useStatusStore();
const settings = useSettingsStore();
const media = useMediaStore();
const { showLyric } = storeToRefs(status);
const { onBarEnter, onBarLeave } = useFullPlayer();

const hasLyric = computed(() => media.parsedLyric.length > 0 || media.lyricLoading);

/** 不看队列时信息列是否居中 */
const centeredWithoutQueue = computed(() => !showLyric.value || !hasLyric.value);

/** 歌词隐藏或无歌词时，信息列平移到屏幕中央 */
const infoCentered = computed(() => !status.fullQueueOpen && centeredWithoutQueue.value);

const lyricVisible = computed(() => showLyric.value && hasLyric.value && !status.fullQueueOpen);

/** 切换歌词面板，队列打开时先返回歌词 */
const toggleLyric = (): void => {
  if (status.fullQueueOpen) {
    status.fullQueueOpen = false;
    showLyric.value = true;
  } else {
    showLyric.value = !showLyric.value;
  }
};
</script>

<template>
  <div
    class="apple-layout"
    :class="{ 'info-centered': infoCentered, 'motion-reduced': settings.reducedMotion }"
  >
    <AppleControlThumb
      class="thumb"
      @mouseenter="onBarEnter"
      @mouseleave="onBarLeave"
      @collapse="setPlayerExpanded(false)"
    />
    <div class="cover" @mouseenter="onBarEnter" @mouseleave="onBarLeave">
      <div id="player-cover-apple" class="size-full" />
    </div>
    <div class="controls" @mouseenter="onBarEnter" @mouseleave="onBarLeave"><AppleControls /></div>
    <!-- 右侧歌词 -->
    <div
      class="lyric group flex flex-col"
      :class="lyricVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'"
    >
      <div id="player-lyric-apple" class="flex min-h-0 flex-1 flex-col" />
      <LyricActions />
    </div>
    <!-- 播放队列 -->
    <div
      class="queue pl-4 py-6 flex items-center"
      :class="status.fullQueueOpen ? '' : 'pointer-events-none'"
    >
      <!-- 封面需移开时延后淡入 -->
      <Transition
        :enter-active-class="`transition-opacity duration-500 ${centeredWithoutQueue ? 'delay-250' : ''}`"
        enter-from-class="opacity-0"
        leave-active-class="transition-opacity duration-500"
        leave-to-class="opacity-0"
      >
        <div v-if="status.fullQueueOpen" class="w-full h-full">
          <QueuePanel @close="status.fullQueueOpen = false" />
        </div>
      </Transition>
    </div>
    <!-- 右下角开关 -->
    <div
      data-player-layout="bottom-bar"
      class="bottom-controls z-10"
      @mouseenter="onBarEnter"
      @mouseleave="onBarLeave"
    >
      <SButton
        v-if="settings.system.system.vocalSeparationEnabled"
        data-player-control="vocal-balance"
        type="cover"
        variant="text"
        circle
        size="large"
        class="opacity-45 hover:opacity-80"
        :aria-label="t('settings.section.vocalBalance')"
        :title="t('settings.section.vocalBalance')"
        @click="status.vocalBalanceOpen = true"
      >
        <IconLucideMic class="size-6" />
      </SButton>
      <SButton
        data-player-control="lyric-toggle"
        type="cover"
        variant="text"
        size="auto"
        class="opacity-45 hover:opacity-80"
        :aria-label="t('player.lyric')"
        :disabled="!hasLyric"
        @click="toggleLyric"
      >
        <IconSpAmLyricsActive v-if="lyricVisible" class="size-9" />
        <IconSpAmLyrics v-else class="size-9" />
      </SButton>
      <!-- FM 模式下无播放列表，隐藏此按钮 -->
      <SButton
        v-if="!status.fmMode"
        data-player-control="queue"
        type="cover"
        variant="text"
        size="auto"
        class="opacity-45 hover:opacity-80"
        @click="status.fullQueueOpen = !status.fullQueueOpen"
      >
        <IconSpAmPlaylistActive v-if="status.fullQueueOpen" class="size-9" />
        <IconSpAmPlaylist v-else class="size-9" />
      </SButton>
    </div>
  </div>
</template>

<style scoped>
.thumb {
  grid-column: info-side;
  grid-row: thumb;

  justify-self: center;
  margin: 2vh;

  position: relative;
}

.cover {
  aspect-ratio: 1 / 1;
  grid-column: info-side;
  grid-row: cover;
  align-self: center;
  justify-self: center;
  width: var(--horizontal-layout-max-width);
  height: var(--horizontal-layout-max-width);

  position: relative;
}

.controls {
  grid-column: info-side;
  grid-row: music-info;

  justify-self: center;

  min-width: 0;
  min-height: 0;
  width: var(--horizontal-layout-max-width);

  display: flex;
  flex-direction: column;
  justify-content: space-between;

  position: relative;
  /* 与标准底栏保持相同层级，保证双向移动都在歌词上方 */
  z-index: 10;

  margin-top: calc(-8px + 1.75em);
}

.lyric {
  /* 工具栏与右侧留白共用悬停区域，绝对定位不能越出歌词容器 */
  position: relative;
  box-sizing: border-box;
  grid-column: player-side / -1;
  grid-row: 2 / 5;
  width: 100%;
  height: 100%;
  transition: opacity 0.5s 0.25s cubic-bezier(0.5, 0, 0.5, 1);
  padding-right: 15%;

  @media screen and (max-width: 1600px), (max-height: 1000px) {
    padding-right: 8%;
  }
}

.bottom-controls {
  grid-column: 1 / 4;
  grid-row: buttom-controls;

  display: flex;
  flex-direction: row-reverse;
  gap: 4em;
  padding-right: 4em;
  padding-left: 4em;

  @media screen and (max-width: 1600px), (max-height: 1000px) {
    gap: 2em;
    padding-right: 2em;
    padding-left: 2em;
  }
}

.apple-layout {
  width: 100%;
  height: 100%;

  position: absolute;
  inset: 0;
  display: grid;
  grid-template-rows:
    [drag-area] minmax(30px, 0.45fr)
    [thumb] auto [cover] auto [music-info] 3fr [buttom-controls] 0fr 0.3fr;
  /* 歌词过渡的临时宽度不能反向挤压封面与控件所在列 */
  grid-template-columns:
    [info-side] minmax(0, 0.45fr) [player-side] minmax(0, 0.55fr)
    [side-controls] 0fr;
  gap: 8px;
  transition: all 0.5s ease-in-out;
  left: 0%;

  --hide-lyric-left: 61.111111%;

  .thumb,
  .cover,
  .controls {
    transition: left 0.5s cubic-bezier(0.5, 0, 0.5, 1);
    left: 0%;
  }

  &.info-centered {
    .lyric {
      transition:
        opacity 0.25s cubic-bezier(0.5, 0, 0.5, 1),
        transform 0.5s cubic-bezier(0.5, 0, 0.5, 1);
      opacity: 0;
      pointer-events: none;
    }

    .thumb,
    .cover,
    .controls {
      left: var(--hide-lyric-left);
    }
  }

  --horizontal-layout-max-width: min(50vh, 38vw);

  @media screen and (max-height: 1000px) {
    --horizontal-layout-max-width: min(45vh, 38vw);
  }

  @media screen and (max-height: 768px) {
    font-size: 0.8em;
    gap: 2px;
    grid-template-rows:
      [drag-area] minmax(30px, 0.45fr)
      [thumb] auto [cover] auto [music-info] 3fr [buttom-controls] 0fr 0.2fr;
  }
}

.queue {
  grid-column: player-side;
  grid-row: 2 / 5;
  min-height: 0;
}
.motion-reduced :deep(*) {
  transition: none !important;
  animation: none !important;
}
@media (prefers-reduced-motion: reduce) {
  .apple-layout,
  .apple-layout .thumb,
  .apple-layout .cover,
  .apple-layout .controls,
  .lyric,
  .queue {
    transition: none;
  }
}
</style>
