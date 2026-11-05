import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { afterEach, expect, it, vi } from "vitest";
import SMarquee from "./SMarquee.vue";

afterEach(() => vi.unstubAllGlobals());

/**
 * 创建包含完整字段的尺寸通知
 * @param target - 尺寸变化的元素
 * @param width - 布局后的内容宽度
 * @returns 浏览器尺寸通知
 */
const entry = (target: Element, width: number): ResizeObserverEntry => ({
  target,
  contentRect: new DOMRect(0, 0, width, 20),
  borderBoxSize: [],
  contentBoxSize: [],
  devicePixelContentBoxSize: [],
});

it("文本与容器尺寸变化后更新滚动，修改速度无需同步测量布局", async () => {
  let resize!: ResizeObserverCallback;
  const disconnect = vi.fn();
  const observe = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      /**
       * 保存尺寸通知回调以模拟浏览器布局完成
       * @param callback - 尺寸变化回调
       */
      constructor(callback: ResizeObserverCallback) {
        resize = callback;
      }
      observe = observe;
      disconnect = disconnect;
    },
  );
  const wrapper = mount(SMarquee, { slots: { default: "歌曲名称" } });
  const container = wrapper.element;
  const text = wrapper.get("span").element;
  const scrollWidth = vi.spyOn(text, "scrollWidth", "get");
  const clientWidth = vi.spyOn(container, "clientWidth", "get");
  expect(observe).toHaveBeenCalledWith(container);
  expect(observe).toHaveBeenCalledWith(text);
  resize([entry(container, 100), entry(text, 180)], {} as ResizeObserver);
  await nextTick();
  expect(wrapper.find(".s-marquee-scrolling").exists()).toBe(true);
  expect(wrapper.attributes("style")).toContain("--marquee-duration: 6s");
  await wrapper.setProps({ speed: 60 });
  expect(wrapper.attributes("style")).toContain("--marquee-duration: 3s");
  resize([entry(text, 80)], {} as ResizeObserver);
  await nextTick();
  expect(wrapper.find(".s-marquee-scrolling").exists()).toBe(false);
  expect(wrapper.find('[aria-hidden="true"]').exists()).toBe(false);
  expect(scrollWidth).not.toHaveBeenCalled();
  expect(clientWidth).not.toHaveBeenCalled();
  wrapper.unmount();
  expect(disconnect).toHaveBeenCalledOnce();
});
