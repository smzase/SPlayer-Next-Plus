import { createApp } from "vue";
import { createPinia, setActivePinia } from "pinia";
import persistedState from "pinia-plugin-persistedstate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSettingsStore } from "./settings";
import { DEFAULT_SIDEBAR_NAV_GROUPS } from "@/types/settings";
import { SIDEBAR_NAV_META } from "@/utils/sidebarNav";
import type { DragRightClickAction, SystemConfig } from "@shared/types/settings";
import { defaultSystemConfig } from "@shared/defaults/settings";

const mocks = vi.hoisted(() => ({
  getAll: vi.fn(),
  set: vi.fn(),
  reset: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/composables/useToast", () => ({ toast: { error: mocks.toastError } }));

beforeEach(() => {
  localStorage.clear();
  const pinia = createPinia().use(persistedState);
  createApp({}).use(pinia);
  setActivePinia(pinia);
  mocks.set.mockReset();
  mocks.getAll.mockReset();
  mocks.reset.mockReset();
  vi.stubGlobal("api", {
    config: { getAll: mocks.getAll, set: mocks.set, reset: mocks.reset },
    desktopLyric: { onConfigChange: vi.fn(() => () => {}) },
    dynamicIsland: { onConfigChange: vi.fn(() => () => {}) },
    window: {
      onDesktopLyricVisibilityChange: vi.fn(() => () => {}),
      onDynamicIslandVisibilityChange: vi.fn(() => () => {}),
      onTaskbarLyricVisibilityChange: vi.fn(() => () => {}),
      isDesktopLyricOpen: vi.fn(async () => false),
      isDynamicIslandOpen: vi.fn(async () => false),
      isTaskbarLyricOpen: vi.fn(async () => false),
    },
  });
});

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("上游设置迁移", () => {
  it.each(["physics", "amll"] as const)("AM 临时使用 AMLL，往返保留 %s 偏好", (engine) => {
    setActivePinia(createPinia());
    const settings = useSettingsStore();
    settings.lyric.engine = engine;
    settings.lyric.lyricBlendMode = "normal";
    for (let index = 0; index < 3; index++) {
      settings.player.layout = "apple";
      expect(settings.lyricEngine).toBe("amll");
      expect(settings.lyric.engine).toBe(engine);
      expect(settings.lyric.lyricBlendMode).toBe("screen");
      settings.lyric.lyricBlendMode = "plus-lighter";
      settings.lyricEngine = "physics";
      expect(settings.lyricEngine).toBe("amll");
      expect(settings.lyric.engine).toBe(engine);
      settings.player.layout = "classic";
      expect(settings.lyricEngine).toBe(engine);
    }
    settings.lyricEngine = "physics";
    expect(settings.lyric.engine).toBe("physics");
    settings.$dispose();
  });

  it("保存并重新打开 AM 布局后，切回经典仍使用原有引擎", () => {
    localStorage.setItem(
      "settings",
      JSON.stringify({
        player: { layout: "apple" },
        lyric: { engine: "physics", lyricBlendMode: "plus-lighter" },
      }),
    );
    const pinia = createPinia();
    pinia.use(persistedState);
    createApp({}).use(pinia);
    setActivePinia(pinia);
    const settings = useSettingsStore();
    expect(settings.lyricEngine).toBe("amll");
    expect(settings.lyric.lyricBlendMode).toBe("plus-lighter");
    settings.$persist();
    expect(JSON.parse(localStorage.getItem("settings")!).lyric.engine).toBe("physics");
    settings.$hydrate();
    expect(settings.lyricEngine).toBe("amll");
    settings.player.layout = "classic";
    expect(settings.lyricEngine).toBe("physics");
    settings.$dispose();
  });

  it("导入设置改变偏好时仍锁定 AM 的实际引擎", () => {
    setActivePinia(createPinia());
    const settings = useSettingsStore();
    settings.player.layout = "apple";
    settings.$patch({ lyric: { engine: "physics" } });
    expect(settings.lyricEngine).toBe("amll");
    settings.player.layout = "fullLyric";
    expect(settings.lyricEngine).toBe("physics");
    settings.$dispose();
  });

  it.each([undefined, false])(
    "恢复旧备份时仅在全局逐字开关缺失时继承窗口设置：%s",
    async (saved) => {
      const settings = useSettingsStore();
      const config = structuredClone(defaultSystemConfig);
      Object.assign(config.desktopLyric, { autoGenerateWordByWord: true });
      Object.assign(window.api.config, { replaceAll: vi.fn(async () => config) });
      await settings.restoreSystem(config);
      settings.$reset();
      localStorage.setItem(
        "settings",
        JSON.stringify({ lyric: { autoGenerateWordByWord: saved } }),
      );
      settings.$hydrate();
      settings.$persist();
      expect(JSON.parse(localStorage.getItem("settings")!).lyric.autoGenerateWordByWord).toBe(
        saved ?? true,
      );
      settings.$dispose();
    },
  );

  it.each([
    { stored: { coverLayout: "fullscreen" }, expected: "fullCover" },
    { stored: { coverLayout: "default" }, expected: "classic" },
    { stored: { coverLayout: "fullscreen", layout: "apple" }, expected: "apple" },
  ])("保留原布局及新版布局选择：$expected", ({ stored, expected }) => {
    localStorage.setItem("settings", JSON.stringify({ player: stored }));
    const pinia = createPinia();
    pinia.use(persistedState);
    createApp({}).use(pinia);
    setActivePinia(pinia);
    const settings = useSettingsStore();
    expect(settings.player.layout).toBe(expected);
    expect(settings.player).not.toHaveProperty("coverLayout");
    settings.$dispose();
  });

  it.each([
    { desktop: true, taskbar: false, saved: undefined, expected: false },
    { desktop: false, taskbar: true, saved: undefined, expected: false },
    { desktop: false, taskbar: false, saved: undefined, expected: false },
    { desktop: true, taskbar: true, saved: undefined, expected: true },
    { desktop: true, taskbar: undefined, saved: undefined, expected: true },
    { desktop: undefined, taskbar: true, saved: undefined, expected: true },
    { desktop: false, taskbar: undefined, saved: undefined, expected: false },
    { desktop: undefined, taskbar: false, saved: undefined, expected: false },
    { desktop: undefined, taskbar: undefined, saved: undefined, expected: false },
    { desktop: true, taskbar: true, saved: false, expected: false },
    { desktop: false, taskbar: false, saved: true, expected: true },
  ])("迁移旧逐字开关时关闭优先且不覆盖新版选择：$desktop / $taskbar / $saved", async (sample) => {
    localStorage.setItem(
      "settings",
      JSON.stringify({ lyric: { autoGenerateWordByWord: sample.saved } }),
    );
    const config = structuredClone(defaultSystemConfig);
    if (sample.desktop !== undefined) {
      Object.assign(config.desktopLyric, { autoGenerateWordByWord: sample.desktop });
    }
    if (sample.taskbar !== undefined) {
      Object.assign(config.taskbarLyric, { autoGenerateWordByWord: sample.taskbar });
    }
    const set = vi.fn(async () => {});
    Object.assign(window.api, { config: { getAll: vi.fn(async () => config), set } });
    const pinia = createPinia();
    pinia.use(persistedState);
    createApp({}).use(pinia);
    setActivePinia(pinia);
    const settings = useSettingsStore();
    settings.isTaskbarLyricOpen = true;
    settings.$persist();
    await settings.syncSystem();
    expect(settings.lyric.autoGenerateWordByWord).toBe(sample.expected);
    expect(JSON.parse(localStorage.getItem("settings")!).lyric.autoGenerateWordByWord).toBe(
      sample.expected,
    );
    expect(set).toHaveBeenCalledTimes(
      Number(sample.desktop !== undefined) + Number(sample.taskbar !== undefined),
    );
    if (sample.desktop !== undefined) {
      expect(set).toHaveBeenCalledWith("desktopLyric.autoGenerateWordByWord", undefined);
    }
    if (sample.taskbar !== undefined) {
      expect(set).toHaveBeenCalledWith("taskbarLyric.autoGenerateWordByWord", undefined);
    }
    expect(config.desktopLyric).not.toHaveProperty("autoGenerateWordByWord");
    expect(config.taskbarLyric).not.toHaveProperty("autoGenerateWordByWord");
    settings.lyric.autoGenerateWordByWord = false;
    await settings.syncSystem();
    expect(settings.lyric.autoGenerateWordByWord).toBe(false);
    settings.$dispose();
  });
});

describe("拖拽右键设置", () => {
  it.each([
    { stored: {}, expected: "cancel" },
    { stored: { cancelDragOnRightClick: true }, expected: "cancel" },
    { stored: { cancelDragOnRightClick: false }, expected: "keep" },
    {
      stored: { dragRightClickAction: "cancel", cancelDragOnRightClick: false },
      expected: "cancel",
    },
    { stored: { dragRightClickAction: "keep" }, expected: "keep" },
    { stored: { dragRightClickAction: "commit" }, expected: "commit" },
  ])("迁移旧开关并保留三选一行为：$expected", ({ stored, expected }) => {
    localStorage.setItem("settings", JSON.stringify({ appearance: stored }));
    const pinia = createPinia();
    pinia.use(persistedState);
    createApp({}).use(pinia);
    setActivePinia(pinia);
    const settings = useSettingsStore();
    expect(settings.appearance.dragRightClickAction).toBe(expected);
    expect(settings.appearance).not.toHaveProperty("cancelDragOnRightClick");
    for (const action of ["cancel", "keep", "commit"] satisfies DragRightClickAction[]) {
      settings.appearance.dragRightClickAction = action;
      settings.$persist();
      const savedAppearance = JSON.parse(localStorage.getItem("settings")!).appearance;
      expect(savedAppearance.dragRightClickAction).toBe(action);
      expect(savedAppearance).not.toHaveProperty("cancelDragOnRightClick");
      settings.$hydrate();
      expect(settings.appearance.dragRightClickAction).toBe(action);
    }
    settings.$dispose();
  });
});

describe("fork 侧边栏入口迁移", () => {
  it("热更新时将旧主进程的单地址转换为来源列表", async () => {
    const legacy = "https://custom.example/%p/%s.ttml";
    Object.assign(window.api, {
      config: { getAll: vi.fn(async () => ({ lyric: { amllDbServer: legacy } })) },
    });
    setActivePinia(createPinia());
    const settings = useSettingsStore();
    await settings.syncSystem();
    expect(settings.system.lyric.amllDbServer).toEqual([
      legacy,
      "https://amll.mirror.dimeta.top/api/db/%p/%s.ttml",
    ]);
    settings.$dispose();
  });

  it("TTML 源在后端确认写入后才触发本地更新", async () => {
    let finish!: () => void;
    const set = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    Object.assign(window.api, { config: { set } });
    setActivePinia(createPinia());
    const settings = useSettingsStore();
    const previous = [...settings.system.lyric.amllDbServer];
    const next = ["https://changed.example/%p/%s.ttml"];
    const pending = settings.setSystem("lyric.amllDbServer", next);
    expect(settings.system.lyric.amllDbServer).toEqual(previous);
    await Promise.resolve();
    finish();
    await pending;
    expect(settings.system.lyric.amllDbServer).toEqual(next);
    expect(set).toHaveBeenCalledWith("lyric.amllDbServer", next);
    settings.$dispose();
  });

  it("默认导航包含关注和我的播客，并保持原有入口顺序", () => {
    const keys = DEFAULT_SIDEBAR_NAV_GROUPS.flatMap((group) => group.keys);
    expect(keys[keys.indexOf("/") + 1]).toBe("/follow");
    expect(keys[keys.indexOf("/cloud") - 1]).toBe("/podcasts");
    expect(SIDEBAR_NAV_META["/follow"].labelKey).toBe("nav.follow");
    expect(SIDEBAR_NAV_META["/podcasts"].labelKey).toBe("nav.podcasts");
  });

  it("已有自定义分组自动补回 fork 入口，保留原有顺序和悬停展开设置", () => {
    localStorage.setItem(
      "settings",
      JSON.stringify({
        appearance: {
          sidebarNavGroups: [{ name: "自定义", showName: true, keys: ["/", "/cloud", "/library"] }],
          sidebarHoverExpand: true,
        },
      }),
    );
    const pinia = createPinia();
    pinia.use(persistedState);
    createApp({}).use(pinia);
    setActivePinia(pinia);
    const settings = useSettingsStore();
    const keys = settings.appearance.sidebarNavGroups.flatMap((group) => group.keys);
    expect(keys.slice(0, 3)).toEqual(["/", "/cloud", "/library"]);
    expect(keys.filter((key) => key === "/follow")).toHaveLength(1);
    expect(keys.filter((key) => key === "/podcasts")).toHaveLength(1);
    expect(settings.appearance.sidebarNavGroups[0].name).toBe("自定义");
    expect(settings.appearance.sidebarHoverExpand).toBe(true);
    settings.$dispose();
  });
});

/** 模拟主进程返回的配置，数组使用非空真实值 */
const populatedConfig = (): SystemConfig => {
  const config = structuredClone(defaultSystemConfig);
  config.localLyric.repoDirs = ["D:/lyrics"];
  config.library.scanDirs = ["D:/Music"];
  config.player.equalizer.bands = [1, 0, 0, 0, 0, 0, 0, 0, 0, 2];
  return config;
};

describe("系统配置同步", () => {
  it("内容未变的重新同步不产生任何响应式写入", async () => {
    const config = populatedConfig();
    // IPC 每次返回新的对象与数组引用，这里用 structuredClone 复现
    mocks.getAll.mockImplementation(async () => structuredClone(config));
    const settings = useSettingsStore();
    await settings.syncSystem();

    const onChange = vi.fn();
    watch(() => settings.system, onChange, { deep: true, flush: "sync" });
    await settings.syncSystem();

    expect(onChange).not.toHaveBeenCalled();
  });

  it("只写入真实变化的字段，未变化的数组保持原引用", async () => {
    const config = populatedConfig();
    mocks.getAll.mockImplementation(async () => structuredClone(config));
    const settings = useSettingsStore();
    await settings.syncSystem();
    const scanDirs = settings.system.library.scanDirs;

    const onChange = vi.fn();
    watch(() => settings.system, onChange, { deep: true, flush: "sync" });
    config.localLyric.repoDirs = ["D:/lyrics", "E:/lyrics"];
    await settings.syncSystem();

    expect(onChange).toHaveBeenCalled();
    expect(settings.system.localLyric.repoDirs).toEqual(["D:/lyrics", "E:/lyrics"]);
    expect(settings.system.library.scanDirs).toBe(scanDirs);
  });

  it("较早读取的快照不能覆盖已确认保存的配置", async () => {
    const settings = useSettingsStore();
    const stale = Promise.withResolvers<SystemConfig>();
    mocks.getAll.mockReturnValue(stale.promise);
    const read = settings.syncSystem();
    await Promise.resolve();
    expect(mocks.getAll).toHaveBeenCalledOnce();

    expect(await settings.setSystem("localLyric.repoDirs", ["E:/lyrics"])).toBe(true);
    stale.resolve(populatedConfig());
    await read;
    expect(settings.system.localLyric.repoDirs).toEqual(["E:/lyrics"]);
  });

  it("失败的写入从未更新界面，也不会阻塞后续修改", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const settings = useSettingsStore();
    const deferred = Promise.withResolvers<void>();
    mocks.set.mockReturnValueOnce(deferred.promise);
    const first = settings.setSystem("cache.fileRefreshIntervalDays", 10);
    const second = settings.setSystem("cache.fileRefreshIntervalDays", 20);
    await Promise.resolve();
    expect(settings.system.cache.fileRefreshIntervalDays).toBe(30);
    expect(mocks.set).toHaveBeenCalledExactlyOnceWith("cache.fileRefreshIntervalDays", 10);

    deferred.reject(new Error("写盘失败"));
    expect(await first).toBe(false);
    expect(await second).toBe(true);
    expect(settings.system.cache.fileRefreshIntervalDays).toBe(20);
    expect(mocks.toastError).toHaveBeenCalledOnce();
  });

  it("重置使用确认后的系统快照，并持久化全新的界面默认值", async () => {
    const settings = useSettingsStore();
    const config = populatedConfig();
    config.player.lyricOffsets["song"] = 350;
    mocks.getAll.mockResolvedValue(config);
    await settings.syncSystem();
    settings.appearance.closeAction = "quit";
    settings.player.outputDevice = "external";
    settings.isDesktopLyricOpen = true;
    mocks.reset.mockResolvedValue(structuredClone(defaultSystemConfig));

    await settings.resetSystem();
    settings.$reset();
    settings.$persist();
    const saved = JSON.parse(localStorage.getItem("settings")!);
    expect(saved.appearance.closeAction).toBe("hide");
    expect(saved.player.outputDevice).toBeNull();
    expect(saved.system).toBeUndefined();
    expect(saved.isDesktopLyricOpen).toBeUndefined();
    expect(settings.system.player.lyricOffsets).toEqual({});
    expect(settings.system.localLyric.repoDirs).toEqual([]);
  });
});
