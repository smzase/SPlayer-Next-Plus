<script setup lang="ts">
import type { Artist } from "@shared/types/player";
import { useSettingsStore } from "@/stores/settings";
import { useFullPlayer } from "../../context";
import AppleSlider from "./AppleSlider.vue";
import IconSpAmRepeat from "~icons/sp/am-repeat";
import { useStatusStore } from "@/stores/status";
import { useMediaStore } from "@/stores/media";
import { useFavorite } from "@/composables/useFavorite";
import { useTimeFormat } from "@/composables/useTimeFormat";
import { useProgressLyric } from "@/composables/useProgressLyric";
import * as player from "@/core/player";
import { volumeGainToPosition, volumePositionToGain } from "@/utils/volume";
import { getValidArtists } from "@shared/utils/track";
import { getQualityLabel, isLosslessQuality } from "@/utils/quality";
import { usePlaylistPicker } from "@/composables/usePlaylistPicker";
import { useDownload } from "@/composables/useDownload";
import { useTrackMenu } from "@/composables/useTrackMenu";
import {
  canNavigateToResource,
  navigateToResource,
  type ResourceNavigationTarget,
} from "@/utils/navigate";
import { setPlayerExpanded } from "@/services/playerTransition";

const { t } = useI18n();
const status = useStatusStore();
const settings = useSettingsStore();
const { contentActive } = useFullPlayer();
const volumeControl = ref<HTMLElement>();
const controls = ref<HTMLElement>();
const media = useMediaStore();
const fav = useFavorite();
const { isPlaying, isLoading, position, duration, repeatMode, shuffleMode, heartMode, fmMode } =
  storeToRefs(status);
const { timeDisplay, toggleTimeFormat } = useTimeFormat();
const { snapToNearestLyric } = useProgressLyric();

/** 加载中的歌曲使用队列当前项兜底 */
const displayTrack = computed(() => media.track ?? status.currentTrack);
const hasTrack = computed(() => !!displayTrack.value);

const artists = computed(() => getValidArtists(displayTrack.value?.artists));

/**
 * 生成歌手详情页跳转目标
 * @param artist - 当前歌曲的歌手
 * @returns 携带服务器身份的详情页目标
 */
const artistTarget = (artist: Artist): ResourceNavigationTarget => ({
  type: "artist",
  source: displayTrack.value?.source,
  serverId: displayTrack.value?.serverId,
  id: artist.id,
  name: artist.name,
});

/**
 * 跳转歌手详情页并收起全屏播放器
 * @param artist - 当前歌曲的歌手
 */
const goToArtist = (artist: Artist): void => {
  if (navigateToResource(artistTarget(artist))) setPlayerExpanded(false);
};

const quality = computed(() => media.detail?.quality ?? displayTrack.value?.quality);

const volumePosition = computed(() => volumeGainToPosition(status.volume));

/**
 * 松手后提交拖动位置，并沿用歌词吸附设置
 * @param value - 目标播放时间（毫秒）
 */
const onSeekDragEnd = (value: number): void => {
  player.seek(snapToNearestLyric(value));
};

const {
  open: pickerOpen,
  tracks: pickerTracks,
  mode: pickerMode,
  openPicker,
} = usePlaylistPicker();

const { enqueue: enqueueDownload } = useDownload();
const { items: menuItems, handleSelect: onMenuSelect } = useTrackMenu(toRef(media, "track"), {
  hidePlayActions: true,
  onAddToPlaylist: (track) => openPicker([track]),
  onDownload: (track, quality) => void enqueueDownload(track, { quality }),
});
/**
 * 使用官方分段缩放和逐段延迟表现音量触底、触顶
 * @param edge - 到达的音量边界
 */
const bounceSpeaker = (edge: "min" | "max"): void => {
  if (settings.reducedMotion || !contentActive.value) return;
  const paths = volumeControl.value?.querySelectorAll<SVGPathElement>(
    `[data-speaker="${edge}"] path`,
  );
  paths?.forEach((path, index) => {
    path.getAnimations().forEach((animation) => animation.cancel());
    path.animate([{ scale: 1 }, { scale: 1.2 }, { scale: 0.85 }, { scale: 1 }], {
      duration: 600,
      delay: index * 50,
      easing: "ease-in-out",
    });
  });
};

/**
 * 为播放控制保留官方点击回弹
 * @param event - 控制区点击事件
 */
const bounceButton = (event: MouseEvent): void => {
  const button = (event.target as Element).closest<HTMLButtonElement>(".apple-media-button");
  if (!button || button.disabled || settings.reducedMotion) return;
  const icon = button.firstElementChild!;
  icon.getAnimations().forEach((animation) => animation.cancel());
  icon.animate(
    [
      { scale: 1, offset: 0 },
      { scale: 0.85, offset: 0.2 },
      { scale: 1.1, offset: 0.5 },
      { scale: 1, offset: 1 },
    ],
    {
      duration: 700,
      easing: "ease-in-out",
    },
  );
};

watch(contentActive, (active) => {
  if (!active)
    controls.value?.getAnimations({ subtree: true }).forEach((animation) => animation.cancel());
});
</script>

<template>
  <div ref="controls" class="apple-controls text-[max(2vh,1em)]" @click.capture="bounceButton">
    <!-- 标题与歌手 -->
    <div data-player-layout="metadata" class="flex items-center gap-3 leading-[1.25em]">
      <div class="flex-1 min-w-0">
        <SMarquee
          data-player-control="title"
          data-player-control-kind="text"
          fit
          class="max-w-full font-medium tracking-[0.4px] text-cover/90"
        >
          {{ displayTrack?.title }}
          <IconSpExplicit
            v-if="displayTrack?.explicit && !settings.preset.hideExplicitTag"
            :aria-label="t('songList.explicitTagLabel')"
            class="shrink-0 ml-1 size-[0.85em] translate-y-[0.05em] text-cover/70"
          />
        </SMarquee>
        <div
          data-player-control="artists"
          data-player-control-kind="text"
          class="truncate tracking-[0.4px] text-cover/45"
        >
          <template v-if="artists.length">
            <template v-for="(artist, index) in artists" :key="`${artist.id ?? ''}-${index}`">
              <span
                :class="
                  canNavigateToResource(artistTarget(artist))
                    ? 'cursor-pointer transition-colors hover:text-cover/80'
                    : ''
                "
                @click="goToArtist(artist)"
              >
                {{ artist.name }}
              </span>
              <template v-if="index < artists.length - 1">{{ ", " }}</template>
            </template>
          </template>
          <template v-else>{{ t("playlist.unknownArtist") }}</template>
        </div>
      </div>
      <SButton
        v-if="displayTrack?.source !== 'plugin'"
        data-player-control="favorite"
        type="cover"
        variant="secondary"
        circle
        :size="32"
        :disabled="!hasTrack || !fav.isSupported(displayTrack)"
        @click="fav.toggle(displayTrack)"
      >
        <template #icon>
          <SIconSwap :active="fav.isLiked(displayTrack)">
            <template #on><IconSpAmStarFilled /></template>
            <template #off><IconSpAmStar /></template>
          </SIconSwap>
        </template>
      </SButton>
      <SDropdownMenu
        v-if="media.track"
        :items="menuItems"
        cover
        side="top"
        align="end"
        @select="onMenuSelect"
      >
        <template #trigger>
          <SButton
            data-player-control="track-menu"
            type="cover"
            variant="secondary"
            circle
            :size="32"
          >
            <template #icon><IconLucideEllipsis /></template>
          </SButton>
        </template>
      </SDropdownMenu>
    </div>
    <!-- 进度与音质 -->
    <div>
      <AppleSlider
        control="progress"
        :model-value="position"
        :min="0"
        :max="duration"
        :label="t('player.progress')"
        :playing="isPlaying && !isLoading"
        @commit="onSeekDragEnd"
      />
      <div
        class="mt-1 h-[1.5em] grid grid-cols-[1fr_auto_1fr] items-center text-[max(1.2vh,0.8em)] font-medium tabular-nums"
      >
        <span class="text-cover/50 cursor-pointer select-none" @click="toggleTimeFormat">
          <span
            data-player-control="time-elapsed"
            data-player-control-kind="text"
            class="inline-block"
          >
            {{ timeDisplay[0] }}
          </span>
        </span>
        <span
          v-if="quality || status.transitioning"
          data-player-control="audio-info"
          data-player-control-kind="text"
          class="inline-grid place-items-center overflow-hidden px-1.5 py-0.5 rounded-[4px] text-[max(1.5vh,13px)] leading-none text-cover/80 transition-colors duration-200"
          :class="status.transitioning ? 'cursor-default' : 'cursor-pointer bg-cover/15'"
          @click="!status.transitioning && (status.audioInfoOpen = true)"
        >
          <span
            class="[grid-area:1/1] flex items-center gap-1 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none"
            :class="status.transitioning ? 'opacity-0 -translate-y-1' : 'opacity-100 translate-y-0'"
            :aria-hidden="status.transitioning"
          >
            <template v-if="quality">
              <IconSpLossless v-if="isLosslessQuality(quality)" class="text-[1.2em]" />
              {{ getQualityLabel(quality) }}
            </template>
          </span>
          <Transition
            enter-active-class="transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none"
            leave-active-class="transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none"
            enter-from-class="opacity-0 translate-y-1"
            leave-to-class="opacity-0 translate-y-1"
          >
            <span
              v-if="status.transitioning"
              class="apple-transition-shine [grid-area:1/1] whitespace-nowrap"
              role="status"
            >
              {{
                status.transitionMode === "automix"
                  ? t("player.automixing")
                  : t("player.transitioning")
              }}
            </span>
          </Transition>
        </span>
        <span v-else />
        <span class="text-right text-cover/50 cursor-pointer select-none" @click="toggleTimeFormat">
          <span
            data-player-control="time-duration"
            data-player-control-kind="text"
            class="inline-block"
          >
            {{ timeDisplay[1] }}
          </span>
        </span>
      </div>
    </div>
    <!-- 播放控制 -->
    <div class="flex items-center justify-between text-cover">
      <button
        data-player-control="shuffle"
        type="button"
        class="apple-media-button"
        @click="
          fmMode
            ? player.dislikeFmTrack()
            : heartMode
              ? player.exitHeartMode()
              : player.toggleShuffleMode()
        "
      >
        <IconLucideHeartOff v-if="fmMode" class="size-[clamp(18px,2.4vh,30px)]" />
        <IconSpHeartMode v-else-if="heartMode" class="size-[clamp(18px,2.4vh,30px)]" />
        <IconSpAmShuffleActive
          v-else-if="shuffleMode === 'on'"
          class="size-[clamp(26px,4vh,48px)]"
        />
        <IconSpAmShuffle v-else class="size-[clamp(26px,4vh,48px)]" />
      </button>
      <button
        data-player-control="previous"
        type="button"
        class="apple-media-button"
        :disabled="!hasTrack || fmMode"
        :aria-label="t('player.prev')"
        @click="player.prevTrack()"
      >
        <IconSpAmRewind class="size-[clamp(40px,6.4vh,80px)]" />
      </button>
      <button
        data-player-control="play"
        type="button"
        class="apple-media-button"
        :disabled="!hasTrack && !isLoading"
        @click="player.togglePlay()"
      >
        <SLoading v-if="isLoading" class="size-[clamp(28px,4.4vh,56px)]" />
        <SIconSwap v-else :active="isPlaying" class="size-[clamp(28px,4.4vh,56px)]">
          <template #on><IconSpAmPause /></template>
          <template #off><IconSpAmPlay /></template>
        </SIconSwap>
      </button>
      <button
        data-player-control="next"
        type="button"
        class="apple-media-button"
        :disabled="!hasTrack"
        :aria-label="t('player.next')"
        @click="player.nextTrack()"
      >
        <IconSpAmForward class="size-[clamp(40px,6.4vh,80px)]" />
      </button>
      <button
        data-player-control="repeat"
        type="button"
        class="apple-media-button"
        :disabled="fmMode"
        @click="player.cycleRepeatMode()"
      >
        <IconLucideInfinity v-if="fmMode" class="size-[clamp(18px,2.4vh,30px)]" />
        <IconSpAmRepeatOne v-else-if="repeatMode === 'one'" class="size-[clamp(26px,4vh,48px)]" />
        <IconSpAmRepeatActive
          v-else-if="repeatMode === 'list'"
          class="size-[clamp(26px,4vh,48px)]"
        />
        <IconSpAmRepeat v-else class="size-[clamp(26px,4vh,48px)]" />
      </button>
    </div>
    <!-- 音量 -->
    <div ref="volumeControl" class="apple-volume">
      <AppleSlider
        control="volume-track"
        :model-value="volumePosition"
        :min="0"
        :max="1"
        :label="t('player.volume')"
        change-on-drag
        @change="player.setVolume(volumePositionToGain($event))"
        @boundary="bounceSpeaker"
      >
        <template #before>
          <span data-player-control="volume-min" class="speaker-min">
            <IconSpAmSpeaker data-speaker="min" class="size-full" />
          </span>
        </template>
        <template #after>
          <span data-player-control="volume" class="speaker-max">
            <IconSpAmSpeakerMax data-speaker="max" class="size-full" />
          </span>
        </template>
      </AppleSlider>
    </div>
  </div>
  <PlaylistPickerDialog v-model:open="pickerOpen" :mode="pickerMode" :tracks="pickerTracks" />
</template>

<style scoped>
.apple-controls {
  /* 优先使用系统界面字体，避免中等字重首次排版时遍历长字体栈 */
  font-family: var(--user-font, system-ui), var(--app-font);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  height: 100%;
  min-height: 0;
  gap: 0.5em;
}
.apple-media-button {
  position: relative;
  display: flex;
  justify-content: center;
  align-items: center;
  width: 18%;
  aspect-ratio: 1;
  border-radius: 50%;
  border: none;
  padding: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  transition: background 0.3s;
}
.apple-media-button:hover {
  background: rgb(var(--s-cover) / 0.13);
}
.apple-media-button:disabled {
  cursor: default;
  opacity: 0.3;
}
.apple-media-button:focus-visible {
  outline: 2px solid rgb(var(--s-cover) / 0.6);
}
.apple-volume {
  margin-left: -12px;
  margin-right: -8px;
}
.speaker-min {
  flex-shrink: 0;
  width: 32px;
  height: 40px;
  opacity: 0.5;
}
.speaker-max {
  flex-shrink: 0;
  width: 43px;
  height: 40px;
  opacity: 0.5;
}
.apple-volume :deep(path) {
  transform-origin: center;
  transform-box: fill-box;
}
@media (min-height: 1000px) {
  .apple-controls {
    padding-top: 2vh;
    padding-bottom: 1vh;
  }
}

.apple-transition-shine {
  color: transparent;
  background: linear-gradient(
    100deg,
    rgb(var(--s-cover) / 0.6) 40%,
    rgb(var(--s-cover)) 50%,
    rgb(var(--s-cover) / 0.6) 60%
  );
  background-size: 200% 100%;
  background-clip: text;
  animation: apple-transition-shine 1.4s linear infinite;

  @media (prefers-reduced-motion: reduce) {
    animation: none;
    background: none;
    color: rgb(var(--s-cover));
  }
}

@keyframes apple-transition-shine {
  from {
    background-position: 100% center;
  }
  to {
    background-position: -100% center;
  }
}
</style>
