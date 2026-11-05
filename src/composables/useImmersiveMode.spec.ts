import { mount } from "@vue/test-utils";
import { defineComponent, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useImmersiveMode } from "./useImmersiveMode";

vi.mock("@/stores/settings", () => ({
  useSettingsStore: () => ({ player: { autoImmersive: true } }),
}));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("播放器控件自动隐藏", () => {
  it("布局菜单及切换期间持续显示，离开弹层后重新计算闲置时间", () => {
    const keepVisible = ref(false);
    let mode!: ReturnType<typeof useImmersiveMode>;
    const wrapper = mount(
      defineComponent({
        setup() {
          mode = useImmersiveMode(ref(true), keepVisible);
          return () => null;
        },
      }),
    );
    mode.onBarEnter();
    keepVisible.value = true;
    mode.onBarLeave();
    mode.onPlayerMouseLeave();
    vi.advanceTimersByTime(4000);
    expect(mode.immersive.value).toBe(false);
    keepVisible.value = false;
    expect(mode.immersive.value).toBe(false);
    vi.advanceTimersByTime(2999);
    expect(mode.immersive.value).toBe(false);
    vi.advanceTimersByTime(1);
    expect(mode.immersive.value).toBe(true);
    wrapper.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("隐藏中开始切换会立即恢复，结束后正常响应鼠标离开", () => {
    const keepVisible = ref(false);
    let mode!: ReturnType<typeof useImmersiveMode>;
    const wrapper = mount(
      defineComponent({
        setup() {
          mode = useImmersiveMode(ref(true), keepVisible);
          return () => null;
        },
      }),
    );
    mode.onPlayerMouseLeave();
    expect(mode.immersive.value).toBe(true);
    keepVisible.value = true;
    expect(mode.immersive.value).toBe(false);
    mode.onPlayerMouseLeave();
    expect(mode.immersive.value).toBe(false);
    keepVisible.value = false;
    mode.onPlayerMouseLeave();
    expect(mode.immersive.value).toBe(true);
    wrapper.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
