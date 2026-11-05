import { mount, flushPromises } from "@vue/test-utils";
import { reactive, ref, nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import FullPlayer from "./index.vue";
import PlayerLyric from "./shared/PlayerLyric.vue";

const settings = reactive({
  player: { layout: "classic", enableSpectrum: false },
  lyric: {
    engine: "amll",
    lyricBlendMode: "screen",
    adaptiveFontSize: false,
    fontSize: 48,
    translationFontSizeFollowMain: true,
    fontWeight: 700,
  },
});
const status = reactive({
  isPlayerExpanded: ref(true),
  isPlaying: ref(false),
  showLyric: true,
  fullQueueOpen: false,
  lyricOffsetMs: 0,
});
const freeze = vi.fn();
const resume = vi.fn();
const mounted = vi.fn();
const disposed = vi.fn();
vi.mock("@/stores/settings", () => ({ useSettingsStore: () => settings }));
vi.mock("@/stores/status", () => ({ useStatusStore: () => status }));
vi.mock("@/stores/media", () => ({
  useMediaStore: () => ({ parsedLyric: [{}], lyricLoading: false }),
}));
vi.mock("@/services/playback", () => ({ getCurrentTime: () => 1000 }));
vi.mock("@/core/player", () => ({ isSeeking: () => false }));
vi.mock("@/composables/usePlaybackTime", () => ({
  usePlaybackTime: () => ({ start: vi.fn(), stop: vi.fn() }),
}));
vi.mock("@/composables/useImmersiveMode", async () => {
  const { ref } = await import("vue");
  return { useImmersiveMode: () => ({ immersive: ref(false) }) };
});
vi.mock("@/services/playerTransition", async () => {
  const { ref } = await import("vue");
  return {
    playerTransitionActive: ref(false),
    playerLayoutTransitionActive: ref(false),
    cancelPlayerLayoutTransition: vi.fn(),
    switchPlayerLayout: (update: () => void) => update(),
  };
});
vi.mock("./layouts/standard/ClassicLayout.vue", () => ({
  default: {
    template: '<div><div id="player-lyric-classic" /><div id="player-cover-classic" /></div>',
  },
}));
vi.mock("./layouts/standard/FullCoverLayout.vue", () => ({
  default: {
    template: '<div><div id="player-lyric-fullCover" /><div id="player-cover-fullCover" /></div>',
  },
}));
vi.mock("./layouts/standard/FullLyricLayout.vue", () => ({
  default: { template: '<div id="player-lyric-fullLyric" />' },
}));
vi.mock("./layouts/apple/AppleLayout.vue", () => ({
  default: {
    template: '<div><div id="player-lyric-apple" /><div id="player-cover-apple" /></div>',
  },
}));
vi.mock("@/components/player/Lyrics/index.vue", async () => {
  const { defineComponent, h, onMounted, onUnmounted } = await import("vue");
  return {
    default: defineComponent({
      setup(_, { expose }) {
        onMounted(mounted);
        onUnmounted(disposed);
        expose({ freeze, resume, setCurrentTime: vi.fn() });
        return () => h("div", { class: "test-lyric-engine" });
      },
    }),
  };
});

afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("布局间复用歌词", () => {
  it("四种布局共用一个引擎且持续更新，隐藏和卸载时释放", async () => {
    vi.stubGlobal(
      "requestIdleCallback",
      vi.fn(() => 1),
    );
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    const wrapper = mount(FullPlayer, {
      attachTo: document.body,
      global: {
        stubs: {
          PlayerBackground: true,
          BottomSpectrum: true,
          PlayerData: true,
          PlayerCover: { template: '<div data-player-cover="full"><img src="cover.jpg" /></div>' },
          PlayerTopBar: true,
          PlayerBottomBar: true,
        },
      },
    });
    await flushPromises();
    wrapper.getComponent({ name: "Transition" }).vm.$emit("after-enter");
    await flushPromises();
    const engine = document.querySelector(".test-lyric-engine");
    expect(engine).not.toBeNull();
    const coverImage = document.querySelector('[data-player-cover="full"] img');
    const topBar = wrapper.getComponent({ name: "PlayerTopBar" }).vm.$;
    const instance = wrapper.getComponent(PlayerLyric).vm.$;
    for (const layout of ["fullCover", "fullLyric", "apple", "classic"]) {
      freeze.mockClear();
      settings.player.layout = layout;
      await flushPromises();
      expect(document.querySelector(`#player-lyric-${layout} .test-lyric-engine`)).toBe(engine);
      expect(wrapper.getComponent(PlayerLyric).vm.$).toBe(instance);
      expect(freeze).not.toHaveBeenCalled();
      expect(document.querySelector("#player-cover-" + layout + " img")).toBe(coverImage);
      expect(wrapper.getComponent({ name: "PlayerTopBar" }).vm.$).toBe(topBar);
    }
    expect(mounted).toHaveBeenCalledOnce();
    expect(disposed).not.toHaveBeenCalled();
    settings.lyric.lyricBlendMode = "normal";
    await nextTick();
    expect(document.querySelector(".lyric-area.lyric-shadow")).not.toBeNull();
    settings.lyric.lyricBlendMode = "plus-lighter";
    await nextTick();
    expect(document.querySelector(".lyric-area.lyric-shadow")).toBeNull();
    expect((document.querySelector(".lyric-area") as HTMLElement).style.mixBlendMode).toBe(
      "plus-lighter",
    );
    status.isPlayerExpanded = false;
    await nextTick();
    expect(freeze).toHaveBeenCalled();
    wrapper.unmount();
    expect(disposed).toHaveBeenCalledOnce();
  });
});
