---
title: Download
---

# Download SPlayer-Next-Plus

<DownloadPage />

## Release channels

Choose **Settings → About → Check for updates** to get the [Latest release of SPlayer-Next-Plus](https://github.com/smzase/SPlayer-Next-Plus/releases/latest). Its version may include a `-beta.1` or `-alpha.1` suffix. The release selector above applies to manual downloads only.

## Other sources

- Browse previous versions on [GitHub Releases](https://github.com/smzase/SPlayer-Next-Plus/releases).
- Sign in to GitHub to download development builds from [GitHub Actions](https://github.com/smzase/SPlayer-Next-Plus/actions).

## Installation notes

- **Windows** users can choose the installer for automatic updates. For the portable build, extract the entire ZIP before running `SPlayer-Next-Plus.exe`.
- **macOS** users who see a warning that the app is damaged or cannot be verified can follow the [macOS troubleshooting guide](/en/troubleshooting/macos-damaged).
- **Linux** users can choose AppImage when unsure which package to use. For sandbox errors, see [Ubuntu sandbox startup failure](/en/troubleshooting/ubuntu-sandbox).

## Linux installation

### Arch Linux

The upstream SPlayer-Next is available in the [Arch Linux Chinese Community Repository](https://www.archlinuxcn.org/archlinux-cn-repo-and-mirror/).

If the repository is not configured yet, follow the [wiki](https://wiki.archlinuxcn.org/zh/Arch_Linux_%E4%B8%AD%E6%96%87%E7%A4%BE%E5%8C%BA%E4%BB%93%E5%BA%93) to set it up.

Once configured, install it directly:

```bash
sudo pacman -S splayer-next
```

The repository also provides a debug symbols package, useful when investigating crashes:

```bash
sudo pacman -S splayer-next-debug
```

> [!IMPORTANT]
> If the package is out of date, or you run into an error caused by packaging, **please do not report it in this project's repository, but to the Arch Linux Chinese Community Repository**.
> Open an issue [here](https://github.com/archlinuxcn/repo/issues/new/choose), or [email the package maintainer](mailto:nlsdt@archlinuxcn.org).

### Linux package formats

| Format   | Distributions                                    |
| -------- | ------------------------------------------------ |
| AppImage | Distribution-independent; no installation needed |
| deb      | Debian, Ubuntu, Linux Mint                       |
| rpm      | Fedora, RHEL, openSUSE                           |
| pacman   | Manjaro                                          |

```bash
# AppImage
chmod +x ./SPlayer-Next-Plus-*-Linux-*.AppImage
./SPlayer-Next-Plus-*-Linux-*.AppImage
./SPlayer-Next-Plus-*-Linux-*.AppImage --appimage-extract

# deb
sudo apt install ./SPlayer-Next-Plus-*-Linux-*.deb

# rpm
sudo dnf install ./SPlayer-Next-Plus-*-Linux-*.rpm
sudo zypper install ./SPlayer-Next-Plus-*-Linux-*.rpm

# pacman
sudo pacman -U ./SPlayer-Next-Plus-*-Linux-*.pacman
```
