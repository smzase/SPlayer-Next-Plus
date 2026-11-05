import type { Ref } from "vue";
import { useSettingsStore } from "@/stores/settings";

/** 沉浸模式闲置时间（ms） */
const IMMERSIVE_IDLE_MS = 3000;

/**
 * 全屏播放器沉浸模式
 * 闲置指定时间后自动隐藏顶栏/底栏，鼠标移动时恢复
 * @param isPlayerExpanded - 播放器是否展开
 * @param keepVisible - 布局菜单或过渡期间暂停自动隐藏
 */
export const useImmersiveMode = (
  isPlayerExpanded: Ref<boolean>,
  keepVisible: Readonly<Ref<boolean>> = ref(false),
) => {
  const settings = useSettingsStore();

  const immersive = ref(false);
  const barHovered = ref(false);
  let idleTimer: ReturnType<typeof setTimeout> | undefined;

  const enabled = computed(() => settings.player.autoImmersive && isPlayerExpanded.value);

  /** 恢复控件，并在布局交互结束后重新计算闲置时间 */
  const armIdle = (): void => {
    clearTimeout(idleTimer);
    immersive.value = false;
    if (!enabled.value || keepVisible.value) return;
    idleTimer = setTimeout(() => {
      if (!barHovered.value) immersive.value = true;
    }, IMMERSIVE_IDLE_MS);
  };

  const onPlayerMouseEnter = (): void => armIdle();

  /** 离开播放器时隐藏控件，外层布局菜单仍属于播放器交互 */
  const onPlayerMouseLeave = (): void => {
    clearTimeout(idleTimer);
    if (enabled.value && !keepVisible.value) immersive.value = true;
  };

  const onMainMove = (): void => {
    if (!barHovered.value) armIdle();
  };

  const onBarEnter = (): void => {
    barHovered.value = true;
    clearTimeout(idleTimer);
    immersive.value = false;
  };

  const onBarLeave = (): void => {
    barHovered.value = false;
    armIdle();
  };

  watch(keepVisible, armIdle, { flush: "sync" });

  watch(enabled, (on) => {
    if (!on) {
      clearTimeout(idleTimer);
      immersive.value = false;
      barHovered.value = false;
    }
  });

  onBeforeUnmount(() => clearTimeout(idleTimer));

  return {
    immersive,
    onPlayerMouseEnter,
    onPlayerMouseLeave,
    onMainMove,
    onBarEnter,
    onBarLeave,
  };
};
