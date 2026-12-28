<script setup lang="ts">
import type { FollowComment, FollowPost } from "@/types/follow";
import {
  addFollowComment,
  deleteFollowPost,
  fetchFollowCommentDetail,
  fetchFollowComments,
  fetchFollowPost,
} from "@/apis/follow/netease";
import { useUserStore } from "@/stores/user";
import { useFloatingPlayerBar } from "@/composables/useFloatingPlayerBar";
import { dialog } from "@/composables/useDialog";
import { toast } from "@/composables/useToast";

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const userStore = useUserStore();
const { isFloatingBar } = useFloatingPlayerBar();
const post = shallowRef<FollowPost | null>(null);
const comments = shallowRef<FollowComment[]>([]);
const loading = ref(true);
const error = ref("");
const commentsLoading = ref(false);
const commentsMore = ref(false);
const commentText = ref("");
const replyTarget = shallowRef<FollowComment | null>(null);
const sendingComment = ref(false);
const forwardOpen = ref(false);
const composerRef = ref<HTMLElement | null>(null);
let requestToken = 0;

const currentUserId = computed(() => userStore.profile?.userId ?? 0);
const postId = computed(() => String(route.params.id ?? ""));
const postUserId = computed(() => Number(route.params.uid));
const focusId = computed(() => String(route.query.commentId ?? ""));
const commentList = ref<HTMLElement | null>(null);
let extraCommentId = "";

/**
 * 加载笔记评论，单独补入的定位评论不占用服务端分页偏移
 * @param append - 是否追加下一页
 */
const loadComments = async (append = false): Promise<void> => {
  if (!post.value || commentsLoading.value) return;
  const token = requestToken;
  const threadId = post.value.threadId;
  commentsLoading.value = true;
  try {
    const extra = extraCommentId && comments.value.some((item) => item.id === extraCommentId);
    const offset = comments.value.length - (extra ? 1 : 0);
    const page = await fetchFollowComments(threadId, append ? offset : 0);
    if (token !== requestToken) return;
    const id = focusId.value;
    if (!append && id && !page.items.some((item) => item.id === id)) {
      const focused = await fetchFollowCommentDetail(threadId, id).catch(() => undefined);
      if (token !== requestToken) return;
      if (focused) {
        extraCommentId = id;
        page.items.unshift(focused);
      } else toast.warning(t("messages.commentUnavailable"));
    } else if (page.items.some((item) => item.id === extraCommentId)) {
      extraCommentId = "";
    }
    if (append) {
      const seen = new Set(comments.value.map((item) => item.id));
      comments.value = [...comments.value, ...page.items.filter((item) => !seen.has(item.id))];
    } else {
      comments.value = page.items;
    }
    commentsMore.value = page.more;
  } catch (cause) {
    if (token === requestToken) toast.error(cause instanceof Error ? cause.message : String(cause));
  } finally {
    if (token === requestToken) commentsLoading.value = false;
  }
};

/** 打开笔记并在评论列表渲染完成后定位消息所指的评论 */
const load = async (): Promise<void> => {
  const token = ++requestToken;
  if (route.name !== "follow-detail" || !postId.value || !postUserId.value || !currentUserId.value)
    return;
  loading.value = true;
  error.value = "";
  comments.value = [];
  extraCommentId = "";
  commentsLoading.value = false;
  commentsMore.value = false;
  replyTarget.value = null;
  try {
    const detail = await fetchFollowPost(postId.value, postUserId.value, currentUserId.value);
    if (token !== requestToken) return;
    post.value = detail;
    await loadComments();
  } catch (cause) {
    if (token === requestToken)
      error.value = cause instanceof Error ? cause.message : String(cause);
  } finally {
    if (token === requestToken) {
      loading.value = false;
      await nextTick();
      if (focusId.value && token === requestToken) {
        commentList.value?.querySelector("[data-focused]")?.scrollIntoView({ block: "center" });
      }
    }
  }
};

watch([postId, postUserId, currentUserId, focusId], () => void load(), { immediate: true });
onBeforeUnmount(() => {
  requestToken += 1;
});

const focusComment = (): void => {
  composerRef.value?.scrollIntoView({ behavior: "smooth", block: "center" });
  void nextTick(() => composerRef.value?.querySelector("textarea")?.focus());
};

const submitComment = async (): Promise<void> => {
  const content = commentText.value.trim();
  if (!post.value || !content || sendingComment.value) return;
  sendingComment.value = true;
  try {
    const target = replyTarget.value;
    const comment = await addFollowComment(post.value.threadId, content, target?.id);
    commentText.value = "";
    replyTarget.value = null;
    post.value = { ...post.value, commentCount: post.value.commentCount + 1 };
    if (comment) {
      comments.value = [comment, ...comments.value.filter((item) => item.id !== comment.id)];
    } else {
      await loadComments();
    }
    toast.success(t("follow.comment.done"));
  } catch (cause) {
    toast.error(cause instanceof Error ? cause.message : String(cause));
  } finally {
    sendingComment.value = false;
  }
};

const updateLiked = (_postId: string, liked: boolean): void => {
  if (!post.value) return;
  post.value = {
    ...post.value,
    liked,
    likeCount: Math.max(0, post.value.likeCount + (liked ? 1 : -1)),
  };
};

const updateForwarded = (): void => {
  if (post.value) post.value = { ...post.value, shareCount: post.value.shareCount + 1 };
};

const removeComment = (commentId: string): void => {
  comments.value = comments.value.filter((comment) => comment.id !== commentId);
  if (post.value) {
    post.value = {
      ...post.value,
      commentCount: Math.max(0, post.value.commentCount - 1),
    };
  }
};

const updateCommentLiked = (commentId: string, liked: boolean): void => {
  comments.value = comments.value.map((comment) =>
    comment.id === commentId
      ? {
          ...comment,
          liked,
          likeCount: Math.max(0, comment.likeCount + (liked ? 1 : -1)),
        }
      : comment,
  );
};

const startReply = async (comment: FollowComment): Promise<void> => {
  replyTarget.value = comment;
  focusComment();
};

const removePost = async (): Promise<void> => {
  if (!post.value) return;
  const confirmed = await dialog.confirm({
    title: t("follow.delete.title"),
    content: t("follow.delete.confirm"),
    confirmText: t("follow.action.delete"),
    type: "error",
  });
  if (!confirmed) return;
  try {
    await deleteFollowPost(post.value.id);
    toast.success(t("follow.delete.done"));
    await router.replace({ name: "follow" });
  } catch (cause) {
    toast.error(cause instanceof Error ? cause.message : String(cause));
  }
};
</script>

<template>
  <div class="h-full">
    <div class="h-full overflow-y-auto">
      <div
        class="mx-auto flex max-w-[900px] flex-col px-6 pt-5"
        :class="isFloatingBar ? 'pb-28' : 'pb-10'"
      >
        <header class="mb-4 flex items-center gap-3">
          <SButton variant="ghost" circle :title="t('common.back')" @click="router.back()">
            <template #icon><IconLucideArrowLeft /></template>
          </SButton>
          <div>
            <h1 class="text-xl font-semibold text-on-surface">{{ t("follow.detail.title") }}</h1>
            <p class="mt-0.5 text-xs text-on-surface-variant/50">
              {{ t("follow.detail.subtitle") }}
            </p>
          </div>
        </header>

        <div
          v-if="loading"
          class="flex min-h-90 items-center justify-center gap-2 text-sm text-on-surface-variant/55"
        >
          <SLoading />
          {{ t("common.loading") }}
        </div>
        <div
          v-else-if="error || !post"
          class="flex min-h-90 flex-col items-center justify-center gap-3"
        >
          <IconLucideTriangleAlert class="size-12 text-red-500/55" />
          <div class="max-w-md text-center text-sm text-on-surface-variant">{{ error }}</div>
          <SButton variant="secondary" @click="load">{{ t("common.retry") }}</SButton>
        </div>
        <template v-else>
          <FollowPostCard
            :post="post"
            detail
            @comment="focusComment"
            @forward="forwardOpen = true"
            @delete="removePost"
            @liked="updateLiked"
          />

          <section class="mt-5">
            <h2 class="mb-3 text-lg font-semibold text-on-surface">
              {{ t("follow.comment.title", { count: post.commentCount }) }}
            </h2>
            <div ref="composerRef">
              <div
                v-if="replyTarget"
                class="mb-2 flex items-center justify-between rounded-lg bg-on-surface/5 px-3 py-1.5 text-xs text-on-surface-variant"
              >
                <span>{{ t("comments.editor.replyingTo", { name: replyTarget.user.name }) }}</span>
                <SButton
                  variant="ghost"
                  circle
                  size="tiny"
                  :title="t('common.close')"
                  @click="replyTarget = null"
                >
                  <template #icon><IconLucideX /></template>
                </SButton>
              </div>
              <FollowTextComposer
                v-model="commentText"
                :user-id="currentUserId"
                :placeholder="t('follow.comment.placeholder')"
                :maxlength="1000"
                :rows="3"
                :disabled="sendingComment"
                show-emoji
              />
              <div class="mt-2 flex justify-end">
                <SButton
                  type="primary"
                  round
                  :disabled="!commentText.trim()"
                  :loading="sendingComment"
                  @click="submitComment"
                >
                  {{ t("follow.comment.submit") }}
                </SButton>
              </div>
            </div>

            <div
              v-if="commentsLoading && !comments.length"
              class="flex items-center justify-center gap-2 py-12 text-sm text-on-surface-variant/50"
            >
              <SLoading />
              {{ t("common.loading") }}
            </div>
            <div
              v-else-if="!comments.length"
              class="py-12 text-center text-sm text-on-surface-variant/45"
            >
              {{ t("follow.comment.empty") }}
            </div>
            <div v-else ref="commentList" class="mt-5 space-y-2">
              <FollowCommentCard
                v-for="comment in comments"
                :key="comment.id"
                :data-focused="comment.id === focusId ? '' : undefined"
                :class="comment.id === focusId && 'rounded-lg ring-2 ring-primary/50'"
                :comment="comment"
                :current-user-id="currentUserId"
                :thread-id="post.threadId"
                @deleted="removeComment"
                @liked="updateCommentLiked"
                @reply="startReply"
              />
              <div class="flex justify-center py-3">
                <SButton
                  v-if="commentsMore"
                  variant="ghost"
                  :loading="commentsLoading"
                  @click="loadComments(true)"
                >
                  {{ t("follow.comment.loadMore") }}
                </SButton>
              </div>
            </div>
          </section>
        </template>
      </div>
    </div>

    <FollowForwardDialog
      v-if="post"
      v-model:open="forwardOpen"
      :post="post"
      :user-id="currentUserId"
      @forwarded="updateForwarded"
    />
  </div>
</template>
