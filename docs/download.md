---
title: 下载
---

# 下载 SPlayer-Next-Plus

<DownloadPage />

## 更新通道

SPlayer-Next-Plus 通过 **设置 → 关于软件 → 检查更新** 获取 [本 fork 的 Latest 发行版](https://github.com/smzase/SPlayer-Next-Plus/releases/latest)。版本号可以包含 `-beta.1` 或 `-alpha.1` 后缀。下载页的版本筛选仅用于手动下载。

## 其他获取方式

- 在 [GitHub Releases](https://github.com/smzase/SPlayer-Next-Plus/releases) 查看历史版本
- 登录 GitHub 后可在 [GitHub Actions](https://github.com/smzase/SPlayer-Next-Plus/actions) 下载工作流构建产物

## 安装提示

- **Windows** 推荐使用支持自动更新的安装版，使用便携版时请先完整解压 ZIP，再运行 `SPlayer-Next-Plus.exe`
- **macOS** 首次打开若提示「应用已损坏」或无法验证，请参考 [Mac 应用显示已损坏](/troubleshooting/macos-damaged)
- **Linux** 不确定安装包格式时可选 AppImage，遇到沙箱问题请参考 [Ubuntu 沙箱启动失败](/troubleshooting/ubuntu-sandbox)

## Linux 安装

### Arch Linux

上游 SPlayer-Next 已收录于 [Arch Linux 中文社区仓库](https://www.archlinuxcn.org/archlinux-cn-repo-and-mirror/)

若还未配置 Arch Linux 中文社区仓库，前往 [Wiki](https://wiki.archlinuxcn.org/zh/Arch_Linux_%E4%B8%AD%E6%96%87%E7%A4%BE%E5%8C%BA%E4%BB%93%E5%BA%93) 进行配置

若已配置，可直接安装：

```bash
sudo pacman -S splayer-next
```

该仓库另提供调试符号包，排查崩溃时可用：

```bash
sudo pacman -S splayer-next-debug
```

> [!IMPORTANT]
> 如果遇到软件包过期（out-of-date）或者打包问题造成的运行错误，**请不要在本项目仓库反馈，而是向 Arch Linux 中文社区仓库反馈**
>
> 前往 [此处](https://github.com/archlinuxcn/repo/issues/new/choose) 建立 issue
>
> 或者向软件包维护者[发送邮件](mailto:nlsdt@archlinuxcn.org)\<nlsdt@archlinuxcn.org>进行反馈

### Linux 安装包选择

| 格式     | 适用发行版                 |
| -------- | -------------------------- |
| AppImage | 通用 Linux，无需安装       |
| deb      | Debian、Ubuntu、Linux Mint |
| rpm      | Fedora、RHEL、openSUSE     |
| pacman   | Manjaro                    |

```bash
# AppImage
chmod +x ./SPlayer-Next-Plus-*-Linux-*.AppImage
./SPlayer-Next-Plus-*-Linux-*.AppImage # 直接运行
./SPlayer-Next-Plus-*-Linux-*.AppImage --appimage-extract # 或解压到 squashfs-root 目录

# deb
sudo apt install ./SPlayer-Next-Plus-*-Linux-*.deb

# rpm
sudo dnf install ./SPlayer-Next-Plus-*-Linux-*.rpm # Fedora
sudo zypper install ./SPlayer-Next-Plus-*-Linux-*.rpm # openSUSE

# pacman
sudo pacman -U ./SPlayer-Next-Plus-*-Linux-*.pacman
```
