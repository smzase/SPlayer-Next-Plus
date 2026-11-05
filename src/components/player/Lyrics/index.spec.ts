import { mount, flushPromises } from "@vue/test-utils";
import { reactive } from "vue";
import { describe, expect, it, vi } from "vitest";
import type { LyricLine } from "lyric-kit";
import Lyrics from "./index.vue";

const settings = reactive({ lyricEngine: "physics", lyric: {} });
const disposed = vi.fn();
vi.mock("@/stores/settings", () => ({ useSettingsStore: () => settings }));
vi.mock("./DefaultLyrics.vue", async () => {
  const { defineComponent, h, onUnmounted } = await import("vue");
  return {
    __esModule: true,
    default: defineComponent({
      name: "DefaultLyrics",
      setup(_, { expose }) {
        onUnmounted(() => disposed("physics"));
        expose({ setCurrentTime: vi.fn(), freeze: vi.fn(), resume: vi.fn() });
        return () => h("div", { class: "physics-engine" });
      },
    }),
  };
});
vi.mock("./AMLLLyrics.vue", async () => {
  const { defineComponent, h, onUnmounted } = await import("vue");
  return {
    __esModule: true,
    default: defineComponent({
      name: "AMLLLyrics",
      setup(_, { expose }) {
        onUnmounted(() => disposed("amll"));
        expose({ setCurrentTime: vi.fn(), freeze: vi.fn(), resume: vi.fn() });
        return () => h("div", { class: "amll-engine" });
      },
    }),
  };
});

describe("当前歌词的引擎复用", () => {
  it("往返布局复用已有引擎，歌词更新和卸载时释放缓存", async () => {
    settings.lyricEngine = "physics";
    disposed.mockClear();
    const wrapper = mount(Lyrics, { props: { lyricLines: [] as LyricLine[] } });
    await flushPromises();
    const physics = wrapper.get(".physics-engine").element;
    settings.lyricEngine = "amll";
    await flushPromises();
    const amll = wrapper.get(".amll-engine").element;
    expect(wrapper.find(".physics-engine").exists()).toBe(false);
    for (let i = 0; i < 3; i++) {
      settings.lyricEngine = "physics";
      await flushPromises();
      expect(wrapper.get(".physics-engine").element).toBe(physics);
      settings.lyricEngine = "amll";
      await flushPromises();
      expect(wrapper.get(".amll-engine").element).toBe(amll);
    }
    expect(disposed).not.toHaveBeenCalled();
    await wrapper.setProps({ lyricLines: [] });
    await flushPromises();
    expect(disposed.mock.calls).toEqual([["physics"], ["amll"]]);
    expect(wrapper.get(".amll-engine").element).not.toBe(amll);
    wrapper.unmount();
    expect(disposed).toHaveBeenCalledTimes(3);
  });
});
