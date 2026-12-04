# AMLL 补丁说明

`@applemusic-like-lyrics/core@0.7.2` 的补丁保留以下 fork 行为修复：

- 恢复旧版按 `Intl.Segmenter` 词语边界组织强调动画的行为：上游提交 `b04ada8c5d5d44b8a6c0a063a9b795c3a62e11ea` 改为单独处理 CJK 音节，使“宝物”这类词语中的长音分别放大、缩回；恢复分组后，词内字符共用强调时长并错峰开始，后一个字会在前一个字缩回前上浮放大
- 保留 0.7.2 的空格拆分、逐词音译分配和注音处理，保留每个音节及注音的时间戳，不合并高亮时间
- 隐藏或缓存期间忽略零尺寸 `ResizeObserver` 回调，避免虚拟列表跳过歌词行
- `LayoutReason.Resize` 期间区分容器尺寸变化与行高变化：容器缩放时通过 `Spring.shiftPosition` 平移轨迹以保留滚动速度与错峰延迟；仅单行高度变化（如背景歌词显隐、行高首次测量）时通过 `Spring.updateTargetPosition` 平滑更新目标并保留错峰等待，避免瞬移闪现
- 祖先布局过渡缩放期间校准 `LineBalancer` 换行宽度，并仅在字形尺寸或遮罩参数变化时重建逐字遮罩
- 同时修补 ESM、CommonJS 与类型声明入口，安装时由 `pnpm-workspace.yaml` 中的 `patchedDependencies` 应用

回归用例位于 `src/components/player/Lyrics/amll{Activation,Emphasis,Resize,Wrap}.spec.ts`

升级 AMLL 时需重新核对补丁和回归用例，确认上游已包含对应修复后再移除补丁
