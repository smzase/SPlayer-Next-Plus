<script setup lang="ts">
import type { MessageResource, MessageTarget } from "@/types/message";

defineProps<{
  resource: MessageResource;
  pending?: MessageTarget;
}>();
const emit = defineEmits<{ open: [target: MessageTarget, title: string] }>();
</script>

<template>
  <button
    type="button"
    :disabled="
      !resource.kind || (!!pending && (resource.kind === 'song' || resource.kind === 'program'))
    "
    :class="[
      'mt-2 flex max-w-full items-center gap-2.5 rounded-lg border-0 bg-on-surface/5 p-2 text-left text-on-surface outline-none',
      resource.kind
        ? 'cursor-pointer transition-colors hover:bg-on-surface/10 focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-wait'
        : 'pointer-events-none',
    ]"
    @click.stop="resource.kind && emit('open', resource, resource.title)"
  >
    <img
      v-if="resource.imageUrl"
      :src="resource.imageUrl"
      alt=""
      class="size-11 shrink-0 rounded-md object-cover"
      decoding="async"
      referrerpolicy="no-referrer"
    />
    <IconLucideLink
      v-else-if="resource.kind === 'link'"
      class="mx-2 size-5 shrink-0 text-primary/70"
    />
    <IconLucideMusic2 v-else class="mx-2 size-5 shrink-0 text-primary/70" />
    <div class="min-w-0 flex-1">
      <div class="truncate text-sm font-medium">{{ resource.title }}</div>
      <div v-if="resource.subtitle" class="mt-0.5 truncate text-xs text-on-surface-variant">
        {{ resource.subtitle }}
      </div>
    </div>
    <SLoading v-if="pending === resource" class="size-4 shrink-0 text-primary" />
  </button>
</template>
