# AMLL 布局来源

本目录的网格布局、收起把手、弹性滑条、音量边界动画、按钮和封面动效移植自
[applemusic-like-lyrics](https://github.com/amll-dev/applemusic-like-lyrics/tree/6911611dd2f0fbd621d95a594ae048fd3474bab8/packages/react-full)，
上游版本为 `6911611dd2f0fbd621d95a594ae048fd3474bab8`，遵循原项目 AGPL-3.0 许可证。

对应上游 `layout/horizontal.module.css`、`ControlThumb`、`BouncingSlider`、
`VolumeControl`、`MediaButton`、`Cover` 与 `PrebuiltLyricPlayer`。
Vue 实现保留上游布局数值、越界阻尼公式和弹簧参数，接入本项目的播放、歌单、音质、
歌词吸附与音量映射；隐藏时停止动画帧，并遵循系统减少动态效果设置。
