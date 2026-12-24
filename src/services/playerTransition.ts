import { useSettingsStore } from "@/stores/settings";
import { useStatusStore } from "@/stores/status";
import { coverTransitionActive } from "@/services/coverTransition";

export const fullPlayerReady = shallowRef(false);
export const playerTransition = shallowRef<ViewTransition | null>(null);
export const playerTransitionActive = computed(() => playerTransition.value !== null);
export const playerLayoutTransitionActive = shallowRef(false);
let covers: HTMLElement[] = [];
let layoutRevision = 0;
let layoutAnimations: Animation[] = [];
let outgoingControls: HTMLElement[] = [];

/**
 * 判断封面是否已经有可以快照的画面
 * @param cover - 底栏或全屏封面容器
 * @returns 当前显示层有可用图片或已解码的视频帧
 */
const hasReadyCover = (cover: HTMLElement): boolean => {
  const layer = cover.querySelector("[data-player-cover-current]") ?? cover;
  const video = layer.querySelector("video");
  if (video && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return true;
  return Array.from(layer.querySelectorAll("img")).some(
    (image) => image.complete && image.naturalWidth > 0,
  );
};

/** 取消布局动画，释放隐藏或卸载页面上的临时尺寸与合成图层 */
export const cancelPlayerLayoutTransition = (): void => {
  layoutRevision++;
  for (const animation of layoutAnimations) animation.cancel();
  layoutAnimations = [];
  for (const control of outgoingControls) control.remove();
  outgoingControls = [];
  playerLayoutTransitionActive.value = false;
  document.removeEventListener("visibilitychange", cancelPlayerLayoutTransition);
  window.removeEventListener("resize", cancelPlayerLayoutTransition);
};

/**
 * 在实际元素上插值位置与尺寸，歌词、背景与控件在过渡期间继续更新
 * @param update - 切换实际渲染布局的回调
 */
export const switchPlayerLayout = (update: () => void): void => {
  const status = useStatusStore();
  const settings = useSettingsStore();
  const animate =
    status.isPlayerExpanded &&
    !playerTransitionActive.value &&
    !settings.reducedMotion &&
    !document.hidden &&
    !coverTransitionActive.value;
  const selector =
    '.player-panel [data-player-layout="lyric"], .player-panel [data-player-cover="full"]';
  const previous = new Map<string, { rect: DOMRect; radius: string }>();
  const controlSelector = ".player-panel [data-player-control]";
  const previousControls = new Map<
    string,
    { rect: DOMRect; node: HTMLElement; style: Partial<CSSStyleDeclaration> }
  >();
  if (animate) {
    // 打断动画时读取屏幕上的当前位置，新动画从这里接续
    for (const element of document.querySelectorAll<HTMLElement>(selector)) {
      const rect = element.getBoundingClientRect();
      if (rect.width && rect.height && element.checkVisibility()) {
        previous.set(element.dataset.playerLayout ?? "cover", {
          rect,
          radius: getComputedStyle(element).borderRadius,
        });
      }
    }
    // 自动隐藏只改变透明度，仍按实际功能和布局尺寸配对控件
    for (const element of document.querySelectorAll<HTMLElement>(controlSelector)) {
      const rect = element.getBoundingClientRect();
      if (!rect.width || !rect.height || !element.checkVisibility()) continue;
      const style = getComputedStyle(element);
      previousControls.set(element.dataset.playerControl!, {
        rect,
        node: element.cloneNode(true) as HTMLElement,
        style: {
          fontSize: style.fontSize,
          fontFamily: style.fontFamily,
          fontWeight: style.fontWeight,
          lineHeight: style.lineHeight,
          letterSpacing: style.letterSpacing,
          color: style.color,
          opacity: style.opacity,
        },
      });
    }
  }
  cancelPlayerLayoutTransition();
  const revision = layoutRevision;
  update();
  if (!animate || (!previous.size && !previousControls.size)) return;
  playerLayoutTransitionActive.value = true;
  document.addEventListener("visibilitychange", cancelPlayerLayoutTransition);
  window.addEventListener("resize", cancelPlayerLayoutTransition);
  void nextTick(() => {
    if (revision !== layoutRevision) return;
    // 集中读取终点，歌词使用真实尺寸重排，避免拉伸字形与内部滚动弹簧叠加
    const targets = [...document.querySelectorAll<HTMLElement>(selector)].map((element) => ({
      element,
      before: previous.get(element.dataset.playerLayout ?? "cover"),
      after: element.getBoundingClientRect(),
      radius: getComputedStyle(element).borderRadius,
    }));
    const controls = [...document.querySelectorAll<HTMLElement>(controlSelector)]
      .filter((element) => element.checkVisibility())
      .map((element) => ({
        element,
        key: element.dataset.playerControl!,
        rect: element.getBoundingClientRect(),
        fontSize: getComputedStyle(element).fontSize,
        lineHeight: getComputedStyle(element).lineHeight,
        fontWeight: getComputedStyle(element).fontWeight,
        letterSpacing: getComputedStyle(element).letterSpacing,
        color: getComputedStyle(element).color,
        opacity: getComputedStyle(element).opacity,
      }));
    for (const { element, before, after, radius } of targets) {
      if (!before || !after.width || !after.height || !element.checkVisibility()) continue;
      const from = before.rect;
      if (
        Math.abs(from.x - after.x) < 0.5 &&
        Math.abs(from.y - after.y) < 0.5 &&
        Math.abs(from.width - after.width) < 0.5 &&
        Math.abs(from.height - after.height) < 0.5
      )
        continue;
      const frames: Keyframe[] =
        element.dataset.playerLayout === "lyric"
          ? [
              {
                translate: `${from.x - after.x}px ${from.y - after.y}px`,
                width: `${from.width}px`,
                height: `${from.height}px`,
                flex: "none",
              },
              {
                translate: "0px 0px",
                width: `${after.width}px`,
                height: `${after.height}px`,
                flex: "none",
              },
            ]
          : [
              {
                translate: `${from.x + from.width / 2 - after.x - after.width / 2}px ${from.y + from.height / 2 - after.y - after.height / 2}px`,
                scale: `${from.width / after.width} ${from.height / after.height}`,
                borderRadius: before.radius,
              },
              { translate: "0px 0px", scale: "1 1", borderRadius: radius },
            ];
      layoutAnimations.push(
        element.animate(frames, {
          duration: 500,
          easing: "cubic-bezier(0.4, 0, 0.2, 1)",
        }),
      );
    }
    for (const {
      element,
      key,
      rect,
      fontSize,
      lineHeight,
      fontWeight,
      letterSpacing,
      color,
      opacity,
    } of controls) {
      if (!rect.width || !rect.height) continue;
      const before = previousControls.get(key);
      previousControls.delete(key);
      let frames: Keyframe[];
      if (!before) {
        // 独有控件在目标位置同时淡入，不等待整组退场，也不添加方向性位移
        frames = [{ opacity: 0 }, { opacity }];
      } else {
        const from = before.rect;
        if (
          Math.abs(from.x - rect.x) < 0.5 &&
          Math.abs(from.y - rect.y) < 0.5 &&
          Math.abs(from.width - rect.width) < 0.5 &&
          Math.abs(from.height - rect.height) < 0.5 &&
          before.style.fontSize === fontSize &&
          before.style.opacity === opacity
        )
          continue;
        if (element.dataset.playerControlKind === "text") {
          frames = [
            {
              translate: `${from.x - rect.x}px ${from.y - rect.y}px`,
              fontSize: before.style.fontSize,
              lineHeight: before.style.lineHeight,
              fontWeight: before.style.fontWeight,
              letterSpacing: before.style.letterSpacing,
              color: before.style.color,
              width: `${rect.width}px`,
              height: `${rect.height}px`,
              overflow: "visible",
              textOverflow: "clip",
              opacity: before.style.opacity,
            },
            {
              translate: "0px 0px",
              fontSize,
              lineHeight,
              fontWeight,
              letterSpacing,
              color,
              width: `${rect.width}px`,
              height: `${rect.height}px`,
              overflow: "visible",
              textOverflow: "clip",
              opacity,
            },
          ];
        } else {
          // 收起把手与按钮形状不同，只衔接中心，避免按高度比例放大成长条
          const scale =
            element.dataset.playerControlKind === "position"
              ? "1"
              : key === "progress"
                ? `${from.width / rect.width} 1`
                : `${from.height / rect.height}`;
          frames = [
            {
              translate: `${from.x + from.width / 2 - rect.x - rect.width / 2}px ${from.y + from.height / 2 - rect.y - rect.height / 2}px`,
              scale,
              opacity: before.style.opacity,
            },
            { translate: "0px 0px", scale: "1", opacity },
          ];
        }
      }
      layoutAnimations.push(
        element.animate(frames, {
          duration: before ? 500 : 220,
          easing: "cubic-bezier(0.4, 0, 0.2, 1)",
        }),
      );
    }
    // 仅保留即将消失的小控件，脱离布局且不可交互，结束或中断即释放
    const panel = document.querySelector<HTMLElement>(".player-panel")!;
    for (const { node, rect, style } of previousControls.values()) {
      node.removeAttribute("data-player-control");
      node.dataset.playerControlOutgoing = "";
      node.inert = true;
      node.setAttribute("aria-hidden", "true");
      Object.assign(node.style, style, {
        position: "fixed",
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        right: "auto",
        bottom: "auto",
        margin: "0",
        maxWidth: "none",
        maxHeight: "none",
        transform: "none",
        translate: "none",
        scale: "none",
        transition: "none",
        animation: "none",
        pointerEvents: "none",
        zIndex: "20",
      });
      panel.append(node);
      outgoingControls.push(node);
      layoutAnimations.push(
        node.animate([{ opacity: style.opacity }, { opacity: 0 }], {
          duration: 180,
          fill: "forwards",
          easing: "ease-out",
        }),
      );
    }
    void Promise.allSettled(layoutAnimations.map((animation) => animation.finished)).then(() => {
      if (revision === layoutRevision) cancelPlayerLayoutTransition();
    });
  });
};

/** 释放播放器快照和临时标记，取消尚未完成的封面匹配 */
export const cancelPlayerTransition = (): void => {
  const active = playerTransition.value;
  if (!active) return;
  playerTransition.value = null;
  active.skipTransition();
  for (const cover of covers) cover.removeAttribute("data-player-shared");
  covers = [];
  const root = document.documentElement;
  root.removeAttribute("data-player-transition");
  root.style.removeProperty("--player-cover-from-radius");
  root.style.removeProperty("--player-cover-to-radius");
};

/**
 * 在底栏与展开播放器之间匹配封面，其余情况沿用原有展开动画
 * @param expanded - 是否展开播放器
 */
export const setPlayerExpanded = (expanded: boolean): void => {
  cancelPlayerTransition();
  cancelPlayerLayoutTransition();
  const status = useStatusStore();
  if (status.isPlayerExpanded === expanded) return;
  const settings = useSettingsStore();
  // 全屏歌词没有可衔接的大封面，展开时沿用默认滑入动画
  if (
    !settings.appearance.seamlessTransition ||
    settings.reducedMotion ||
    !document.startViewTransition ||
    document.hidden ||
    coverTransitionActive.value ||
    (expanded && settings.player.layout === "fullLyric")
  ) {
    status.isPlayerExpanded = expanded;
    return;
  }

  const source = document.querySelector<HTMLElement>(
    `[data-player-cover="${expanded ? "bar" : "full"}"]`,
  );
  if (!source || !hasReadyCover(source) || !source.checkVisibility()) {
    status.isPlayerExpanded = expanded;
    return;
  }

  const root = document.documentElement;
  source.setAttribute("data-player-shared", "");
  covers.push(source);
  root.setAttribute("data-player-transition", expanded ? "expand" : "collapse");
  root.style.setProperty("--player-cover-from-radius", getComputedStyle(source).borderRadius);
  const active = document.startViewTransition(async () => {
    if (playerTransition.value !== active) return;
    source.removeAttribute("data-player-shared");
    status.isPlayerExpanded = expanded;
    // 首次展开等待懒加载挂载，取消时也结束等待
    if (expanded) {
      await until(() => fullPlayerReady.value || playerTransition.value !== active).toBe(true);
    }
    await nextTick();
    if (playerTransition.value !== active) return;
    const target = document.querySelector<HTMLElement>(
      `[data-player-cover="${expanded ? "full" : "bar"}"]`,
    );
    if (!target) return;
    covers.push(target);
    target.setAttribute("data-player-shared", "");
    root.style.setProperty("--player-cover-to-radius", getComputedStyle(target).borderRadius);
  });
  playerTransition.value = active;
  void active.ready.catch(() => {});
  void active.finished
    .finally(() => {
      if (playerTransition.value === active) cancelPlayerTransition();
    })
    .catch(() => {});
};
