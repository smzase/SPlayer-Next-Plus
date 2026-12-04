import { Duration, LyricPlayer, spring } from "@applemusic-like-lyrics/core";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * 构造浏览器对歌词容器和行节点的尺寸通知
 * @param target - 被观察的节点
 * @param width - 布局宽度
 * @param height - 布局高度
 * @returns 尺寸观察结果
 */
const resizeEntry = (target: Element, width: number, height: number): ResizeObserverEntry => ({
  target,
  contentRect: new DOMRect(0, 0, width, height),
  borderBoxSize: [{ inlineSize: width, blockSize: height }],
  contentBoxSize: [{ inlineSize: width, blockSize: height }],
  devicePixelContentBoxSize: [],
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("AMLL 缓存与隐藏后的行定位", () => {
  it.each(["cached", "hidden"])("忽略 %s 期间的零尺寸，恢复后仍定位到当前行", (mode) => {
    const observers: Array<{ callback: ResizeObserverCallback; targets: Set<Element> }> = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        private targets = new Set<Element>();
        /**
         * 保存真实 Core 注册的回调以重放浏览器尺寸事件
         * @param callback - Core 的尺寸处理逻辑
         */
        constructor(callback: ResizeObserverCallback) {
          observers.push({ callback, targets: this.targets });
        }
        /**
         * 记录观察节点
         * @param target - 开始观察的节点
         */
        observe(target: Element) {
          this.targets.add(target);
        }
        /**
         * 移除观察节点
         * @param target - 停止观察的节点
         */
        unobserve(target: Element) {
          this.targets.delete(target);
        }
        /** 释放观察节点 */
        disconnect() {
          this.targets.clear();
        }
      },
    );
    vi.spyOn(console, "log").mockImplementation(() => {});
    const player = new LyricPlayer();
    const container = player.getElement();
    container.style.fontSize = "40px";
    document.body.appendChild(container);
    const observer = observers.find(({ targets }) => targets.has(container))!;
    /**
     * 将模拟尺寸交给实际的 Core 回调
     * @param entries - 当前一批尺寸变化
     */
    const notify = (entries: ResizeObserverEntry[]) =>
      observer.callback(entries, {} as ResizeObserver);
    notify([resizeEntry(container, 640, 720)]);
    player.setLyricLines(
      Array.from({ length: 20 }, (_, index) => ({
        words: [{ word: `歌词 ${index}`, startTime: index * 5000, endTime: (index + 1) * 5000 }],
        startTime: index * 5000,
        endTime: (index + 1) * 5000,
        translatedLyric: "",
        romanLyric: "",
        isBG: false,
        isDuet: false,
      })),
      17000,
    );
    const groups = player.currentLyricGroups.slice(0, 8);
    notify(groups.map((group) => resizeEntry(group.getElement(), 640, 100)));
    try {
      // 静止歌词直接跟随布局尺寸，正在滚动的歌词则保留运动状态
      for (let frame = 0; frame < 300; frame++) player.update(16);
      expect(groups[3].posY.arrived()).toBe(true);
      expect(groups[3].bgSlideY.arrived()).toBe(true);
      const stationary = groups[3];
      notify([resizeEntry(container, 640, 680)]);
      expect(stationary.posY.getCurrentPosition()).toBeCloseTo(stationary.top, 5);
      // 下一句已经开始滚动，延迟到达的行高测量与布局尺寸变化均不能截断弹簧
      player.setCurrentTime(19990, true);
      for (let frame = 0; frame < 90; frame++) player.update(16);
      player.setCurrentTime(20010, false);
      for (let frame = 0; frame < 8; frame++) player.update(16);
      const moving = groups[4];
      expect(Math.abs(moving.posY.getCurrentPosition() - moving.top)).toBeGreaterThan(1);
      const beforeMeasure = moving.posY.getCurrentPosition();
      notify([resizeEntry(groups[5].getElement(), 640, 120)]);
      expect(moving.posY.getCurrentPosition()).toBeCloseTo(beforeMeasure, 5);
      const beforeResize = moving.posY.getCurrentPosition();
      const remaining = moving.top - beforeResize;
      notify([resizeEntry(container, 640, 700)]);
      expect(moving.top - moving.posY.getCurrentPosition()).toBeCloseTo(remaining, 5);
      const afterResize = moving.posY.getCurrentPosition();
      player.update(16);
      expect(Math.abs(moving.posY.getCurrentPosition() - moving.top)).toBeGreaterThan(1);
      expect(moving.posY.getCurrentPosition()).not.toBe(afterResize);
      for (let frame = 0; frame < 300; frame++) player.update(16);
      expect(moving.posY.getCurrentPosition()).toBeCloseTo(moving.top, 2);
      notify([resizeEntry(groups[5].getElement(), 640, 100)]);
      for (let round = 0; round < 3; round++) {
        if (mode === "cached") container.remove();
        else container.style.display = "none";
        notify([
          resizeEntry(container, 0, 0),
          ...groups.map((group) => resizeEntry(group.getElement(), 0, 0)),
        ]);
        document.body.appendChild(container);
        container.style.display = "";
        notify([resizeEntry(container, 640, 720)]);
        player.setCurrentTime(17000, true);
        for (let frame = 0; frame < 90; frame++) player.update(16);
        expect(player.getCurrentTime()).toBe(17000);
        expect(groups.map((_, index) => player.getLineHeight(index))).toEqual(Array(8).fill(100));
        expect(groups[3].getElement().isConnected).toBe(true);
        expect(groups[2].getElement().isConnected).toBe(true);
      }
    } finally {
      player.dispose();
    }
  });
});

describe("AMLL 布局变化与播放滚动叠加", () => {
  it.each([0, 200])("保留弹簧速度和 %s 毫秒错峰等待", (delay) => {
    const reference = new spring.Spring(100);
    const resized = new spring.Spring(100);
    for (const motion of [reference, resized]) {
      motion.setTargetPosition(0, Duration.fromMillis(delay));
      for (let frame = 0; frame < 8; frame++) motion.update(Duration.fromMillis(16));
    }
    let offset = 0;
    for (let frame = 0; frame < 120; frame++) {
      if (frame < 30) {
        offset += 3;
        resized.shiftPosition(3);
      }
      reference.update(Duration.fromMillis(16));
      resized.update(Duration.fromMillis(16));
      expect(resized.getCurrentPosition() - offset).toBeCloseTo(reference.getCurrentPosition(), 2);
    }
  });

  it("更新行高目标时保留错峰等待且不瞬移", () => {
    const motion = new spring.Spring(100);
    motion.setTargetPosition(0, Duration.fromMillis(200));
    for (let frame = 0; frame < 5; frame++) motion.update(Duration.fromMillis(16));
    motion.updateTargetPosition(40);
    expect(motion.getCurrentPosition()).toBeCloseTo(100, 5);
    for (let frame = 0; frame < 5; frame++) motion.update(Duration.fromMillis(16));
    expect(motion.getCurrentPosition()).toBeCloseTo(100, 5);
    for (let frame = 0; frame < 5; frame++) motion.update(Duration.fromMillis(16));
    expect(motion.getCurrentPosition()).toBeLessThan(100);
    expect(motion.getCurrentPosition()).toBeGreaterThan(40);
    for (let frame = 0; frame < 300; frame++) motion.update(Duration.fromMillis(16));
    expect(motion.getCurrentPosition()).toBeCloseTo(40, 2);
  });

  it("背景歌词展开与收起时平滑过渡而不瞬移闪现", () => {
    const observers: Array<{ callback: ResizeObserverCallback; targets: Set<Element> }> = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        private targets = new Set<Element>();
        /**
         * 保存 Core 注册的回调以重放背景歌词行高变化
         * @param callback - Core 的尺寸处理逻辑
         */
        constructor(callback: ResizeObserverCallback) {
          observers.push({ callback, targets: this.targets });
        }
        /**
         * 记录观察节点
         * @param target - 开始观察的节点
         */
        observe(target: Element) {
          this.targets.add(target);
        }
        /**
         * 移除观察节点
         * @param target - 停止观察的节点
         */
        unobserve(target: Element) {
          this.targets.delete(target);
        }
        /** 释放观察节点 */
        disconnect() {
          this.targets.clear();
        }
      },
    );
    vi.spyOn(console, "log").mockImplementation(() => {});
    const player = new LyricPlayer();
    const container = player.getElement();
    container.style.fontSize = "40px";
    document.body.appendChild(container);
    const observer = observers.find(({ targets }) => targets.has(container))!;
    /**
     * 将模拟尺寸交给实际的 Core 回调
     * @param entries - 当前一批尺寸变化
     */
    const notify = (entries: ResizeObserverEntry[]) =>
      observer.callback(entries, {} as ResizeObserver);
    player.setAlignPosition(0.35);
    player.setAlignAnchor("top");
    notify([resizeEntry(container, 640, 720)]);
    const lines = Array.from({ length: 8 }, (_, index) => {
      const startTime = index * 5000;
      const endTime = (index + 1) * 5000;
      const main = {
        words: [{ word: `主句 ${index}`, startTime, endTime }],
        startTime,
        endTime,
        translatedLyric: "",
        romanLyric: "",
        isBG: false,
        isDuet: false,
      };
      if (index === 3 || index === 4) {
        return [
          main,
          {
            words: [{ word: `背景 ${index}`, startTime: startTime + 200, endTime }],
            startTime: startTime + 200,
            endTime,
            translatedLyric: "",
            romanLyric: "",
            isBG: true,
            isDuet: false,
          },
        ];
      }
      return [main];
    }).flat();
    player.resume();
    player.setLyricLines(lines, 14990);
    const groups = player.currentLyricGroups;
    notify(groups.map((group) => resizeEntry(group.getElement(), 640, 100)));
    try {
      for (let frame = 0; frame < 300; frame++) player.update(16);
      expect(groups[2].posY.arrived()).toBe(true);

      // 背景歌词展开时，下方歌词不能单帧瞬移下跳
      player.setCurrentTime(15010, false);
      player.update(16);
      const beforeExpand = groups[4].posY.getCurrentPosition();
      notify([resizeEntry(groups[3].getElement(), 640, 180)]);
      expect(groups[4].posY.getCurrentPosition()).toBeCloseTo(beforeExpand, 5);
      for (let frame = 0; frame < 300; frame++) player.update(16);
      expect(groups[4].posY.getCurrentPosition()).toBeCloseTo(groups[4].top, 2);
      expect(groups[4].top - groups[3].top).toBeCloseTo(180, 2);

      // 切到下一句时，上一行背景歌词收起、当前行背景歌词展开，均不能导致上下歌词瞬移闪现
      player.setCurrentTime(19990, true);
      for (let frame = 0; frame < 90; frame++) player.update(16);
      player.setCurrentTime(20010, false);
      player.update(16);
      const beforePrev = groups[3].posY.getCurrentPosition();
      const beforeAbove = groups[2].posY.getCurrentPosition();
      const beforeNext = groups[5].posY.getCurrentPosition();
      notify([
        resizeEntry(groups[3].getElement(), 640, 100),
        resizeEntry(groups[4].getElement(), 640, 180),
      ]);
      expect(groups[3].posY.getCurrentPosition()).toBeCloseTo(beforePrev, 5);
      expect(groups[2].posY.getCurrentPosition()).toBeCloseTo(beforeAbove, 5);
      expect(groups[5].posY.getCurrentPosition()).toBeCloseTo(beforeNext, 5);
      for (let frame = 0; frame < 20; frame++) {
        player.update(16);
        expect(groups[3].posY.getCurrentPosition()).toBeLessThanOrEqual(beforePrev + 0.01);
        expect(groups[2].posY.getCurrentPosition()).toBeLessThanOrEqual(beforeAbove + 0.01);
      }
      for (let frame = 0; frame < 300; frame++) player.update(16);
      expect(groups[2].posY.getCurrentPosition()).toBeCloseTo(groups[2].top, 2);
      expect(groups[3].posY.getCurrentPosition()).toBeCloseTo(groups[3].top, 2);
      expect(groups[4].posY.getCurrentPosition()).toBeCloseTo(groups[4].top, 2);
      expect(groups[5].posY.getCurrentPosition()).toBeCloseTo(groups[5].top, 2);
      expect(groups[4].top - groups[3].top).toBeCloseTo(100, 2);
      expect(groups[5].top - groups[4].top).toBeCloseTo(180, 2);
    } finally {
      player.dispose();
    }
  });
});
