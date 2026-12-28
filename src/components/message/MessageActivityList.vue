<script setup lang="ts">
import { useMessageNavigation } from "./useMessageNavigation";
import type { ActivityMessage } from "@/types/message";
import { formatMessageTime } from "@/utils/format/message-time";

defineProps<{
  items: ActivityMessage[];
  loading: boolean;
  loadingMore: boolean;
  error: string;
  more: boolean;
}>();

const emit = defineEmits<{
  retry: [];
  loadMore: [];
  navigate: [];
}>();

const { t, locale } = useI18n();
const { open, pending } = useMessageNavigation(() => emit("navigate"));
</script>

<template>
  <div v-if="loading && items.length === 0" class="flex h-full items-center justify-center">
    <div class="text-center text-on-surface-variant/60">
      <SLoading class="mx-auto mb-3 block text-3xl text-primary/70" />
      <div class="text-sm">{{ t("messages.loading") }}</div>
    </div>
  </div>

  <div v-else-if="error && items.length === 0" class="flex h-full items-center justify-center">
    <div class="flex flex-col items-center gap-3 text-center">
      <IconLucideCircleAlert class="size-10 text-on-surface-variant/35" />
      <p class="max-w-sm text-sm text-on-surface-variant">{{ error }}</p>
      <SButton variant="secondary" size="small" @click="emit('retry')">
        {{ t("common.retry") }}
      </SButton>
    </div>
  </div>

  <div v-else-if="items.length === 0" class="flex h-full items-center justify-center">
    <div class="text-center text-on-surface-variant/55">
      <IconLucideInbox class="mx-auto mb-3 size-12 opacity-40" />
      <div class="text-sm">{{ t("messages.empty") }}</div>
    </div>
  </div>

  <div v-else class="divide-y divide-outline-variant/25">
    <article
      v-for="item in items"
      :key="item.id"
      class="relative flex gap-3 px-2 py-3.5 transition-colors duration-200 hover:bg-on-surface/4"
    >
      <button
        v-if="item.target"
        type="button"
        class="absolute inset-0 cursor-pointer rounded-lg border-0 bg-transparent focus-visible:outline-2 focus-visible:outline-primary/50"
        :aria-label="
          [
            item.action || t(`messages.action.${item.kind}`),
            item.text || item.detail || item.resource?.title,
          ].join(' ')
        "
        @click="open(item.target, item.resource?.title)"
      />
      <MessageAvatar class="relative" :user="item.user" @navigate="emit('navigate')" />
      <div class="min-w-0 flex-1">
        <div class="flex items-start justify-between gap-3">
          <p class="min-w-0 text-sm leading-5">
            <button
              type="button"
              class="relative border-0 bg-transparent p-0 font-medium text-primary hover:underline"
              :class="item.user?.userId ? 'cursor-pointer' : 'cursor-default'"
              :disabled="!item.user?.userId"
              @click="item.user?.userId && open({ kind: 'user', id: String(item.user.userId) })"
            >
              {{ item.user?.nickname || t("messages.systemUser") }}
            </button>
            <span class="ml-1 text-on-surface-variant">
              {{ item.action || t(`messages.action.${item.kind}`) }}
            </span>
          </p>
          <time class="shrink-0 text-xs tabular-nums text-on-surface-variant/55">
            {{ formatMessageTime(item.time, locale) }}
          </time>
        </div>
        <p
          v-if="item.text"
          :class="[
            'mt-1 min-w-0 text-sm leading-6',
            item.kind === 'commentReply' || item.kind === 'likedComment'
              ? 'truncate'
              : 'whitespace-pre-wrap break-words',
          ]"
        >
          {{ item.text }}
        </p>
        <p
          v-if="item.detail"
          class="mt-2 truncate rounded-lg bg-on-surface/5 px-3 py-2 text-xs leading-5 text-on-surface-variant"
        >
          {{ item.detail }}
        </p>
        <MessageResourceCard
          v-if="item.kind !== 'commentReply' && item.resource"
          class="relative w-full"
          :resource="item.resource"
          :pending="pending"
          @open="open"
        />
      </div>
      <img
        v-if="item.imageUrl"
        :src="item.imageUrl"
        alt=""
        decoding="async"
        referrerpolicy="no-referrer"
        class="size-11 shrink-0 self-center rounded-lg object-cover"
      />
    </article>

    <div class="flex justify-center py-3">
      <SButton
        v-if="more"
        variant="text"
        size="small"
        :loading="loadingMore"
        @click="emit('loadMore')"
      >
        {{ t("messages.loadMore") }}
      </SButton>
      <span v-else class="text-xs text-on-surface-variant/45">{{ t("common.noMore") }}</span>
    </div>
  </div>
</template>
