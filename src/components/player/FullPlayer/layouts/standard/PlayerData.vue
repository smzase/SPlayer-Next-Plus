<script setup lang="ts">
import type { Artist } from "@shared/types/player";
import { useMediaStore } from "@/stores/media";
import { useStatusStore } from "@/stores/status";
import { useSettingsStore } from "@/stores/settings";
import { getQualityLabel, getQualityLevel } from "@/utils/quality";
import {
  canNavigateToResource,
  navigateToResource,
  type ResourceNavigationTarget,
} from "@/utils/navigate";
import { getValidArtists } from "@shared/utils/track";
import IconLucidePodcast from "~icons/lucide/podcast";
import { setPlayerExpanded, playerLayoutTransitionActive } from "@/services/playerTransition";

const { t } = useI18n();

const props = withDefaults(
  defineProps<{
    /** 对齐方式 */
    align?: "center" | "left" | "right";
    /** 简单模式 */
    simple?: boolean;
  }>(),
  {
    align: "center",
    simple: false,
  },
);

const media = useMediaStore();
const status = useStatusStore();
const settings = useSettingsStore();

/** 加载中的歌曲 */
const displayTrack = computed(() => media.track ?? status.currentTrack);
const artists = computed(() => getValidArtists(displayTrack.value?.artists));
const isPodcastVoice = computed(
  () =>
    displayTrack.value?.source === "netease" &&
    (!!displayTrack.value.extId || displayTrack.value.playbackSource?.type === "radio"),
);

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
 * 判断歌手是否具有可跳转的详情页
 * @param artist - 当前歌曲的歌手
 * @returns 是否支持跳转
 */
const isArtistLinkable = (artist: Artist): boolean => canNavigateToResource(artistTarget(artist));

/** 当前专辑详情页跳转目标 */
const albumTarget = computed<ResourceNavigationTarget | null>(() => {
  const track = displayTrack.value;
  if (!track?.album?.name) return null;
  if (isPodcastVoice.value) {
    return {
      type: "radio",
      source: "netease",
      id: media.playbackContext?.originId ?? track.playbackSource?.id ?? track.album.id,
      name: track.album.name,
    };
  }
  return {
    type: "album",
    source: track.source,
    serverId: track.serverId,
    id: track.album.id,
    name: track.album.name,
  };
});

/** 专辑是否可跳转 */
const isAlbumLinkable = computed(() =>
  albumTarget.value ? canNavigateToResource(albumTarget.value) : false,
);

/**
 * 跳转详情页并收起全屏播放器
 * @param target - 详情页目标
 */
const goToResource = (target: ResourceNavigationTarget | null): void => {
  if (target && navigateToResource(target)) setPlayerExpanded(false);
};

/** 来源标签 */
const sourceLabel = computed(() => {
  if (displayTrack.value?.cloud) return "CLOUD";
  const source = displayTrack.value?.source;
  if (!source) return "LOCAL";
  if (source === "local") return "LOCAL";
  if (source === "streaming") return "STREAMING";
  return source.toUpperCase();
});

/** 音质等级标签 */
const quality = computed(() => media.detail?.quality ?? displayTrack.value?.quality);
const qualityLabel = computed(() => getQualityLabel(quality.value));

/** 是否为无损级别（显示图标） */
const showLosslessIcon = computed(() => {
  const level = getQualityLevel(quality.value);
  return level === "hi-res" || level === "lossless";
});

/** 专辑文本 */
const albumText = computed(() => displayTrack.value?.album?.name ?? "");

/** 当前实际加载歌曲的播放来源 */
const playbackSource = computed(() => media.playbackContext);
const playbackSourceTarget = computed<ResourceNavigationTarget | null>(() => {
  const context = playbackSource.value;
  const name = context?.originName?.trim();
  if (!context || !name || context.originType === "track") return null;
  if (context.originType === "page") {
    return { type: "page", id: context.originId, name };
  }
  if (!context.provider) return null;
  return {
    type: context.originType,
    source: context.provider,
    serverId: displayTrack.value?.serverId,
    id: context.originId,
    name,
  };
});
const playbackSourceText = computed(() => playbackSourceTarget.value?.name ?? "");
const isPlaybackSourceLinkable = computed(() =>
  playbackSourceTarget.value ? canNavigateToResource(playbackSourceTarget.value) : false,
);

const alignItems = computed(() => {
  if (props.align === "left") return "items-start";
  if (props.align === "right") return "items-end";
  return "items-center";
});
</script>

<template>
  <div
    v-if="displayTrack"
    class="player-data w-full flex flex-col gap-[0.5em] px-2"
    style="font-size: clamp(12px, calc(14 / 1080 * 100vh), 16px)"
    :class="[
      alignItems,
      playerLayoutTransitionActive ? 'overflow-visible' : 'overflow-x-clip overflow-y-visible',
    ]"
  >
    <!-- 标题 -->
    <SMarquee
      data-player-control="title"
      data-player-control-kind="text"
      fit
      class="max-w-full text-[2em] font-semibold leading-tight"
    >
      {{ displayTrack.title }}
      <IconSpExplicit
        v-if="displayTrack.explicit && !settings.preset.hideExplicitTag"
        :aria-label="t('songList.explicitTagLabel')"
        class="shrink-0 ml-1.5 size-[0.75em] translate-y-[0.04em] text-cover/75"
      />
    </SMarquee>
    <!-- 副标题/注释 -->
    <div
      v-if="!simple && displayTrack.comment"
      data-player-control="subtitle"
      data-player-control-kind="text"
      class="max-w-full text-[1.4em] text-cover/40 truncate"
    >
      {{ displayTrack.comment }}
    </div>
    <!-- 元信息标签行 -->
    <div class="flex items-center gap-1.5 text-[1em] my-1 text-cover/60">
      <span
        data-player-control="source"
        data-player-control-kind="text"
        class="inline-flex items-center justify-center leading-none px-1.5 py-1.2 rounded-md border border-solid border-cover/30"
      >
        {{ sourceLabel }}
      </span>
      <span
        data-player-control="audio-info"
        data-player-control-kind="text"
        class="inline-flex items-center gap-1 leading-none px-1.5 py-1.2 rounded-md border border-solid border-cover/30 cursor-pointer transition-colors hover:border-cover/60"
        @click="status.audioInfoOpen = true"
      >
        <IconSpLossless v-if="showLosslessIcon" class="text-[1.4em] -my-[0.4em]" />
        {{ qualityLabel }}
      </span>
      <div data-player-control="lyric-source"><LyricSourceSelect /></div>
    </div>
    <!-- 歌手 -->
    <div class="max-w-full flex items-center gap-1.5 text-[1.2em] text-cover/60">
      <span data-player-control="artist-icon" class="shrink-0 translate-y-px text-cover/40">
        <IconLucideMic />
      </span>
      <span data-player-control="artists" data-player-control-kind="text" class="truncate">
        <template v-if="artists.length">
          <template v-for="(artist, index) in artists" :key="`${artist.id ?? ''}-${index}`">
            <span
              :class="
                isArtistLinkable(artist) ? 'cursor-pointer transition-colors hover:text-cover' : ''
              "
              @click="goToResource(artistTarget(artist))"
            >
              {{ artist.name }}
            </span>
            <span v-if="index < artists.length - 1" class="mx-0.5 opacity-50">/</span>
          </template>
        </template>
        <span v-else class="opacity-50">{{ t("playlist.unknownArtist") }}</span>
      </span>
    </div>
    <!-- 专辑 -->
    <div
      v-if="albumText"
      data-player-control="album"
      data-player-control-kind="text"
      class="max-w-full flex items-center gap-1.5 text-[1.2em] text-cover/60"
    >
      <IconLucidePodcast v-if="isPodcastVoice" class="shrink-0 translate-y-px text-cover/40" />
      <IconLucideDisc3 v-else class="shrink-0 translate-y-px text-cover/40" />
      <span
        class="truncate"
        :class="isAlbumLinkable ? 'cursor-pointer transition-colors hover:text-cover' : ''"
        @click="goToResource(albumTarget)"
      >
        {{ albumText }}
      </span>
    </div>
    <!-- 播放来源 -->
    <div
      v-if="!simple && settings.player.showPlaybackSource && playbackSourceText"
      data-player-control="playback-source"
      data-player-control-kind="text"
      class="max-w-full flex items-center gap-1.5 text-[1.2em] text-cover/60"
    >
      <IconLucideLink2 class="shrink-0 translate-y-px text-cover/40" />
      <span
        class="truncate"
        :class="isPlaybackSourceLinkable ? 'cursor-pointer transition-colors hover:text-cover' : ''"
        @click="goToResource(playbackSourceTarget)"
      >
        {{ playbackSourceText }}
      </span>
    </div>
  </div>
</template>

<style scoped>
.player-data {
  /* 与 AM 控件共用系统字体，避免字号与字重插值时反复遍历中文回退字体 */
  font-family: var(--user-font, system-ui), var(--app-font);
}
</style>
