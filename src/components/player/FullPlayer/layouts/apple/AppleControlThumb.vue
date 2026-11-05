<script setup lang="ts">
// 移植 AMLL react-full/ControlThumb 的形变尺寸与半距离跟随
const { t } = useI18n();
const emit = defineEmits<{ collapse: [] }>();
const anchor = ref<HTMLElement>();
const offset = ref({ x: 0, y: 0 });

/**
 * 以把手固定中心为原点，跟随鼠标移动距离的一半
 * @param event - 鼠标移动事件
 */
const follow = (event: PointerEvent): void => {
  const rect = anchor.value!.getBoundingClientRect();
  const x = (event.clientX - rect.left) / 2;
  const y = (event.clientY - rect.top) / 2;
  offset.value = Math.abs(x) <= 25 && Math.abs(y) <= 25 ? { x, y } : { x: 0, y: 0 };
};
</script>

<template>
  <div ref="anchor" class="apple-thumb app-no-drag">
    <button
      data-player-control="collapse"
      data-player-control-kind="position"
      type="button"
      :aria-label="t('player.collapse')"
      :style="{ '--thumb-x': `${offset.x}px`, '--thumb-y': `${offset.y}px` }"
      @pointermove="follow"
      @pointerleave="offset = { x: 0, y: 0 }"
      @click="emit('collapse')"
    >
      <span />
      <span />
    </button>
  </div>
</template>

<style scoped>
.apple-thumb {
  width: 0;
  height: 0;
  position: relative;
  z-index: 30;
}
button {
  position: absolute;
  left: 0;
  top: 0;
  width: 50px;
  height: 8px;
  border: 0;
  border-radius: 4px;
  padding: 0;
  cursor: none;
  background: #ffffff2d;
  transform: translate(-50%, -50%);
  transition:
    width 0.5s cubic-bezier(0.3, 1.5, 0.5, 1),
    height 0.5s cubic-bezier(0.3, 1.5, 0.5, 1),
    transform 0.5s cubic-bezier(0.3, 1.5, 0.5, 1);
}
button:hover,
button:focus-visible {
  width: 25px;
  height: 25px;
  transform: translate(calc(-50% + var(--thumb-x)), calc(-50% + var(--thumb-y)));
}
button:focus-visible {
  outline: 2px solid rgb(var(--s-cover) / 0.6);
  outline-offset: 4px;
}
button:active {
  scale: 0.9;
}
span {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 0;
  height: 0;
  background: black;
  border-radius: 4px;
  transform: translate(-50%, -50%);
  transition:
    width 0.5s cubic-bezier(0.3, 1.5, 0.5, 1),
    height 0.5s,
    transform 0.5s cubic-bezier(0.3, 1.5, 0.5, 1);
}
button:hover span,
button:focus-visible span {
  width: 15px;
  height: 2px;
  transform: translate(-50%, -50%) rotate(45deg);
}
button:hover span + span,
button:focus-visible span + span {
  transform: translate(-50%, -50%) rotate(-45deg);
}
@media (prefers-reduced-motion: reduce) {
  button,
  span {
    transition: none;
  }
}
</style>
