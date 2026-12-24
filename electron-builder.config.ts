import type { Configuration } from "electron-builder";
import { readFileSync } from "node:fs";
import path from "node:path";
import { SUPPORTED_AUDIO_EXTENSIONS } from "./shared/utils/audioFile";

/** 音频后缀注册为文件关联 */
const fileAssociations = [...SUPPORTED_AUDIO_EXTENSIONS].map((extension) => {
  const ext = extension.slice(1);
  return {
    ext,
    description: `${ext.toUpperCase()} Audio File`,
    role: "Viewer" as const,
  };
});

const packageVersion = JSON.parse(readFileSync("package.json", "utf8")).version as string;
const prereleaseChannel = /-(alpha|beta|nightly)(?:\.|$)/.exec(packageVersion)?.[1];
const inferredUpdateChannel = prereleaseChannel ?? "latest";
const updateChannel = process.env.UPDATE_CHANNEL ?? inferredUpdateChannel;
const repositoryUrl = JSON.parse(readFileSync("package.json", "utf8")).repository.url as string;
const defaultReleaseRepository = new URL(repositoryUrl).pathname.replace(/^\/|\/$/g, "");
const releaseRepository = process.env.RELEASE_REPOSITORY ?? defaultReleaseRepository;
const [releaseOwner, releaseRepo, ...unexpectedParts] = releaseRepository.split("/");

if (
  updateChannel !== "latest" &&
  updateChannel !== "beta" &&
  updateChannel !== "alpha" &&
  updateChannel !== "nightly"
) {
  throw new Error(`不支持的更新通道: ${updateChannel}`);
}
if (!releaseOwner || !releaseRepo || unexpectedParts.length > 0) {
  throw new Error(`无效的发行仓库: ${releaseRepository}`);
}
if (packageVersion.includes("-") && !prereleaseChannel) {
  throw new Error(`不支持的预发布版本格式: ${packageVersion}`);
}
if (updateChannel !== inferredUpdateChannel) {
  throw new Error(`版本 ${packageVersion} 与更新通道 ${updateChannel} 不匹配`);
}

const config: Configuration = {
  // 保留既有安装身份，使 Plus 版本覆盖升级时继续使用原安装和配置。
  appId: "top.imsyy.splayer-next",
  productName: "SPlayer-Next-Plus",
  copyright: "Copyright © imsyy 2025",
  directories: { buildResources: "public" },
  fileAssociations,
  afterPack: "./scripts/after-pack.ts",
  afterAllArtifactBuild: "./scripts/after-all-artifact-build.ts",
  compression: "maximum",
  generateUpdatesFilesForAllChannels: true,
  files: [
    "public/**",
    "out/main/**",
    "out/preload/**",
    "out/renderer/**",
    "!**/.vscode/*",
    "!src/**",
    "!native/**",
    "!scripts/**",
    "!electron/**",
    "!shared/**",
    "!electron.vite.config.{js,ts,mjs,cjs}",
    "!electron-builder.config.{js,ts,mjs,cjs}",
    "!uno.config.{js,ts,mjs,cjs}",
    "!{.eslintcache,eslint.config.mjs,auto-eslint.mjs,.prettierignore,.prettierrc.yaml,dev-app-update.yml,CHANGELOG.md,README.md}",
    "!{components.d.ts,auto-imports.d.ts}",
    "!{.env,.env.*,.npmrc,pnpm-lock.yaml}",
    "!{tsconfig.json,tsconfig.node.json,tsconfig.web.json}",
    "!**/*.{d.ts,ts,map,md}",
    "!**/{CHANGELOG,README,readme}*",
    "!**/node_modules/better-sqlite3/{deps,src}/**",
  ],
  // 保留的语言
  electronLanguages: ["zh-CN", "en-US"],
  asarUnpack: ["public/**"],
  extraResources: [
    {
      from: path.resolve(process.env.CARGO_TARGET_DIR ?? "target", "release"),
      to: "native",
      filter: [process.platform === "win32" ? "vocal-worker.exe" : "vocal-worker"],
    },
    {
      from: "native/audio-engine",
      to: "native",
      filter: ["audio-engine.node"],
    },
    {
      from: "native/audio-capture",
      to: "native",
      filter: ["*.node"],
    },
    {
      from: "resources/afp",
      to: "afp",
      filter: ["afp.mjs", "afp.wasm.mjs"],
    },
    {
      from: "native/media-ctrl",
      to: "native",
      filter: ["*.node"],
    },
    {
      from: "native/taskbar-lyric",
      to: "native",
      filter: ["*.node"],
    },
    {
      from: "native/taskbar-thumbnail",
      to: "native",
      filter: ["*.node"],
    },
    {
      from: "native/opencc",
      to: "native",
      filter: ["*.node"],
    },
  ],
  extraFiles: [
    {
      from: "LICENSE",
      to: "LICENSE",
    },
  ],
  win: {
    executableName: "SPlayer-Next-Plus",
    icon: "public/icons/logo.ico",
    artifactName: "${productName}-${version}-Windows-${arch}-portable.${ext}",
    forceCodeSigning: false,
    target: ["nsis", "zip"],
    protocols: [{ name: "Orpheus Protocol", schemes: ["orpheus"] }],
  },
  nsis: {
    oneClick: false,
    guid: "top.imsyy.splayer-next",
    installerIcon: "public/icons/logo.ico",
    uninstallerIcon: "public/icons/logo.ico",
    installerHeader: "build/installer/header.bmp",
    installerSidebar: "build/installer/sidebar.bmp",
    uninstallerSidebar: "build/installer/sidebar.bmp",
    include: "build/installer/installer.nsh",
    installerLanguages: ["en_US", "zh_CN"],
    artifactName: "${productName}-${version}-Windows-${arch}-setup.${ext}",
    differentialPackage: false,
    shortcutName: "SPlayer Next Plus",
    uninstallDisplayName: "SPlayer Next Plus",
    createDesktopShortcut: "always",
    allowElevation: true,
    allowToChangeInstallationDirectory: true,
    license: "build/license.txt",
  },
  mac: {
    executableName: "SPlayer-Next-Plus",
    icon: "public/icons/icon.icns",
    artifactName: "${productName}-${version}-Mac-${arch}.${ext}",
    identity: null,
    hardenedRuntime: false,
    notarize: false,
    darkModeSupport: true,
    category: "public.app-category.music",
    entitlementsInherit: "public/entitlements.mac.plist",
    extraResources: [{ from: "resources/mac", to: ".", filter: ["*.lproj/InfoPlist.strings"] }],
    extendInfo: {
      NSCameraUsageDescription: "Application requests access to the device's camera.",
      NSMicrophoneUsageDescription: "Use the microphone to identify music playing nearby.",
      NSAudioCaptureUsageDescription: "Capture system audio to identify music playing on this Mac.",
      NSDocumentsFolderUsageDescription:
        "Application requests access to the user's Documents folder.",
      NSDownloadsFolderUsageDescription:
        "Application requests access to the user's Downloads folder.",
      CFBundleURLTypes: [{ CFBundleURLName: "Orpheus Protocol", CFBundleURLSchemes: ["orpheus"] }],
    },
    target: ["dmg", "zip"],
  },
  dmg: {
    artifactName: "${productName}-${version}-Mac-${arch}.${ext}",
  },
  linux: {
    executableName: "SPlayer-Next-Plus",
    icon: "public/icons/favicon-512x512.png",
    artifactName: "${productName}-${version}-Linux-${arch}.${ext}",
    maintainer: "imsyy.top",
    category: "Audio;Music;AudioVideo;",
    target: ["AppImage", "deb", "rpm", "pacman"],
    syncDesktopName: true,
    desktop: { entry: { MimeType: "x-scheme-handler/orpheus;" } },
  },
  appImage: {
    artifactName: "${productName}-${version}-Linux-${arch}.${ext}",
  },
  deb: {
    depends: [
      "libgtk-3-0",
      "libnotify4",
      "libnss3",
      "libxss1",
      "libxtst6",
      "xdg-utils",
      "libatspi2.0-0",
      "libuuid1",
      "libsecret-1-0",
      "libpipewire-0.3-0t64 | libpipewire-0.3-0",
    ],
  },
  rpm: {
    fpm: ["--depends", "libpipewire-0.3.so.0()(64bit)"],
  },
  pacman: {
    artifactName: "${productName}-${version}-Linux-${arch}.${ext}",
    depends: [
      "gtk3",
      "libnotify",
      "nss",
      "libxss",
      "libxtst",
      "xdg-utils",
      "at-spi2-core",
      "libsecret",
      "libpipewire",
    ],
  },
  npmRebuild: false,
  electronDownload: {
    mirror: "https://npmmirror.com/mirrors/electron/",
  },
  publish: {
    provider: "github",
    owner: releaseOwner,
    repo: releaseRepo,
    channel: updateChannel,
  },
};

export default config;
