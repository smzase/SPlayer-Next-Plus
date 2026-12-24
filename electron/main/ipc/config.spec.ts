import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultSystemConfig } from "@shared/defaults/settings";
import { migrations } from "@main/store/migrations";
import { deepMerge } from "@main/store/utils";

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  phase: "idle",
  set: vi.fn(),
  clear: vi.fn(),
  replaceAll: vi.fn(),
}));
vi.mock("electron", () => ({
  dialog: {},
  ipcMain: {
    handle: (name: string, handler: (...args: unknown[]) => unknown) =>
      mocks.handlers.set(name, handler),
  },
}));
vi.mock("@main/store", () => ({
  store: { setAndFlush: mocks.set, clear: mocks.clear, replaceAll: mocks.replaceAll },
}));
vi.mock("@main/services/localLyricRepo", () => ({ pruneLocalLyricRepos: vi.fn() }));
vi.mock("@main/services/updater", () => ({
  getUpdateState: () => ({ phase: mocks.phase }),
}));
vi.mock("@main/utils/logger", () => ({ systemLog: {} }));
vi.mock("@main/utils/powerBlocker", () => ({ refreshPowerBlocker: vi.fn() }));
vi.mock("@main/utils/config", () => ({ isWin: true }));
vi.mock("@main/utils/broadcast", () => ({}));
vi.mock("@main/services/media", () => ({}));
vi.mock("@main/services/lastfm", () => ({}));
vi.mock("@main/services/engine", () => ({}));
vi.mock("@main/window", () => ({}));
vi.mock("@main/server", () => ({}));
vi.mock("@main/services/mcp/http", () => ({}));
vi.mock("@main/services/orpheus", () => ({}));
vi.mock("@main/services/thumbnail", () => ({}));

vi.mock("./vocalBalance", () => ({ syncVocalSettings: vi.fn() }));
vi.mock("@main/apis/kugou/modules/login_qr", () => ({ cancelKugouQrLogin: vi.fn() }));
vi.mock("@main/services/windowsVolumeSync", () => ({ setWindowsVolumeSyncEnabled: vi.fn() }));

import { registerConfigIpc } from "./config";

describe("更新配置入口", () => {
  beforeEach(() => {
    mocks.phase = "idle";
    mocks.handlers.clear();
    registerConfigIpc();
  });

  it.each([
    ["config:reset", [], "clear"],
    ["config:replaceAll", [null, { update: { channel: "beta" } }], "replaceAll"],
  ] as const)("%s 安装启动中拒绝改动", (channel, args, method) => {
    const invoke = mocks.handlers.get(channel)!;
    invoke(...args);
    expect(mocks[method]).toHaveBeenCalledOnce();
    mocks.phase = "installing";
    expect(() => invoke(...args)).toThrow("安装启动中");
    expect(mocks[method]).toHaveBeenCalledOnce();
  });

  it("仍允许设置自动检查更新", () => {
    mocks.handlers.get("config:set")!(null, "update.autoCheck", false);
    expect(mocks.set).toHaveBeenCalledWith("update.autoCheck", false);
  });
});

it.each(["D:\\Lyrics", ""])("迁移旧版歌词库目录 %j 和开关", (repoDir) => {
  const localLyric = { repoDir, enableLocalTTMLOverride: !!repoDir };
  const config = deepMerge(defaultSystemConfig, { localLyric });
  migrations.find((migration) => migration.version === 3)!.migrate(config);
  expect(config.localLyric).toEqual({
    repoDirs: repoDir ? [repoDir] : [],
    enableLocalLyricOverride: !!repoDir,
  });
});
