import { flushPromises, mount } from "@vue/test-utils";
import { defineComponent, h, onMounted, reactive, ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Track } from "@shared/types/player";
import { fullPlayerContextKey } from "../context";
import PlayerCover from "./PlayerCover.vue";

const media = reactive<{ track: Track }>({
  track: { id: "same", source: "netease", title: "歌曲", artists: [], duration: 1000 },
});
const settings = reactive({ reducedMotion: true, player: { motionCoverSource: "auto" } });
const status = reactive({ isPlayerExpanded: true, trackLoading: false, isPlaying: true });
const visibility = ref("visible");
const focused = ref(true);
vi.mock("@/stores/media", () => ({ useMediaStore: () => media }));
vi.mock("@/stores/settings", () => ({ useSettingsStore: () => settings }));
vi.mock("@/stores/status", () => ({ useStatusStore: () => status }));
vi.mock("@/services/playerTransition", () => ({ playerLayoutTransitionActive: ref(false) }));
vi.mock("@vueuse/core", async (original) => ({
  ...(await original<typeof import("@vueuse/core")>()),
  useDocumentVisibility: () => visibility,
  useWindowFocus: () => focused,
}));

afterEach(() => vi.restoreAllMocks());

describe("跨布局动态封面生命周期", () => {
  it("保留可见布局的视频，纯歌词与隐藏窗口停止播放，迟到的旧来源不能覆盖新曲", async () => {
    let finishOld!: (src: string) => void;
    const resolve = vi
      .fn()
      .mockReturnValueOnce(
        new Promise<string>((done) => {
          finishOld = done;
        }),
      )
      .mockResolvedValue("motion-cover://new.mp4");
    // @ts-expect-error 仅提供本组件需要的 IPC
    window.api = { motionCover: { resolve } };
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const load = vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
    const wrapper = mount(PlayerCover, {
      props: { layout: "classic" },
      global: {
        provide: { [fullPlayerContextKey]: { playerVisible: ref(true) } },
        stubs: {
          DetailCover: defineComponent({
            emits: ["ready"],
            setup: (_, { emit }) => {
              const image = ref<HTMLImageElement>();
              onMounted(() => emit("ready", image.value));
              return () => h("img", { ref: image });
            },
          }),
        },
      },
    });
    await flushPromises();
    media.track = { ...media.track, source: "streaming", serverId: "server", serverRevision: 1 };
    await flushPromises();
    finishOld("motion-cover://old.mp4");
    await flushPromises();
    await wrapper.get("video").trigger("loadeddata");
    const video = wrapper.get("video").element;
    expect(video.getAttribute("src")).toBe("motion-cover://new.mp4");
    expect(play).toHaveBeenCalled();
    await wrapper.setProps({ layout: "apple" });
    expect(wrapper.get("video").element).toBe(video);
    focused.value = false;
    await flushPromises();
    expect(pause).toHaveBeenCalled();
    focused.value = true;
    await flushPromises();
    play.mockClear();
    pause.mockClear();
    visibility.value = "hidden";
    await flushPromises();
    expect(pause).toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();
    visibility.value = "visible";
    await flushPromises();
    expect(play).toHaveBeenCalled();
    await wrapper.setProps({ layout: "fullLyric" });
    await flushPromises();
    await vi.waitFor(() => expect(video.hasAttribute("src")).toBe(false));
    expect(load).toHaveBeenCalled();
    await wrapper.setProps({ layout: "fullCover" });
    await flushPromises();
    const restored = wrapper.get("video").element;
    expect(restored.getAttribute("src")).toBe("motion-cover://new.mp4");
    expect(resolve).toHaveBeenCalledTimes(2);
    wrapper.unmount();
    expect(restored.hasAttribute("src")).toBe(false);
  });
});
