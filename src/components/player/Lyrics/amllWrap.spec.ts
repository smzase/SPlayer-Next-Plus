import { LyricPlayer, type LyricWord } from "@applemusic-like-lyrics/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("AMLL 布局缩放期间的换行", () => {
  const players: LyricPlayer[] = [];
  const originalAnimate = Object.getOwnPropertyDescriptor(Element.prototype, "animate");

  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    Object.defineProperty(Element.prototype, "animate", {
      configurable: true,
      value: (_frames: Keyframe[], options: KeyframeAnimationOptions) => ({
        currentTime: 0,
        playbackRate: 1,
        playState: "paused",
        effect: { getComputedTiming: () => options },
        play: vi.fn(),
        pause: vi.fn(),
        cancel: vi.fn(),
      }),
    });
  });

  afterEach(() => {
    players.splice(0).forEach((player) => player.dispose());
    document.body.innerHTML = "";
    if (originalAnimate) Object.defineProperty(Element.prototype, "animate", originalAnimate);
    else Reflect.deleteProperty(Element.prototype, "animate");
  });

  /**
   * 模拟浏览器布局尺寸与祖先动画缩放，读取真实 AMLL 插入的换行
   * @param scale - 祖先元素的水平缩放比例
   * @param staticLine - 是否使用整行歌词
   * @returns 更新容器宽度后的换行位置
   */
  const renderLine = (scale: number, staticLine = false) => {
    const player = new LyricPlayer();
    players.push(player);
    player.setOptimizeOptions({ normalizeSpaces: false });
    const text = "側で聴かせて 旅路の果てで";
    const words: LyricWord[] = staticLine
      ? [{ word: text, startTime: 1000, endTime: 9000 }]
      : Array.from(text, (word, i) => ({
          word,
          startTime: 1000 + i * 500,
          endTime: 1500 + i * 500,
        }));
    player.setLyricLines(
      [
        {
          words,
          startTime: 1000,
          endTime: 9000,
          translatedLyric: "",
          romanLyric: "",
          isBG: false,
          isDuet: false,
        },
      ],
      1000,
    );
    const line = player.currentLyricGroups[0].mainLine;
    line.rebuildElement();
    document.body.append(line.getElement());
    const main = line.getElement().firstElementChild as HTMLElement;
    let width = 1400;
    Object.defineProperties(main, {
      clientWidth: { get: () => width },
      offsetWidth: { get: () => width },
    });
    vi.spyOn(main, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(0, 0, width * scale, 60),
    );
    for (const child of main.children) {
      const childWidth = (child.textContent?.length ?? 0) * 56;
      vi.spyOn(child, "getBoundingClientRect").mockImplementation(
        () => new DOMRect(0, 0, childWidth * scale, 60),
      );
    }
    vi.spyOn(Range.prototype, "getBoundingClientRect").mockImplementation(function (this: Range) {
      return new DOMRect(0, 0, this.toString().length * 56 * scale, 60);
    });
    if (staticLine) {
      vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
        measureText: (value: string) => ({ width: value.length * 56 }),
      } as CanvasRenderingContext2D);
    }
    line.updateMaskImageSync();
    width = 544;
    line.updateMaskImageSync();
    return main.innerHTML;
  };

  it.each([false, true])("缩放前后断点一致，整行模式 %s", (staticLine) => {
    const baseline = renderLine(1, staticLine).replace(/<[^>]+>/g, (tag) =>
      tag === "<br>" ? "|" : "",
    );
    expect(baseline).toContain("|");
    for (const scale of [0.5, 2.5]) {
      const animated = renderLine(scale, staticLine).replace(/<[^>]+>/g, (tag) =>
        tag === "<br>" ? "|" : "",
      );
      expect(animated).toBe(baseline);
    }
  });
});
