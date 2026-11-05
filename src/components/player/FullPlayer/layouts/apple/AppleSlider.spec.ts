import { mount } from "@vue/test-utils";
import { nextTick, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fullPlayerContextKey } from "../../context";
import AppleSlider from "./AppleSlider.vue";

vi.mock("@/stores/settings", () => ({ useSettingsStore: () => ({ reducedMotion: false }) }));
const active = ref(true);
const frames = new Map<number, FrameRequestCallback>();
let serial = 0;
let now = 0;
let wrapper: ReturnType<typeof mount<typeof AppleSlider>>;

/**
 * 推进交互动画并刷新 DOM
 * @param count - 推进帧数
 */
const advance = async (count: number): Promise<void> => {
  for (let i = 0; i < count; i++) {
    now += 16;
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach((callback) => callback(now));
  }
  await nextTick();
};

beforeEach(() => {
  active.value = true;
  now = performance.now();
  frames.clear();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.set(++serial, callback);
    return serial;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  wrapper = mount(AppleSlider, {
    props: { modelValue: 50, max: 100, label: "播放进度" },
    global: { provide: { [fullPlayerContextKey as symbol]: { contentActive: active } } },
  });
  const root = wrapper.element as HTMLElement;
  Object.assign(root, {
    setPointerCapture: vi.fn(),
    hasPointerCapture: () => true,
    releasePointerCapture: vi.fn(),
  });
  vi.spyOn(wrapper.get(".apple-slider-track").element, "getBoundingClientRect").mockReturnValue(
    new DOMRect(100, 0, 200, 20),
  );
});
afterEach(() => {
  wrapper.unmount();
  vi.unstubAllGlobals();
});

describe("AMLL 弹性滑条", () => {
  it("越界拖动限幅且只在松手提交，松手后回弹并停止动画", async () => {
    await wrapper.trigger("pointerdown", { button: 0, pointerId: 1, clientX: 200 });
    await wrapper.trigger("pointermove", { pointerId: 1, clientX: 450 });
    await advance(20);
    expect(wrapper.attributes("aria-valuenow")).toBe("100");
    expect(wrapper.emitted("commit")).toBeUndefined();
    expect(wrapper.emitted("boundary")).toEqual([["max"]]);
    expect(wrapper.attributes("style")).not.toContain("translateX(0px)");
    await wrapper.trigger("pointerup", { pointerId: 1 });
    expect(wrapper.emitted("commit")).toEqual([[100]]);
    await advance(180);
    expect(wrapper.attributes("style")).toContain("translateX(0px)");
    expect(frames.size).toBe(0);
  });

  it("音量拖动即时更新，隐藏时取消手势和动画且不额外提交", async () => {
    await wrapper.setProps({ changeOnDrag: true, playing: true });
    await wrapper.trigger("pointerdown", { button: 0, pointerId: 2, clientX: 200 });
    await wrapper.trigger("pointermove", { pointerId: 2, clientX: 0 });
    expect(wrapper.emitted("change")?.at(-1)).toEqual([0]);
    active.value = false;
    await nextTick();
    expect(frames.size).toBe(0);
    expect(wrapper.emitted("commit")).toBeUndefined();
    expect(wrapper.attributes("aria-valuenow")).toBe("50");
  });

  it("键盘可抵达两端并提交数值", async () => {
    await wrapper.trigger("keydown", { key: "Home" });
    await wrapper.trigger("keydown", { key: "End" });
    expect(wrapper.emitted("commit")).toEqual([[0], [100]]);
  });
});
