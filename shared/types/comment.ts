import type { Track, TrackSource } from "./player";

/** 评论来源类型 */
export type CommentSourceKind = "builtin" | "plugin";

/** 评论分页类型 */
export type CommentTab = "hot" | "new";

/** 内置平台和插件支持的评论排序方式 */
export type CommentSort = "recommended" | CommentTab;

/** 评论来源 */
export interface CommentSource {
  /** 评论来源唯一标识 */
  id: string;
  /** 可用排序方式，首项为默认值 */
  sorts: CommentSort[];
  /** 评论来源显示名称 */
  name: string;
  /** 评论来源类型（内置或插件） */
  kind: CommentSourceKind;
  platform?: "netease";
  pluginId?: string;
  /** 插件内部声明的音源标识 */
  pluginSource?: string;
}

/** 评论附带的语音内容 */
export interface MusicCommentVoice {
  /** 语音音频直链 */
  url: string;
  /** 平台提供的语音转写 */
  transcript?: string;
  /** 收听人数等语音标签 */
  tag?: string;
  /** 语音时长，单位毫秒 */
  duration?: number;
}

/** 单条歌曲评论 */
export interface MusicCommentItem {
  /** 评论唯一 ID */
  id: string;
  /** NCM 评论实际所属的资源线程 */
  threadId?: string;
  /** 发表者用户 ID */
  userId?: string;
  /** 发表者昵称 */
  userName: string;
  /** 发表者头像地址 */
  avatar?: string;
  /** 评论正文内容 */
  text: string;
  /** 发表时间戳，单位毫秒 */
  time?: number;
  /** 发表者 IP 属地 */
  location?: string;
  /** 点赞数 */
  likedCount?: number;
  /** 当前用户是否已点赞 */
  liked?: boolean;
  /** 是否为作品主创或歌手评论 */
  isCreator?: boolean;
  /** 官方内容或身份标签 */
  badges?: string[];
  /** 评论附带语音 */
  voice?: MusicCommentVoice;
  images?: string[];
  /** 楼中楼回复总数 */
  replyTotal?: number;
  /** 内嵌或已展开的回复列表 */
  reply?: MusicCommentItem[];
  /** 是否还有更多未展开的回复 */
  hasMoreReply?: boolean;
}

/** 歌曲评论分页 */
export interface MusicCommentPage {
  /** 当前页评论列表 */
  list: MusicCommentItem[];
  /** 评论总数 */
  total: number;
  /** 当前页码（从 1 开始） */
  page: number;
  /** 每页条数 */
  limit: number;
  /** 是否还有更多评论 */
  hasMore?: boolean;
  /** 下一页游标 */
  nextCursor?: string;
}

/** 评论目标 */
export type CommentTarget =
  | {
      kind: "song";
      id: string;
      title: string;
      source: TrackSource;
      track: Track;
    }
  | CollectionCommentTarget;

/** 歌单、专辑或电台评论目标 */
export interface CollectionCommentTarget {
  kind: "playlist" | "album" | "radio";
  id: string;
  title: string;
  source: TrackSource;
}

/** 评论查询参数 */
export interface CommentQuery {
  sourceId: string;
  target: CommentTarget;
  /** 从消息进入时在首页定位的评论 */
  focusCommentId?: string;
  sort: CommentSort;
  cursor?: string;
  page: number;
  /** 每页条数 */
  limit: number;
}

/** 评论写操作的共同参数 */
export interface CommentMutationBase {
  sourceId: string;
  target: CommentTarget;
}

/** 发布评论参数 */
export interface CommentAddArgs extends CommentMutationBase {
  content: string;
}

/** 回复评论参数 */
export interface CommentReplyArgs extends CommentAddArgs {
  commentId: string;
}

/** 点赞或取消点赞参数 */
export interface CommentLikeArgs extends CommentMutationBase {
  commentId: string;
  liked: boolean;
}

/** 删除评论参数 */
export interface CommentDeleteArgs extends CommentMutationBase {
  commentId: string;
}

/** 评论回复查询参数 */
export interface MusicCommentRepliesQuery {
  /** 目标评论来源 ID */
  sourceId: string;
  /** 歌曲、歌单、专辑或播客节目 */
  target: CommentTarget;
  /** NCM 评论实际所属的资源线程 */
  threadId?: string;
  /** 父评论 ID */
  commentId: string;
  /** 每页条数 */
  limit?: number;
  /** 下一页游标 */
  cursor?: string;
}

/** 评论回复分页 */
export interface MusicCommentRepliesPage {
  /** 当前页回复列表 */
  list: MusicCommentItem[];
  /** 回复总数 */
  total: number;
  /** 是否还有更多回复 */
  hasMore: boolean;
  /** 下一页游标 */
  nextCursor?: string;
}

/** 评论 IPC 响应 */
export type CommentResponse = { ok: true; data: MusicCommentPage } | { ok: false; error: string };

/** 评论写操作 IPC 响应 */
export type CommentMutationResponse =
  { ok: true; data?: MusicCommentItem } | { ok: false; error: string };

export type MusicCommentQuery = CommentQuery;
export type MusicCommentResponse = CommentResponse;

/** 评论回复 IPC 响应 */
export type MusicCommentRepliesResponse =
  { ok: true; data: MusicCommentRepliesPage } | { ok: false; error: string };

/** 渲染端评论 API */
export interface CommentsApi {
  /** 获取当前可用的评论来源列表 */
  sources: () => Promise<CommentSource[]>;
  get: (args: CommentQuery) => Promise<CommentResponse>;
  replies: (args: MusicCommentRepliesQuery) => Promise<MusicCommentRepliesResponse>;
  add: (args: CommentAddArgs) => Promise<CommentMutationResponse>;
  reply: (args: CommentReplyArgs) => Promise<CommentMutationResponse>;
  like: (args: CommentLikeArgs) => Promise<CommentMutationResponse>;
  delete: (args: CommentDeleteArgs) => Promise<CommentMutationResponse>;
}
