import { LyricPlayer } from "@applemusic-like-lyrics/core";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("AMLL 布局变化期间的逐字遮罩", () => {
  it.each([true, false])("播放状态 %s 下仅在字形尺寸变化时重建遮罩", (playing) => {
    const masks: Array<{ currentTime: number; cancel: ReturnType<typeof vi.fn> }> = [];
    vi.spyOn(CSS, "supports").mockReturnValue(true);
    vi.spyOn(Element.prototype, "animate").mockImplementation((_frames, options) => {
      const timing = options as KeyframeAnimationOptions;
      const animation = {
        id: timing.id,
        currentTime: 0,
        playbackRate: 1,
        playState: "paused",
        effect: { getComputedTiming: () => timing },
        play: vi.fn(),
        pause: vi.fn(),
        cancel: vi.fn(),
      };
      if (timing.id?.startsWith("fade-word")) masks.push(animation);
      return animation as unknown as Animation;
    });
    vi.spyOn(console, "log").mockImplementation(() => {});
    const player = new LyricPlayer();
    document.body.append(player.getElement());
    player.setLyricLines(
      [
        {
          words: [
            { word: "側で", startTime: 1000, endTime: 2000 },
            { word: "聴かせて", startTime: 2000, endTime: 3000 },
          ],
          startTime: 1000,
          endTime: 3000,
          translatedLyric: "在你身边",
          romanLyric: "",
          isBG: false,
          isDuet: false,
        },
      ],
      1500,
    );
    const line = player.currentLyricGroups[0].mainLine;
    line.rebuildElement();
    document.body.append(line.getElement());
    let width = 80;
    for (const word of line
      .getElement()
      .querySelectorAll<HTMLElement>("[class*=lyricMainLine] span")) {
      word.style.paddingLeft = "2px";
      Object.defineProperty(word, "clientWidth", { get: () => width });
      Object.defineProperty(word, "clientHeight", { get: () => 44 });
    }
    try {
      line.updateMaskImageSync();
      line.enable(1500, playing);
      const initialCount = masks.length;
      expect(initialCount).toBeGreaterThan(0);
      const activeMasks = masks.filter((mask) => !mask.cancel.mock.calls.length);
      const positions = activeMasks.map((mask) => mask.currentTime);
      expect(positions.some((position) => position > 0)).toBe(true);
      for (let frame = 0; frame < 30; frame++) line.onLineSizeChange([500 + frame, 140]);
      expect(masks).toHaveLength(initialCount);
      expect(activeMasks.every((mask) => !mask.cancel.mock.calls.length)).toBe(true);
      expect(activeMasks.map((mask) => mask.currentTime)).toEqual(positions);

      width = 100;
      line.updateMaskImageSync();
      expect(masks.length).toBeGreaterThan(initialCount);
      expect(activeMasks.every((mask) => mask.cancel.mock.calls.length === 1)).toBe(true);
      const resizedCount = masks.length;
      player.setWordFadeWidth(0.8);
      expect(masks.length).toBeGreaterThan(resizedCount);
      const changedFadeCount = masks.length;
      line.updateMaskImageSync();
      expect(masks).toHaveLength(changedFadeCount);
      line.rebuildElement();
      line.updateMaskImageSync();
      expect(masks.length).toBeGreaterThan(changedFadeCount);
    } finally {
      player.dispose();
    }
    expect(masks.every((mask) => mask.cancel.mock.calls.length === 1)).toBe(true);
  });
});
