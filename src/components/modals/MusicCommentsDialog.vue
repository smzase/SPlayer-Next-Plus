<script setup lang="ts">
import type {
  CommentSort,
  CommentSource,
  CommentTarget,
  MusicCommentItem,
  MusicCommentPage,
} from "@shared/types/comment";
import type { DropdownMenuItem } from "@/components/ui/SDropdownMenu.vue";
import type { SVirtualListExposed } from "@/components/ui/SVirtualList.vue";
import ExpandableCommentContent from "@/components/comment/ExpandableCommentContent.vue";
import { useStatusStore } from "@/stores/status";
import { useUserStore } from "@/stores/user";
import { dialog } from "@/composables/useDialog";
import { toast } from "@/composables/useToast";
import { useCopyText } from "@/composables/useCopyText";
import { formatDate, formatTime } from "@/utils/time";
import IconLucideCopy from "~icons/lucide/copy";
import IconLucideTrash2 from "~icons/lucide/trash-2";

import {
  activeVoiceId,
  seekVoice,
  stopVoice,
  toggleVoice,
  voiceCurrentTime,
  voiceDuration,
  voicePlaying,
} from "@/utils/voicePlayer";

interface FloorReplyState {
  list: MusicCommentItem[];
  hasMore: boolean;
  nextCursor?: string;
  loadingInitial: boolean;
  loadingMore: boolean;
  expanded: boolean;
}

const PAGE_LIMIT = 20;
const REPLY_LIMIT = 5;

const { t } = useI18n();
const router = useRouter();
const status = useStatusStore();
const user = useUserStore();
const { copy } = useCopyText();

/**
 * 关闭评论弹窗并打开评论者主页
 * @param userId - 评论者 ID
 */
const openUser = (userId?: string): void => {
  if (!userId) return;
  status.commentsOpen = false;
  router.push({ name: "user-profile", params: { uid: userId } });
};

const sources = shallowRef<CommentSource[]>([]);
const sourceId = ref("");
const sortBySource = reactive(new Map<string, CommentSort>());
const items = shallowRef<MusicCommentItem[]>([]);
const focusedId = ref("");
const currentPage = ref(0);
const nextCursor = ref<string | undefined>(undefined);
const hasMore = ref(false);
const loading = ref(false);
const loadingMore = ref(false);
const error = ref("");
const loadMoreError = ref("");
const virtualListRef = ref<SVirtualListExposed | null>(null);
const floorReplies = reactive<Record<string, FloorReplyState>>({});

const [DefineVoice, CommentVoice] = createReusableTemplate<{ item: MusicCommentItem }>();
const [DefineReplyButton, CommentReplyButton] = createReusableTemplate<{
  item: MusicCommentItem;
  size: "small" | "tiny";
}>();
const total = ref(0);
const draggingVoice = ref<{ id: string; timeMs: number } | null>(null);

const editorOpen = ref(false);
const editorVersion = ref(0);
const replyTarget = shallowRef<MusicCommentItem | null>(null);
const submitting = ref(false);
const likingIds = shallowRef(new Set<string>());
const deletingIds = shallowRef(new Set<string>());
let requestToken = 0;
let suppressSourceRefresh = false;
let reconciliationTimers: number[] = [];

interface PendingComment {
  contextKey: string;
  item: MusicCommentItem;
  expiresAt: number;
}

const PENDING_COMMENT_TTL_MS = 2 * 60 * 1000;
const RECONCILIATION_DELAYS_MS = [3000, 10000, 30000] as const;
const pendingComments = shallowRef<PendingComment[]>([]);
const sourceTabs = computed(() =>
  sources.value.map((source) => ({
    key: source.id,
    label:
      source.id === sourceId.value && total.value ? `${source.name} (${total.value})` : source.name,
  })),
);
const selectedSource = computed(() => sources.value.find((source) => source.id === sourceId.value));

const currentSort = computed(
  () => sortBySource.get(sourceId.value) ?? selectedSource.value?.sorts[0],
);
const sortOptions = computed(() =>
  (selectedSource.value?.sorts ?? []).map((key) => ({
    value: key,
    label: t(`comments.sort.${key}`),
  })),
);

const currentUserId = computed(() => user.profile?.userId ?? 0);
const writable = computed(() => {
  const target = status.commentsTarget;
  return (
    sourceId.value === "builtin:netease" &&
    currentUserId.value > 0 &&
    !!target &&
    (target.kind === "song" || target.source === "netease")
  );
});

/** 按账号、资源和来源隔离待确认评论与异步响应 */
const contextKey = computed(() => {
  const target = status.commentsTarget;
  if (!target || !sourceId.value) return "";
  return JSON.stringify([
    currentUserId.value,
    target.kind,
    target.source,
    target.id,
    target.kind === "song" ? target.track.extId : undefined,
    sourceId.value,
  ]);
});

const editorDraftKey = computed(() => {
  const target = status.commentsTarget;
  if (!target || !sourceId.value) return "";
  return [
    currentUserId.value,
    target.kind,
    target.id,
    sourceId.value,
    replyTarget.value?.id ?? "new",
  ].join(":");
});

const clearReconciliationTimers = (): void => {
  for (const timer of reconciliationTimers) window.clearTimeout(timer);
  reconciliationTimers = [];
};

const isPendingMatch = (pending: MusicCommentItem, current: MusicCommentItem): boolean => {
  if (pending.id === current.id) return true;
  if (!pending.id.startsWith("local-")) return false;
  return (
    pending.userId === current.userId &&
    pending.text === current.text &&
    Math.abs((pending.time ?? 0) - (current.time ?? 0)) < PENDING_COMMENT_TTL_MS
  );
};

const mergePendingComments = (
  currentPage: MusicCommentPage,
  contextKey: string,
): MusicCommentPage => {
  const now = Date.now();
  const currentItems = currentPage.list;
  pendingComments.value = pendingComments.value.filter(
    (pending) =>
      pending.expiresAt > now &&
      (pending.contextKey !== contextKey ||
        !currentItems.some((item) => isPendingMatch(pending.item, item))),
  );
  const pendingItems = pendingComments.value
    .filter((pending) => pending.contextKey === contextKey)
    .map((pending) => pending.item);
  return {
    ...currentPage,
    list: [
      ...pendingItems,
      ...currentItems.filter(
        (item) => !pendingItems.some((pending) => isPendingMatch(pending, item)),
      ),
    ],
    total: currentPage.total + pendingItems.length,
  };
};

/**
 * 只在当前资源的最新评论首页回读刚发布的内容，避免打断其他分页
 * @param key - 发布时的资源标识
 */
const scheduleReconciliation = (key: string): void => {
  clearReconciliationTimers();
  reconciliationTimers = RECONCILIATION_DELAYS_MS.map((delay) =>
    window.setTimeout(() => {
      if (
        !status.commentsOpen ||
        contextKey.value !== key ||
        currentSort.value !== "new" ||
        currentPage.value !== 1 ||
        loading.value ||
        loadingMore.value ||
        !pendingComments.value.some((entry) => entry.contextKey === key)
      )
        return;
      void fetchPage(1);
    }, delay),
  );
};

const toApiTarget = (): CommentTarget | null => {
  const target = status.commentsTarget;
  if (!target) return null;
  return target.kind === "song" ? { ...toRaw(target), track: toRaw(target.track) } : toRaw(target);
};

const isOwn = (item: MusicCommentItem): boolean =>
  !!item.userId && item.userId === String(currentUserId.value);

/**
 * 同步当前列表和仍待服务端确认的点赞状态
 * @param commentId - 目标评论 ID
 * @param updater - 根据当前状态生成新评论
 */
const updateComment = (
  commentId: string,
  updater: (item: MusicCommentItem) => MusicCommentItem,
): void => {
  items.value = items.value.map((item) => (item.id === commentId ? updater(item) : item));
  pendingComments.value = pendingComments.value.map((entry) =>
    entry.contextKey === contextKey.value && entry.item.id === commentId
      ? { ...entry, item: updater(entry.item) }
      : entry,
  );
};

const setPending = (pending: ShallowRef<Set<string>>, commentId: string, value: boolean): void => {
  const next = new Set(pending.value);
  if (value) next.add(commentId);
  else next.delete(commentId);
  pending.value = next;
};

/**
 * 生成当前评论可用的复制和删除操作
 * @param item - 目标评论
 * @returns 右键菜单项
 */
const menuItems = (item: MusicCommentItem): DropdownMenuItem[] => [
  {
    key: "copy",
    label: t("comments.actions.copy"),
    icon: markRaw(IconLucideCopy),
    disabled: !item.text && !item.voice?.transcript,
  },
  ...(isOwn(item) && writable.value && !item.id.startsWith("local-")
    ? [
        {
          key: "delete",
          label: t("common.delete"),
          icon: markRaw(IconLucideTrash2),
          separator: true,
          disabled: deletingIds.value.has(item.id),
        },
      ]
    : []),
];

/** 重置评论列表、楼中楼缓存及语音播放状态 */
const resetList = (): void => {
  stopVoice();
  draggingVoice.value = null;
  clearReconciliationTimers();
  total.value = 0;
  for (const key of Object.keys(floorReplies)) delete floorReplies[key];
  requestToken += 1;
  items.value = [];
  focusedId.value = "";
  currentPage.value = 0;
  nextCursor.value = undefined;
  hasMore.value = false;
  loading.value = false;
  loadingMore.value = false;
  error.value = "";
  loadMoreError.value = "";
};

/**
 * 判断评论语音是否为当前激活项
 * @param item - 待检查的评论
 * @returns 语音播放器是否已载入这条评论
 */
const isVoiceActive = (item: MusicCommentItem): boolean => activeVoiceId.value === item.id;

/**
 * 优先从音频元数据读取语音时长
 * @param item - 语音评论
 * @returns 总时长（毫秒）
 */
const voiceTotal = (item: MusicCommentItem): number =>
  isVoiceActive(item) && voiceDuration.value > 0
    ? voiceDuration.value
    : (item.voice?.duration ?? 0);

/**
 * 拖动时显示预览位置，其余时间显示播放进度
 * @param item - 语音评论
 * @returns 当前展示的时间（毫秒）
 */
const voiceProgress = (item: MusicCommentItem): number =>
  draggingVoice.value?.id === item.id
    ? draggingVoice.value.timeMs
    : isVoiceActive(item)
      ? voiceCurrentTime.value
      : 0;

/**
 * 播放或暂停评论语音
 * @param item - 语音评论
 */
const handleToggleVoice = (item: MusicCommentItem): void => {
  if (!item.voice?.url) return;
  void toggleVoice(item.id, item.voice.url, {
    duration: item.voice.duration,
    onError: () => toast.error(t("comments.voiceFailed")),
  });
};

/**
 * 拖动结束后定位评论语音播放进度
 * @param item - 语音评论
 * @param value - 目标播放时间（毫秒）
 */
const handleVoiceSeek = (item: MusicCommentItem, value: number): void => {
  draggingVoice.value = null;
  if (!item.voice?.url) return;
  void seekVoice(item.id, item.voice.url, value, {
    duration: item.voice.duration,
    onError: () => toast.error(t("comments.voiceFailed")),
  });
};

/**
 * 判断评论是否支持展开网易云楼中楼回复
 * @param item - 父评论
 * @returns 是否展示展开入口
 */
const canExpandReplies = (item: MusicCommentItem): boolean =>
  selectedSource.value?.platform === "netease" && Boolean(item.hasMoreReply && item.replyTotal);

/**
 * 加载某条评论的楼中楼回复
 * @param item - 父评论
 * @param loadMore - 是否追加下一页
 */
const fetchReplies = async (item: MusicCommentItem, loadMore: boolean): Promise<void> => {
  const target = toApiTarget();
  if (!target || !sourceId.value) return;

  const state = (floorReplies[item.id] ??= reactive<FloorReplyState>({
    list: [],
    hasMore: true,
    loadingInitial: false,
    loadingMore: false,
    expanded: false,
  }));
  if (state.loadingInitial || state.loadingMore) return;

  if (loadMore) state.loadingMore = true;
  else state.loadingInitial = true;

  const key = contextKey.value;
  try {
    const result = await window.api.comments.replies({
      sourceId: sourceId.value,
      target,
      commentId: item.id,
      threadId: item.threadId,
      limit: REPLY_LIMIT,
      cursor: loadMore ? state.nextCursor : undefined,
    });
    if (!result.ok) throw new Error(result.error);
    if (!status.commentsOpen || contextKey.value !== key) return;
    if (floorReplies[item.id] !== state) return;

    const seen = new Set(state.list.map((entry) => entry.id));
    for (const reply of result.data.list) {
      if (!seen.has(reply.id)) {
        seen.add(reply.id);
        state.list.push(reply);
      }
    }
    state.hasMore = result.data.hasMore;
    state.nextCursor = result.data.nextCursor;
    if (!loadMore) state.expanded = state.list.length > 0;
  } catch (err) {
    if (floorReplies[item.id] === state)
      toast.error(err instanceof Error ? err.message : String(err));
  } finally {
    state.loadingInitial = false;
    state.loadingMore = false;
  }
};

/**
 * 优先使用已加载的楼中楼回复，首次展开时请求第一页
 * @param item - 父评论
 */
const handleExpandReplies = (item: MusicCommentItem): void => {
  const state = floorReplies[item.id];
  if (state?.list.length) {
    state.expanded = true;
    return;
  }
  void fetchReplies(item, false);
};

/**
 * 加载指定页评论，首页替换列表，后续页按 ID 去重追加
 * @param pageNo - 请求页码（从 1 开始）
 * @param focusCommentId - 消息指向的评论 ID
 */
const fetchPage = async (pageNo: number, focusCommentId?: string): Promise<void> => {
  const target = toApiTarget();
  if (!target || !sourceId.value || !currentSort.value) return;
  const isFirst = pageNo === 1;
  if (!isFirst && (loading.value || loadingMore.value || !hasMore.value)) return;

  const token = isFirst ? ++requestToken : requestToken;
  const key = contextKey.value;
  if (isFirst) {
    loading.value = true;
    error.value = "";
  } else {
    loadingMore.value = true;
    loadMoreError.value = "";
  }

  try {
    const result = await window.api.comments.get({
      sort: currentSort.value,
      sourceId: sourceId.value,
      target,
      focusCommentId,
      page: pageNo,
      limit: PAGE_LIMIT,
      cursor: isFirst ? undefined : nextCursor.value,
    });
    if (!result.ok) throw new Error(result.error);
    if (!status.commentsOpen || token !== requestToken || contextKey.value !== key) return;

    const data =
      isFirst && currentSort.value === "new" ? mergePendingComments(result.data, key) : result.data;
    total.value = data.total;
    const previous = isFirst ? [] : items.value;
    const seen = new Set(previous.map((entry) => entry.id));
    const appended = data.list.filter((entry) => {
      if (seen.has(entry.id)) return false;
      seen.add(entry.id);
      return true;
    });
    items.value = [...previous, ...appended];
    if (focusCommentId) {
      if (seen.has(focusCommentId)) focusedId.value = focusCommentId;
      else toast.warning(t("messages.commentUnavailable"));
    }
    currentPage.value = pageNo;
    nextCursor.value = data.nextCursor;
    hasMore.value =
      typeof data.hasMore === "boolean"
        ? data.hasMore
        : data.list.length >= PAGE_LIMIT && items.value.length < data.total;
  } catch (err) {
    if (!status.commentsOpen || token !== requestToken) return;
    const message = err instanceof Error ? err.message : String(err);
    if (isFirst) {
      error.value = message;
      toast.error(message);
    } else {
      loadMoreError.value = message;
    }
  } finally {
    if (token === requestToken) {
      loading.value = false;
      loadingMore.value = false;
    }
  }
};

/** 重新加载第一页评论并滚动回顶部 */
const refresh = async (): Promise<void> => {
  resetList();
  await fetchPage(1);
  await nextTick();
  virtualListRef.value?.scrollTo(0);
};

/**
 * 切换当前来源的排序方式，从首页重新获取评论
 * @param key - 菜单选中的排序键
 */
const selectSort = (key: string | number | boolean): void => {
  const sort = selectedSource.value?.sorts.find((value) => value === key);
  if (!sort || sort === currentSort.value) return;
  sortBySource.set(sourceId.value, sort);
  void refresh();
};

/** 虚拟列表触底时追加下一页评论 */
const loadMore = (): void => {
  if (loading.value || loadingMore.value || !hasMore.value || loadMoreError.value) return;
  void fetchPage(currentPage.value + 1);
};

const openEditor = (item?: MusicCommentItem): void => {
  if (!writable.value || item?.id.startsWith("local-")) return;
  replyTarget.value = item ?? null;
  editorVersion.value += 1;
  editorOpen.value = true;
};

const createSubmittedComment = (
  content: string,
  returned: MusicCommentItem | undefined,
  repliedTo: MusicCommentItem | null,
): MusicCommentItem => {
  const profile = user.profile;
  const item: MusicCommentItem = {
    id: returned?.id ?? `local-${Date.now()}`,
    userId: returned?.userId ?? String(currentUserId.value),
    userName: returned?.userName || profile?.nickname || "",
    text: returned?.text || content,
    time: returned?.time ?? Date.now(),
    liked: returned?.liked ?? false,
    likedCount: returned?.likedCount ?? 0,
  };
  const avatar = returned?.avatar || profile?.avatarUrl;
  if (avatar) item.avatar = avatar;
  if (returned?.location) item.location = returned.location;
  if (returned?.reply?.length) {
    item.reply = returned.reply;
  } else if (repliedTo) {
    item.reply = [
      {
        id: repliedTo.id,
        userId: repliedTo.userId,
        userName: repliedTo.userName,
        avatar: repliedTo.avatar,
        text: repliedTo.text,
      },
    ];
  }
  return item;
};

const addPendingComment = (contextKey: string, item: MusicCommentItem): void => {
  pendingComments.value = [
    {
      contextKey,
      item,
      expiresAt: Date.now() + PENDING_COMMENT_TTL_MS,
    },
    ...pendingComments.value.filter(
      (pending) => pending.contextKey !== contextKey || pending.item.id !== item.id,
    ),
  ].slice(0, 20);
};

/**
 * 发布评论或回复并在当前资源的最新列表中回显
 * @param content - 已校验的评论正文
 */
const submitComment = async (content: string): Promise<void> => {
  const target = toApiTarget();
  if (!target || !writable.value || submitting.value) return;
  const key = contextKey.value;
  submitting.value = true;
  try {
    const repliedTo = replyTarget.value;
    const result = repliedTo
      ? await window.api.comments.reply({
          sourceId: sourceId.value,
          target,
          commentId: repliedTo.id,
          content,
        })
      : await window.api.comments.add({
          sourceId: sourceId.value,
          target,
          content,
        });
    if (!result.ok) throw new Error(result.error);
    if (!status.commentsOpen || contextKey.value !== key) return;
    const submitted = createSubmittedComment(content, result.data, repliedTo);
    addPendingComment(key, submitted);
    editorOpen.value = false;
    replyTarget.value = null;
    sortBySource.set(sourceId.value, "new");
    await refresh();
    if (status.commentsOpen && contextKey.value === key) scheduleReconciliation(key);
    toast.success(t(repliedTo ? "comments.replyDone" : "comments.publishDone"));
  } catch (cause) {
    toast.error(cause instanceof Error ? cause.message : String(cause));
  } finally {
    submitting.value = false;
  }
};

/**
 * 切换当前资源评论的点赞状态，失败时回滚
 * @param item - 目标评论
 */
const toggleLike = async (item: MusicCommentItem): Promise<void> => {
  const target = toApiTarget();
  if (!target || !writable.value || item.id.startsWith("local-") || likingIds.value.has(item.id)) {
    return;
  }
  const key = contextKey.value;
  const liked = !item.liked;
  const previousCount = item.likedCount ?? 0;
  setPending(likingIds, item.id, true);
  updateComment(item.id, (current) => ({
    ...current,
    liked,
    likedCount: Math.max(0, previousCount + (liked ? 1 : -1)),
  }));
  try {
    const result = await window.api.comments.like({
      sourceId: sourceId.value,
      target,
      commentId: item.id,
      liked,
    });
    if (!result.ok) throw new Error(result.error);
  } catch (cause) {
    if (contextKey.value !== key) return;
    updateComment(item.id, (current) => ({
      ...current,
      liked: item.liked,
      likedCount: previousCount,
    }));
    toast.error(cause instanceof Error ? cause.message : String(cause));
  } finally {
    setPending(likingIds, item.id, false);
  }
};

/**
 * 删除自己的评论并移除本地待确认记录和回复缓存
 * @param item - 待删除的评论
 */
const removeComment = async (item: MusicCommentItem): Promise<void> => {
  const target = toApiTarget();
  if (
    !target ||
    !writable.value ||
    !isOwn(item) ||
    item.id.startsWith("local-") ||
    deletingIds.value.has(item.id)
  ) {
    return;
  }
  const key = contextKey.value;
  const confirmed = await dialog.confirm({
    title: t("comments.deleteTitle"),
    content: t("comments.deleteConfirm"),
    confirmText: t("common.delete"),
    type: "error",
  });
  if (!confirmed || contextKey.value !== key || !status.commentsOpen) return;
  setPending(deletingIds, item.id, true);
  try {
    const result = await window.api.comments.delete({
      sourceId: sourceId.value,
      target,
      commentId: item.id,
    });
    if (!result.ok) throw new Error(result.error);
    pendingComments.value = pendingComments.value.filter(
      (entry) => entry.contextKey !== key || entry.item.id !== item.id,
    );
    if (contextKey.value !== key) return;
    if (items.value.some((comment) => comment.id === item.id)) {
      items.value = items.value.filter((comment) => comment.id !== item.id);
      total.value = Math.max(0, total.value - 1);
    }
    if (activeVoiceId.value === item.id) stopVoice();
    delete floorReplies[item.id];
    toast.success(t("comments.deleteDone"));
  } catch (cause) {
    toast.error(cause instanceof Error ? cause.message : String(cause));
  } finally {
    setPending(deletingIds, item.id, false);
  }
};

/**
 * 处理评论右键菜单，纯语音评论可复制转写
 * @param key - 菜单项标识
 * @param item - 目标评论
 */
const handleMenu = (key: string, item: MusicCommentItem): void => {
  if (key === "copy") {
    void copy(item.text || item.voice?.transcript || "");
  } else if (key === "delete") {
    void removeComment(item);
  }
};

watch(
  [() => status.commentsOpen, () => status.commentsTarget, currentUserId],
  async ([open, target]) => {
    editorOpen.value = false;
    replyTarget.value = null;
    resetList();
    if (!open || !target) {
      sortBySource.clear();
      return;
    }
    const token = requestToken;
    const available = await window.api.comments.sources();
    if (!status.commentsOpen || token !== requestToken) return;
    sources.value =
      target.kind === "song"
        ? available
        : available.filter((source) => source.platform === "netease");
    suppressSourceRefresh = true;
    if (target.focusCommentId) {
      sourceId.value = "builtin:netease";
      sortBySource.delete(sourceId.value);
    } else if (!sources.value.some((source) => source.id === sourceId.value)) {
      sourceId.value = sources.value[0]?.id ?? "";
    }
    await nextTick();
    suppressSourceRefresh = false;
    if (token === requestToken) await fetchPage(1, target.focusCommentId);
  },
  { immediate: true },
);

watch(sourceId, (next, prev) => {
  editorOpen.value = false;
  replyTarget.value = null;
  if (suppressSourceRefresh || !status.commentsOpen || !next || next === prev) return;
  void refresh();
});

onBeforeUnmount(resetList);
</script>

<template>
  <DefineReplyButton v-slot="{ item, size }">
    <SButton
      variant="ghost"
      circle
      class="shrink-0"
      :size="size"
      :disabled="!writable || item.id.startsWith('local-')"
      :title="writable ? t('comments.actions.reply') : t('comments.writeUnavailable')"
      :aria-label="t('comments.editor.replyTitle', { name: item.userName })"
      @click="openEditor(item)"
    >
      <template #icon><IconLucideReply /></template>
    </SButton>
  </DefineReplyButton>
  <DefineVoice v-slot="{ item }">
    <template v-if="item.voice">
      <div
        class="mt-2.5 flex w-84 max-w-full items-center gap-3 rounded-full bg-on-surface/5 py-1.5 pl-1.5 pr-3.5"
      >
        <SButton circle size="small" type="primary" @click="handleToggleVoice(item)">
          <template #icon>
            <IconLucidePause v-if="isVoiceActive(item) && voicePlaying" />
            <IconLucidePlay v-else />
          </template>
        </SButton>
        <SSlider
          class="min-w-0 flex-1"
          :model-value="voiceProgress(item)"
          :min="0"
          :max="voiceTotal(item) || 1"
          :disabled="!voiceTotal(item)"
          :step="100"
          :track-height="4"
          :thumb-size="10"
          :always-show-thumb="isVoiceActive(item) || draggingVoice?.id === item.id"
          :show-popover="false"
          @drag-start="(val) => (draggingVoice = { id: item.id, timeMs: val })"
          @change="
            (val) => {
              if (draggingVoice?.id === item.id) draggingVoice.timeMs = val;
            }
          "
          @drag-end="(val) => handleVoiceSeek(item, val)"
        />
        <span class="shrink-0 text-xs tabular-nums text-on-surface-variant">
          {{ formatTime(voiceProgress(item)) }} /
          {{ voiceTotal(item) ? formatTime(voiceTotal(item)) : "--:--" }}
        </span>
      </div>

      <div
        v-if="item.voice.transcript || item.voice.tag"
        class="mt-1.5 flow-root rounded-lg bg-on-surface/5 px-3 py-2 text-[13px] leading-5 text-on-surface-variant"
      >
        <ExpandableCommentContent
          v-if="item.voice.transcript"
          :max-lines="2"
          :line-height="20"
          :content-key="item.voice.transcript"
          compact
        >
          <p class="m-0 select-text whitespace-pre-wrap break-words">{{ item.voice.transcript }}</p>
        </ExpandableCommentContent>
        <div
          v-if="item.voice.tag"
          class="flex items-center gap-1 text-xs leading-5 text-on-surface-variant/70"
        >
          <IconLucideHeadphones v-if="item.voice.tag.startsWith('🎧')" class="size-3.5 shrink-0" />
          {{ item.voice.tag.replace(/^🎧️?\s*/u, "") }}
        </div>
      </div>
    </template>
  </DefineVoice>
  <SDialog
    v-model:open="status.commentsOpen"
    :title="
      status.commentsTarget
        ? t('comments.title', { name: status.commentsTarget.title })
        : t('comments.name')
    "
    width="min(860px, 92vw)"
    height="min(720px, 84vh)"
    destroy-on-close
  >
    <div class="flex h-full min-h-0 flex-col overflow-hidden">
      <div class="flex shrink-0 items-center justify-between gap-3 px-5 pb-2">
        <div class="min-w-0 flex-1 overflow-x-auto">
          <STabs
            v-if="sourceTabs.length"
            v-model="sourceId"
            :tabs="sourceTabs"
            type="bar"
            size="medium"
          />
        </div>
        <div class="flex shrink-0 items-center gap-1">
          <SButton
            size="small"
            variant="secondary"
            :disabled="!writable"
            :title="writable ? t('comments.editor.title') : t('comments.writeUnavailable')"
            @click="openEditor()"
          >
            <template #icon><IconLucideMessageSquarePlus /></template>
            {{ t("comments.editor.title") }}
          </SButton>
          <SPopselect
            v-if="sortOptions.length > 1"
            :model-value="currentSort"
            :options="sortOptions"
            align="end"
            @update:model-value="selectSort"
          >
            <template #trigger>
              <SButton
                variant="ghost"
                circle
                size="small"
                :title="t(`comments.sort.${currentSort}`)"
              >
                <template #icon><IconLucideArrowUpDown /></template>
              </SButton>
            </template>
          </SPopselect>
          <SButton variant="ghost" circle size="small" :loading="loading" @click="refresh">
            <template #icon><IconLucideRefreshCw /></template>
          </SButton>
        </div>
      </div>

      <div
        v-if="!sources.length || (items.length === 0 && !error)"
        class="flex flex-1 items-center justify-center px-5 text-center text-on-surface-variant/60"
      >
        <div v-if="loading && sources.length">
          <SLoading class="mx-auto mb-3 block text-4xl text-primary/70" />
          <div class="text-sm">{{ t("comments.loading") }}</div>
        </div>
        <SButton v-else-if="hasMore" :loading="loadingMore" @click="fetchPage(currentPage + 1)">
          {{ t(loadMoreError ? "common.retry" : "common.loadMore") }}
        </SButton>
        <div v-else>
          <IconLucideMessageCircleOff class="mx-auto mb-3 size-12 opacity-30" />
          <div class="text-sm">
            {{ t(sources.length ? "comments.empty" : "comments.noSource") }}
          </div>
        </div>
      </div>

      <div
        v-else-if="error && items.length === 0"
        class="flex flex-1 flex-col items-center justify-center gap-3 px-5"
      >
        <div class="text-sm text-on-surface-variant">{{ error }}</div>
        <SButton variant="outline" @click="fetchPage(1, status.commentsTarget?.focusCommentId)">
          {{ t("common.retry") }}
        </SButton>
      </div>

      <div v-else class="min-h-0 flex-1">
        <SVirtualList
          ref="virtualListRef"
          :items="items"
          :item-height="112"
          :padding-top="4"
          :padding-bottom="12"
          :get-item-key="(item) => item.id"
          @reach-bottom="loadMore"
        >
          <template #default="{ item }">
            <div class="pl-5 pr-3.5 py-1">
              <SContextMenu :items="menuItems(item)" @select="handleMenu($event, item)">
                <SCard
                  size="small"
                  radius="lg"
                  class="select-text"
                  :class="item.id === focusedId && 'ring-2 ring-primary/50'"
                >
                  <div class="flex gap-3">
                    <button
                      type="button"
                      class="h-9 w-9 shrink-0 overflow-hidden rounded-full border-0 bg-on-surface/8 p-0 ring-1 ring-black/10 dark:ring-white/10"
                      :class="item.userId ? 'cursor-pointer' : 'cursor-default'"
                      :disabled="!item.userId"
                      @click="openUser(item.userId)"
                    >
                      <SImg v-if="item.avatar" :src="item.avatar" class="size-full" alt="" />
                      <IconLucideUserRound
                        v-else
                        class="m-auto size-4 text-on-surface-variant/45"
                      />
                    </button>
                    <div class="min-w-0 flex-1">
                      <div class="flex items-start justify-between gap-3">
                        <div class="min-w-0">
                          <div class="flex min-w-0 items-center gap-2">
                            <button
                              type="button"
                              class="max-w-full truncate border-0 bg-transparent p-0 text-left text-sm font-medium transition-colors hover:text-primary"
                              :class="item.userId ? 'cursor-pointer' : 'cursor-default'"
                              :disabled="!item.userId"
                              @click="openUser(item.userId)"
                            >
                              {{ item.userName }}
                            </button>
                            <STag
                              v-for="badge in item.badges"
                              :key="badge"
                              :type="item.isCreator ? 'primary' : 'default'"
                              size="tiny"
                            >
                              {{ badge }}
                            </STag>
                          </div>
                          <div class="mt-0.5 flex gap-2 text-xs text-on-surface-variant">
                            <span v-if="item.time">{{ formatDate(item.time) }}</span>
                            <span v-if="item.location">
                              {{ t("comments.location", { location: item.location }) }}
                            </span>
                          </div>
                        </div>
                        <div class="flex shrink-0 select-none items-center gap-0.5">
                          <span
                            v-if="item.likedCount"
                            class="mr-0.5 text-xs tabular-nums text-on-surface-variant/55"
                          >
                            {{ item.likedCount }}
                          </span>
                          <SButton
                            variant="ghost"
                            circle
                            size="small"
                            :class="item.liked ? 'text-primary' : 'text-on-surface-variant/55'"
                            :loading="likingIds.has(item.id)"
                            :disabled="!writable || item.id.startsWith('local-')"
                            :title="
                              writable
                                ? item.liked
                                  ? t('comments.actions.unlike')
                                  : t('comments.actions.like')
                                : t('comments.writeUnavailable')
                            "
                            @click="toggleLike(item)"
                          >
                            <template #icon><IconLucideThumbsUp /></template>
                          </SButton>
                          <CommentReplyButton :item="item" size="small" />
                          <SButton
                            v-if="writable && isOwn(item) && !item.id.startsWith('local-')"
                            variant="ghost"
                            circle
                            size="small"
                            :loading="deletingIds.has(item.id)"
                            :title="t('common.delete')"
                            @click="removeComment(item)"
                          >
                            <template #icon><IconLucideTrash2 /></template>
                          </SButton>
                        </div>
                      </div>
                      <ExpandableCommentContent
                        v-if="item.text"
                        class="mt-2"
                        :content-key="item.text"
                      >
                        <FollowRichText
                          class="m-0"
                          :text="item.text"
                          @navigate="status.commentsOpen = false"
                        />
                      </ExpandableCommentContent>
                      <CommentVoice v-if="item.voice" :item="item" />

                      <div
                        v-if="item.images?.length"
                        class="mt-2.5 grid w-fit max-w-full grid-cols-3 gap-2"
                      >
                        <SImg
                          v-for="(image, imgIndex) in item.images"
                          :key="image"
                          :src="image"
                          :alt="`${item.userName} ${imgIndex + 1}`"
                          :class="[
                            'aspect-square max-w-full rounded-lg ring-1 ring-on-surface/8',
                            item.images.length === 1 ? 'w-44' : 'w-24',
                          ]"
                        />
                      </div>

                      <div
                        v-if="item.reply?.length && !floorReplies[item.id]?.expanded"
                        class="mt-2 rounded-md bg-on-surface/5 px-3 py-2"
                      >
                        <div
                          v-for="reply in item.reply"
                          :key="reply.id"
                          class="flex items-start gap-1.5"
                        >
                          <ExpandableCommentContent
                            class="flex-1"
                            :content-key="reply.text"
                            :line-height="20"
                            compact
                          >
                            <div class="text-xs leading-5 text-on-surface-variant">
                              <button
                                type="button"
                                class="cursor-pointer border-0 bg-transparent p-0 font-medium text-on-surface transition-colors hover:text-primary"
                                @click="openUser(reply.userId)"
                              >
                                {{ reply.userName }}：
                              </button>
                              <FollowRichText
                                v-if="reply.text"
                                class="m-0 inline text-xs leading-5 text-on-surface-variant"
                                :text="reply.text"
                                @navigate="status.commentsOpen = false"
                              />
                              <CommentVoice v-if="reply.voice" :item="reply" />
                            </div>
                          </ExpandableCommentContent>
                          <CommentReplyButton :item="reply" size="tiny" />
                        </div>
                      </div>
                      <div v-if="canExpandReplies(item)" class="mt-2">
                        <SButton
                          v-if="!floorReplies[item.id]?.expanded"
                          variant="text"
                          size="auto"
                          type="primary"
                          class="text-xs font-medium"
                          @click="handleExpandReplies(item)"
                        >
                          <span>{{ t("comments.expandReplies", { count: item.replyTotal }) }}</span>
                          <SLoading
                            v-if="floorReplies[item.id]?.loadingInitial"
                            class="size-3.5 shrink-0"
                          />
                          <IconLucideChevronDown v-else class="size-3.5 shrink-0" />
                        </SButton>

                        <div
                          v-else-if="floorReplies[item.id]?.list.length"
                          class="rounded-xl bg-on-surface/4 px-3.5 py-3"
                        >
                          <div class="space-y-3">
                            <div
                              v-for="reply in floorReplies[item.id].list"
                              :key="reply.id"
                              class="flex gap-2.5"
                            >
                              <SImg
                                v-if="reply.avatar"
                                :src="reply.avatar"
                                class="mt-0.5 size-7 shrink-0 rounded-full ring-1 ring-on-surface/8"
                                alt=""
                              />
                              <div
                                v-else
                                class="mt-0.5 size-7 shrink-0 rounded-full bg-on-surface/10"
                              />
                              <div class="min-w-0 flex-1">
                                <div class="flex items-center gap-1.5 text-xs">
                                  <button
                                    type="button"
                                    class="truncate cursor-pointer border-0 bg-transparent p-0 font-semibold text-on-surface hover:text-primary"
                                    :disabled="!reply.userId"
                                    @click="openUser(reply.userId)"
                                  >
                                    {{ reply.userName }}
                                  </button>
                                  <STag
                                    v-for="badge in reply.badges"
                                    :key="badge"
                                    :type="reply.isCreator ? 'primary' : 'default'"
                                    size="tiny"
                                  >
                                    {{ badge }}
                                  </STag>
                                  <span v-if="reply.time" class="shrink-0 text-on-surface-variant">
                                    {{ formatDate(reply.time) }}
                                  </span>
                                  <div class="ml-auto flex shrink-0 items-center gap-1.5">
                                    <span
                                      v-if="reply.likedCount"
                                      class="flex items-center gap-1 tabular-nums text-on-surface-variant"
                                    >
                                      <IconLucideThumbsUp class="size-3" />
                                      {{ reply.likedCount }}
                                    </span>
                                    <CommentReplyButton :item="reply" size="tiny" />
                                  </div>
                                </div>
                                <p
                                  v-if="reply.text"
                                  class="mt-1 select-text whitespace-pre-wrap break-words text-[13px] leading-5"
                                >
                                  {{ reply.text }}
                                </p>
                                <CommentVoice v-if="reply.voice" :item="reply" />
                                <div
                                  v-if="reply.reply?.some((q) => q.id !== item.id)"
                                  class="mt-1.5 rounded-md bg-on-surface/5 px-2.5 py-1.5 text-xs leading-5 text-on-surface-variant"
                                >
                                  <div
                                    v-for="quoted in reply.reply.filter((q) => q.id !== item.id)"
                                    :key="quoted.id"
                                  >
                                    <span class="font-medium text-on-surface">
                                      {{ quoted.userName }}：
                                    </span>
                                    <span class="select-text whitespace-pre-wrap break-words">
                                      {{ quoted.text }}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>

                          <div class="mt-2.5 flex items-center gap-4 pl-9.5">
                            <SButton
                              v-if="floorReplies[item.id].hasMore"
                              variant="text"
                              size="auto"
                              type="primary"
                              class="text-xs font-medium"
                              @click="fetchReplies(item, true)"
                            >
                              <span>{{ t("comments.loadMoreReplies") }}</span>
                              <SLoading
                                v-if="floorReplies[item.id].loadingMore"
                                class="size-3.5 shrink-0"
                              />
                            </SButton>
                            <SButton
                              variant="text"
                              size="auto"
                              class="text-xs font-medium text-on-surface-variant"
                              @click="floorReplies[item.id].expanded = false"
                            >
                              <span>{{ t("comments.collapseReplies") }}</span>
                              <IconLucideChevronUp class="size-3.5 shrink-0" />
                            </SButton>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </SCard>
              </SContextMenu>
            </div>
          </template>

          <template #footer>
            <div class="flex items-center justify-center px-5 py-3 text-xs text-on-surface-variant">
              <div v-if="loadingMore" class="flex items-center gap-2">
                <SLoading class="text-base text-primary" />
                <span>{{ t("comments.loadingMore") }}</span>
              </div>
              <div v-else-if="loadMoreError" class="flex items-center gap-2">
                <span>{{ loadMoreError }}</span>
                <SButton
                  variant="text"
                  size="auto"
                  type="primary"
                  class="text-xs font-medium"
                  @click="
                    loadMoreError = '';
                    void fetchPage(currentPage + 1);
                  "
                >
                  {{ t("common.retry") }}
                </SButton>
              </div>
              <SButton v-else-if="hasMore" variant="text" size="auto" @click="loadMore">
                {{ t("common.loadMore") }}
              </SButton>
              <span v-else>{{ t("comments.noMore") }}</span>
            </div>
          </template>
        </SVirtualList>
      </div>
    </div>
  </SDialog>

  <MusicCommentEditorDialog
    :key="editorVersion"
    v-model:open="editorOpen"
    :user-id="currentUserId"
    :submitting="submitting"
    :reply-to="replyTarget?.userName"
    :draft-key="editorDraftKey"
    @submit="submitComment"
  />
</template>
