import type {
  CommentSource,
  MusicCommentItem,
  MusicCommentPage,
  MusicCommentRepliesPage,
  MusicCommentVoice,
} from "@shared/types/comment";
import type { PluginInfo } from "@shared/types/plugin";

const NETEASE_SOURCE_NAME = "NCM";

interface NeteaseUser {
  userId?: string | number;
  userType?: number;
  nickname?: string;
  avatarUrl?: string;
}

interface NeteaseCommentTagData {
  text?: string;
  type?: number;
}

interface NeteaseCommentContentResource {
  resourceType?: number;
  tag?: string;
  url?: string;
  duration?: number;
}

interface NeteaseShowFloorComment {
  replyCount?: number;
  showReplyCount?: boolean;
  comments?: NeteaseComment[] | null;
}

interface NeteaseComment {
  threadId?: string;
  commentId?: string | number;
  beRepliedCommentId?: string | number;
  content?: string;
  time?: number;
  likedCount?: number;
  liked?: boolean;
  owner?: boolean;
  commentLocationType?: number;
  ipLocation?: {
    location?: string;
  };
  user?: NeteaseUser;
  beReplied?: NeteaseComment[];
  replyCount?: number;
  contentPicUrl?: string | null;
  contentResource?: NeteaseCommentContentResource | null;
  voiceDurationMillSecond?: number;
  voiceExt?: {
    asrText?: string;
    asrFinished?: boolean;
    tagDisplayText?: string;
  } | null;
  tag?: {
    extDatas?: NeteaseCommentTagData[];
  } | null;
  showFloorComment?: NeteaseShowFloorComment | null;
}

interface NeteaseCommentBody {
  total?: number;
  hotComments?: NeteaseComment[];
  comments?: NeteaseComment[];
  data?: {
    totalCount?: number;
    comments?: NeteaseComment[];
    parentComment?: NeteaseComment;
    hasMore?: boolean;
    cursor?: string | number;
    time?: number;
  };
}

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord | undefined =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as UnknownRecord)
    : undefined;

/**
 * 统一评论和用户 ID 的字符串表示
 * @param value - 原始标识
 * @returns 字符串标识，类型不支持时返回空串
 */
const toStringId = (value: unknown): string => {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  return "";
};

/**
 * 清理可选文本的首尾空白
 * @param value - 原始字段
 * @returns 非空文本，无有效内容时返回 undefined
 */
const optionalString = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text || undefined;
};

/**
 * 将 HTTP 资源地址升级为 HTTPS
 * @param value - 原始资源地址
 * @returns 处理后的地址，空值返回 undefined
 */
const toHttpsUrl = (value: unknown): string | undefined =>
  optionalString(value)?.replace(/^http:\/\//i, "https://");

/**
 * 提取 NCM 语音、转写和标签，优先使用毫秒时长
 * @param raw - NCM 原始评论
 * @returns 语音信息，无可用音频时返回 undefined
 */
const extractNeteaseVoice = (raw: NeteaseComment): MusicCommentVoice | undefined => {
  const resource = raw.contentResource;
  const url = toHttpsUrl(resource?.url);
  if (!url) return undefined;
  const isAudio =
    resource?.resourceType === 1014 ||
    resource?.tag === "音频" ||
    /\.(mp3|m4a|aac|ogg|wav)(\?|$)/i.test(url);
  if (!isAudio) return undefined;
  const voice: MusicCommentVoice = { url };
  const durationMs = Number(raw.voiceDurationMillSecond);
  const durationSec = Number(resource?.duration);
  if (Number.isFinite(durationMs) && durationMs > 0) voice.duration = durationMs;
  else if (Number.isFinite(durationSec) && durationSec > 0) {
    voice.duration = Math.round(durationSec * 1000);
  }
  const ext = raw.voiceExt;
  const transcript = optionalString(ext?.asrText);
  if (transcript && ext?.asrFinished !== false) voice.transcript = transcript;
  const tag = optionalString(ext?.tagDisplayText);
  if (tag) voice.tag = tag;
  return voice;
};

/**
 * 转换 NCM 评论及其引用内容
 * @param raw - 平台返回的单条评论
 * @returns 统一评论数据，缺少标识或有效内容时返回 null
 */
export const normalizeNeteaseComment = (raw: NeteaseComment): MusicCommentItem | null => {
  const id = toStringId(raw.commentId ?? raw.beRepliedCommentId);
  const voice = extractNeteaseVoice(raw);
  const text = optionalString(raw.content) ?? (voice ? "" : undefined);
  if (!id || text === undefined) return null;

  const userId = toStringId(raw.user?.userId);
  const rawReplies = raw.showFloorComment?.comments?.length
    ? raw.showFloorComment.comments
    : (raw.beReplied ?? []);
  const reply = rawReplies
    .map((item) => normalizeNeteaseComment(item))
    .filter((item): item is MusicCommentItem => item !== null);

  const item: MusicCommentItem = {
    id,
    userName: optionalString(raw.user?.nickname) ?? "",
    text,
  };
  if (userId) item.userId = userId;
  const threadId = optionalString(raw.threadId);
  if (threadId) item.threadId = threadId;
  const avatar = toHttpsUrl(raw.user?.avatarUrl);
  if (avatar) item.avatar = avatar;
  if (typeof raw.time === "number") item.time = raw.time;
  const location = optionalString(raw.ipLocation?.location);
  if (location) item.location = location;
  if (typeof raw.likedCount === "number") item.likedCount = raw.likedCount;

  if (typeof raw.liked === "boolean") item.liked = raw.liked;

  const extDatas = raw.tag?.extDatas ?? [];
  const badges = extDatas
    .map((tag) => optionalString(tag.text))
    .filter((tag): tag is string => Boolean(tag));
  const isCreator =
    extDatas.some((tag) => tag.type === 4 || tag.text === "主创说") ||
    Boolean(raw.owner) ||
    (raw.commentLocationType === 1 && raw.user?.userType === 4);
  if (isCreator) item.isCreator = true;
  if (badges.length) item.badges = badges;
  if (voice) item.voice = voice;

  const picUrl = toHttpsUrl(raw.contentPicUrl);
  if (picUrl) item.images = [picUrl];

  const replyTotal =
    typeof raw.showFloorComment?.replyCount === "number"
      ? raw.showFloorComment.replyCount
      : typeof raw.replyCount === "number"
        ? raw.replyCount
        : undefined;
  const embeddedFloorCount = raw.showFloorComment?.comments?.length ?? 0;
  if (replyTotal !== undefined) item.replyTotal = replyTotal;
  if (reply.length) item.reply = reply;
  if (replyTotal !== undefined && replyTotal > embeddedFloorCount) {
    item.hasMoreReply = raw.showFloorComment?.showReplyCount ?? true;
  }
  return item;
};

/** 转换评论写操作返回的评论项 */
export const normalizeNeteaseMutationComment = (body: unknown): MusicCommentItem | undefined => {
  const root = asRecord(body);
  const data = asRecord(root?.data);
  const raw = asRecord(root?.comment) ?? asRecord(data?.comment) ?? data;
  if (!raw || (!raw.commentId && !raw.beRepliedCommentId)) return undefined;
  return normalizeNeteaseComment(raw as NeteaseComment) ?? undefined;
};

/**
 * 转换 NCM 评论分页
 * @param body - 评论接口响应
 * @param threadId - 当前资源线程标识，用于排除其他资源的推荐评论
 * @param page - 请求页码，从 1 开始
 * @param limit - 每页请求条数
 * @returns 过滤后的评论列表及分页信息
 */
export const normalizeNeteaseCommentPage = (
  body: NeteaseCommentBody,
  threadId: string,
  page: number,
  limit: number,
): MusicCommentPage => {
  const rawList = body.data?.comments ?? body.hotComments ?? body.comments ?? [];
  // NCM 会在多首歌曲的推荐页插入其他线程的活动评论
  const list = rawList
    .filter((item) => !item.threadId || item.threadId === threadId)
    .map((item) => normalizeNeteaseComment(item))
    .filter((item): item is MusicCommentItem => item !== null);
  const total = body.data?.totalCount ?? body.total ?? list.length;
  const hasMore =
    typeof body.data?.hasMore === "boolean"
      ? body.data.hasMore
      : rawList.length >= limit && page * limit < total;
  const cursor = hasMore ? toStringId(body.data?.cursor) : undefined;

  return {
    list,
    total,
    page,
    limit,
    hasMore,
    ...(cursor ? { nextCursor: cursor } : {}),
  };
};

/**
 * 转换 NCM 楼中楼回复分页
 * @param body - 楼中楼接口响应
 * @returns 回复列表、总数和下一页时间游标
 */
export const normalizeNeteaseCommentReplies = (
  body: NeteaseCommentBody,
): MusicCommentRepliesPage => {
  const data = body.data;
  const list = (data?.comments ?? [])
    .map((item) => normalizeNeteaseComment(item))
    .filter((item): item is MusicCommentItem => item !== null);
  const nextCursor =
    data?.hasMore && typeof data.time === "number" && data.time > 0 ? String(data.time) : undefined;

  return {
    list,
    total: data?.totalCount ?? list.length,
    hasMore: Boolean(nextCursor),
    ...(nextCursor ? { nextCursor } : {}),
  };
};

/**
 * 汇总内置评论源和支持歌曲搜索及评论查询的可用插件源
 * @param plugins - 已注册的插件及其运行状态
 * @returns 供评论弹窗选择的来源列表
 */
export const buildCommentSources = (
  plugins: Array<
    Pick<PluginInfo, "enabled"> & {
      manifest: Pick<PluginInfo["manifest"], "id" | "name">;
      status: PluginInfo["status"];
    }
  >,
): CommentSource[] => {
  const sources: CommentSource[] = [
    {
      id: "builtin:netease",
      name: NETEASE_SOURCE_NAME,
      kind: "builtin",
      platform: "netease",
      sorts: ["recommended", "hot", "new"],
    },
  ];

  for (const info of plugins) {
    if (!info.enabled || info.status.state !== "ready") continue;
    for (const [source, cap] of Object.entries(info.status.sources)) {
      if (!cap.actions.includes("musicSearch") || !cap.actions.includes("musicComment")) continue;
      sources.push({
        id: `plugin:${info.manifest.id}:${source}`,
        name: cap.name,
        kind: "plugin",
        sorts: ["hot", "new"],
        pluginId: info.manifest.id,
        pluginSource: source,
      });
    }
  }

  return sources;
};
