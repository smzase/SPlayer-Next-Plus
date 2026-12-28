import type { NeteaseDjProgram } from "@shared/types/platform/netease";
import type { MessageTarget } from "@/types/message";
import { netease } from "@/apis/netease";
import { songsByIds } from "@/apis/song/netease";
import { toast } from "@/composables/useToast";
import * as player from "@/core/player";
import { useStatusStore } from "@/stores/status";
import { podcastProgramToTrack } from "@/utils/format/podcast";
import { navigateToResource } from "@/utils/navigate";
import { openExternal } from "@/utils/url";

/**
 * 统一私信卡片和消息列表的跳转、评论定位及播放行为
 * @param onNavigate - 打开应用内页面或弹窗后收起消息面板
 * @returns 跳转方法和当前正在加载的资源
 */
export const useMessageNavigation = (onNavigate: () => void) => {
  const router = useRouter();
  const { t } = useI18n();
  const status = useStatusStore();
  const pending = shallowRef<MessageTarget>();

  /**
   * 打开消息目标，点击评论时优先定位原帖或资源中的具体评论
   * @param target - 已解析的资源或链接
   * @param title - 卡片中的资源名称
   */
  const open = async (target: MessageTarget, title?: string): Promise<void> => {
    if (target.kind === "link") {
      openExternal(target.url);
      return;
    }
    const { kind, id } = target;
    if (kind === "event") {
      void router.push({
        name: "follow-detail",
        params: { uid: target.userId, id },
        query: target.commentId ? { commentId: target.commentId } : undefined,
      });
    } else if (kind === "user") {
      void router.push({ name: "user-profile", params: { uid: id } });
    } else if ("commentId" in target && target.commentId) {
      const name = title || t(`follow.resource.${kind === "program" ? "podcast" : kind}`);
      if (target.kind === "song") {
        status.showComments(
          { source: "netease", id, title: name, artists: [], duration: 0 },
          target.commentId,
        );
      } else {
        status.showCollectionComments(
          {
            source: "netease",
            kind: target.kind === "program" ? "radio" : target.kind,
            id,
            title: name,
          },
          target.commentId,
        );
      }
    } else if (kind === "song" || kind === "program") {
      if (pending.value) return;
      pending.value = target;
      try {
        if (kind === "program") {
          const { program } = await netease.dj_program_detail<{ program?: NeteaseDjProgram }>({
            id,
          });
          if (!program || String(program.id) !== id)
            throw new Error(t("messages.resourceUnavailable"));
          await player.playNow(podcastProgramToTrack(program));
        } else {
          const tracks = await songsByIds([id]);
          const track = tracks.find((item) => item.id === id) ?? tracks[0];
          if (!track) throw new Error(t("messages.resourceUnavailable"));
          await player.playNow(track);
        }
      } catch (cause) {
        toast.error(cause instanceof Error ? cause.message : t("messages.resourceUnavailable"));
      } finally {
        pending.value = undefined;
      }
      return;
    } else {
      navigateToResource({ type: kind, source: "netease", id, name: title });
    }
    onNavigate();
  };

  return { open, pending };
};
