import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises } from "@vue/test-utils";
import {
  cancelPlayerLayoutTransition,
  playerLayoutTransitionActive,
  switchPlayerLayout,
} from "./playerTransition";

const state = vi.hoisted(() => ({
  settings: { reducedMotion: false, appearance: { seamlessTransition: false } },
  status: { isPlayerExpanded: true },
}));
vi.mock("@/stores/settings", () => ({ useSettingsStore: () => state.settings }));
vi.mock("@/stores/status", () => ({ useStatusStore: () => state.status }));
vi.mock("@/services/coverTransition", () => ({ coverTransitionActive: { value: false } }));
const animations: {
  finished: Promise<void>;
  finish: () => void;
  cancel: ReturnType<typeof vi.fn>;
}[] = [];
const animate = vi.fn<(frames: Keyframe[], options: KeyframeAnimationOptions) => Animation>(() => {
  const completed = Promise.withResolvers<void>();
  const animation = {
    finished: completed.promise,
    finish: completed.resolve,
    cancel: vi.fn(completed.resolve),
  };
  animations.push(animation);
  return animation as unknown as Animation;
});
const startSnapshot = vi.fn();
let element: HTMLElement;
let rect: DOMRect;

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "animate", { value: animate, configurable: true });
  vi.spyOn(Element.prototype, "checkVisibility").mockReturnValue(true);
  state.settings.reducedMotion = false;
  state.status.isPlayerExpanded = true;
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  Object.assign(document, { startViewTransition: startSnapshot });
  document.body.innerHTML =
    '<div class="player-panel"><div data-player-layout="lyric">持续播放的歌词</div></div>';
  element = document.querySelector('[data-player-layout="lyric"]')!;
  rect = new DOMRect(100, 50, 400, 600);
  vi.spyOn(element, "getBoundingClientRect").mockImplementation(() => rect);
  Object.defineProperty(element, "animate", { value: animate, configurable: true });
});
afterEach(async () => {
  cancelPlayerLayoutTransition();
  await flushPromises();
  animations.length = 0;
  document.body.innerHTML = "";
  delete (document as Partial<Document>).startViewTransition;
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
});

describe("播放器布局实时过渡", () => {
  it("播放按钮按功能匹配到原位置，文字调整字号而不拉伸或先消失", async () => {
    const panel = element.parentElement!;
    element.remove();
    panel.insertAdjacentHTML(
      "beforeend",
      '<button data-player-control="play">播放</button><span data-player-control="title" data-player-control-kind="text">歌曲</span>',
    );
    const button = panel.querySelector<HTMLElement>('[data-player-control="play"]')!;
    const title = panel.querySelector<HTMLElement>('[data-player-control="title"]')!;
    let buttonRect = new DOMRect(500, 800, 40, 40);
    let titleRect = new DOMRect(100, 600, 200, 30);
    button.style.opacity = title.style.opacity = "1";
    title.style.fontSize = "24px";
    vi.spyOn(button, "getBoundingClientRect").mockImplementation(() => buttonRect);
    vi.spyOn(title, "getBoundingClientRect").mockImplementation(() => titleRect);
    switchPlayerLayout(() => {
      buttonRect = new DOMRect(200, 500, 60, 60);
      titleRect = new DOMRect(100, 350, 200, 30);
      title.style.fontSize = "18px";
    });
    await flushPromises();
    expect(animate.mock.calls[0][0]).toEqual([
      { translate: "290px 290px", scale: `${40 / 60}`, opacity: "1" },
      { translate: "0px 0px", scale: "1", opacity: "1" },
    ]);
    expect(animate.mock.calls[1][0][0]).toMatchObject({
      translate: "0px 250px",
      fontSize: "24px",
      opacity: "1",
    });
    expect(animate.mock.calls[1][0].every((frame) => frame.scale === undefined)).toBe(true);
    expect(document.querySelector("[data-player-control-outgoing]")).toBeNull();
  });

  it.each([false, true])("自动隐藏不会丢失控件位置匹配，目标隐藏：%s", async (hiddenTarget) => {
    const panel = element.parentElement!;
    element.remove();
    const button = document.createElement("button");
    button.dataset.playerControl = "play";
    button.style.opacity = "1";
    panel.append(button);
    let hidden = !hiddenTarget;
    let box = new DOMRect(500, 800, 40, 40);
    vi.spyOn(button, "checkVisibility").mockImplementation(
      (options) => !options?.checkOpacity || !hidden,
    );
    vi.spyOn(button, "getBoundingClientRect").mockImplementation(() => box);
    switchPlayerLayout(() => {
      hidden = hiddenTarget;
      box = new DOMRect(200, 500, 60, 60);
    });
    await flushPromises();
    expect(animate).toHaveBeenCalledOnce();
    expect(animate.mock.calls[0][0][0]).toMatchObject({ translate: "290px 290px", opacity: "1" });
    expect(document.querySelector("[data-player-control-outgoing]")).toBeNull();
  });

  it("独有控件同时原位交接，退场副本不可交互且在动画结束后释放", async () => {
    const old = document.createElement("button");
    old.dataset.playerControl = "comments";
    old.style.opacity = "1";
    element.parentElement!.append(old);
    vi.spyOn(old, "getBoundingClientRect").mockReturnValue(new DOMRect(800, 800, 32, 32));
    const update = vi.fn(() => {
      old.remove();
      const incoming = document.createElement("div");
      incoming.dataset.playerControl = "track-menu";
      incoming.style.opacity = "1";
      element.parentElement!.append(incoming);
      vi.spyOn(incoming, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 700, 300, 20));
    });
    switchPlayerLayout(update);
    expect(update).toHaveBeenCalledOnce();
    await flushPromises();
    expect(animate.mock.calls[0][0]).toEqual([{ opacity: 0 }, { opacity: "1" }]);
    expect(animate.mock.calls[1][0]).toEqual([{ opacity: "1" }, { opacity: 0 }]);
    const ghost = document.querySelector<HTMLElement>("[data-player-control-outgoing]")!;
    expect(ghost.inert).toBe(true);
    expect(ghost.getAttribute("aria-hidden")).toBe("true");
    expect(ghost.style.pointerEvents).toBe("none");
    for (const animation of animations) animation.finish();
    await flushPromises();
    expect(ghost.isConnected).toBe(false);
    expect(playerLayoutTransitionActive.value).toBe(false);
  });

  it("隐藏页面立即释放尚未退场的控件副本", async () => {
    const old = document.createElement("button");
    old.dataset.playerControl = "comments";
    element.parentElement!.append(old);
    vi.spyOn(old, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 800, 32, 32));
    switchPlayerLayout(() => old.remove());
    await flushPromises();
    expect(document.querySelector("[data-player-control-outgoing]")).not.toBeNull();
    document.dispatchEvent(new Event("visibilitychange"));
    expect(document.querySelector("[data-player-control-outgoing]")).toBeNull();
    expect(animations[0].cancel).toHaveBeenCalledOnce();
  });

  it.each([false, true])(
    "收起按钮与 AM 把手双向衔接中心，不按长宽差异拉伸：%s",
    async (reverse) => {
      const panel = element.parentElement!;
      element.remove();
      const button = document.createElement("button");
      button.dataset.playerControl = "collapse";
      button.dataset.playerControlKind = "position";
      button.style.opacity = "1";
      panel.append(button);
      const start = new DOMRect(20, 800, 40, 40);
      const end = new DOMRect(280, 40, 50, 8);
      let box = reverse ? end : start;
      vi.spyOn(button, "getBoundingClientRect").mockImplementation(() => box);
      switchPlayerLayout(() => {
        box = reverse ? start : end;
      });
      await flushPromises();
      expect(animate).toHaveBeenCalledOnce();
      expect(animate.mock.calls[0][0][0]).toEqual({
        translate: reverse ? "265px -776px" : "-265px 776px",
        scale: "1",
        opacity: "1",
      });
      expect(animate.mock.calls[0][0][1]).toEqual({
        translate: "0px 0px",
        scale: "1",
        opacity: "1",
      });
    },
  );

  it("标准布局共用的底栏按钮位置未变时保持稳定，不凭空移动或淡出", async () => {
    const button = document.createElement("button");
    button.dataset.playerControl = "play";
    element.parentElement!.append(button);
    vi.spyOn(button, "getBoundingClientRect").mockReturnValue(new DOMRect(500, 800, 40, 40));
    switchPlayerLayout(() => {
      rect = new DOMRect(200, 100, 800, 300);
    });
    await flushPromises();
    expect(animate).toHaveBeenCalledOnce();
    expect(animate.mock.instances[0]).toBe(element);
    expect(document.querySelector("[data-player-control-outgoing]")).toBeNull();
  });
  it("默认关闭无缝过渡时仍插值实际元素，保留实时内容且不使用快照或透明度", async () => {
    switchPlayerLayout(() => {
      rect = new DOMRect(200, 100, 800, 300);
    });
    await flushPromises();
    expect(startSnapshot).not.toHaveBeenCalled();
    expect(animate).toHaveBeenCalledWith(
      [
        { translate: "-100px -50px", width: "400px", height: "600px", flex: "none" },
        { translate: "0px 0px", width: "800px", height: "300px", flex: "none" },
      ],
      { duration: 500, easing: "cubic-bezier(0.4, 0, 0.2, 1)" },
    );
    expect(playerLayoutTransitionActive.value).toBe(true);
    element.textContent = "下一句正在播放";
    expect(document.querySelector('[data-player-layout="lyric"]')).toBe(element);
    expect(element.textContent).toBe("下一句正在播放");
    animations[0].finish();
    await flushPromises();
    expect(playerLayoutTransitionActive.value).toBe(false);
  });

  it("控件始终可见且不做统一位移，封面以当前图像连续缩放", async () => {
    const control = document.createElement("button");
    control.dataset.playerLayout = "bottom-bar";
    control.style.opacity = "1";
    element.parentElement!.append(control);
    Object.defineProperty(control, "animate", { value: animate });
    const cover = document.createElement("div");
    cover.dataset.playerCover = "full";
    let coverRect = new DOMRect(50, 100, 300, 300);
    vi.spyOn(cover, "getBoundingClientRect").mockImplementation(() => coverRect);
    Object.defineProperty(cover, "animate", { value: animate });
    element.parentElement!.append(cover);
    const update = vi.fn(() => {
      coverRect = new DOMRect(150, 150, 400, 400);
      control.textContent = "新布局控件";
    });
    switchPlayerLayout(update);
    expect(update).toHaveBeenCalledOnce();
    await flushPromises();
    expect(animate).toHaveBeenCalledOnce();
    expect(animate.mock.calls[0][0]).toEqual([
      { translate: "-150px -100px", scale: "0.75 0.75", borderRadius: "" },
      { translate: "0px 0px", scale: "1 1", borderRadius: "" },
    ]);
    expect(control.style.opacity).toBe("1");
    expect(
      animate.mock.calls
        .flatMap(([frames]) => frames)
        .every((frame) => frame.opacity === undefined),
    ).toBe(true);
    animations[0].finish();
    await flushPromises();
    expect(playerLayoutTransitionActive.value).toBe(false);
  });

  it("快速连续选择只为最后一次更新建立动画", async () => {
    switchPlayerLayout(() => {
      rect = new DOMRect(200, 50, 500, 600);
    });
    switchPlayerLayout(() => {
      rect = new DOMRect(300, 50, 600, 600);
    });
    await flushPromises();
    expect(animate).toHaveBeenCalledOnce();
    expect(animate.mock.calls[0][0][0].translate).toBe("-100px 0px");
  });

  it("打断已有动画时从当前显示位置接续，旧动画结束不取消新动画", async () => {
    switchPlayerLayout(() => {
      rect = new DOMRect(200, 50, 400, 600);
    });
    await flushPromises();
    const old = animations[0];
    rect = new DOMRect(150, 50, 400, 600);
    switchPlayerLayout(() => {
      rect = new DOMRect(300, 50, 400, 600);
    });
    await flushPromises();
    expect(old.cancel).toHaveBeenCalledOnce();
    expect(animate.mock.calls[1][0][0].translate).toBe("-150px 0px");
    expect(playerLayoutTransitionActive.value).toBe(true);
    expect(animations[1].cancel).not.toHaveBeenCalled();
  });

  it.each(["减少动态效果", "播放器隐藏"])("%s 时立即更新而不建立动画", async (mode) => {
    if (mode === "减少动态效果") state.settings.reducedMotion = true;
    else state.status.isPlayerExpanded = false;
    const update = vi.fn();
    switchPlayerLayout(update);
    await flushPromises();
    expect(update).toHaveBeenCalledOnce();
    expect(animate).not.toHaveBeenCalled();
    expect(playerLayoutTransitionActive.value).toBe(false);
  });

  it.each(["visibilitychange", "resize"])("%s 时取消动画并释放临时状态", async (event) => {
    switchPlayerLayout(() => {
      rect = new DOMRect(200, 50, 400, 600);
    });
    await flushPromises();
    (event === "resize" ? window : document).dispatchEvent(new Event(event));
    expect(animations[0].cancel).toHaveBeenCalledOnce();
    expect(playerLayoutTransitionActive.value).toBe(false);
  });
});
