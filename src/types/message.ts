/** 网易云消息分类 */
export type MessageCategory = "private" | "comment" | "mention" | "notice";

/** 私信输入框的发送快捷键 */
export type MessageSendShortcut = "enter" | "ctrlEnter";

/** 消息中的用户摘要 */
export interface MessageUser {
  userId: number;
  nickname: string;
  avatarUrl?: string;
}

/** 消息对应的站内资源或网页 */
export type MessageTarget =
  | { kind: "song" | "album" | "playlist" | "program"; id: string; commentId?: string }
  | { kind: "event"; id: string; userId: string; commentId?: string }
  | { kind: "artist" | "radio" | "user"; id: string }
  | { kind: "link"; url: string };

/** 卡片可能只有展示信息，例如分享的资源已下架 */
export type MessageResource = {
  title: string;
  subtitle?: string;
  imageUrl?: string;
} & (MessageTarget | { kind?: undefined });

/** 私信中的图片内容 */
export interface MessageImage {
  url: string;
  width?: number;
  height?: number;
}

/** 私信会话列表项 */
export interface PrivateMessageThread {
  id: string;
  user: MessageUser;
  lastMessage: string;
  lastMessageTime: number;
  unreadCount: number;
  lastMessageIsImage?: boolean;
}

/** 私信会话中的单条消息 */
export interface PrivateChatMessage {
  id: string;
  fromUserId: number;
  mine: boolean;
  text: string;
  time: number;
  resource?: MessageResource;
  image?: MessageImage;
}

/** 消息浮窗三分钟内可恢复的页面 */
export interface MessageViewState {
  category: MessageCategory;
  thread?: MessageUser;
  scrollPositions: Record<MessageCategory, number>;
  expiresAt: number;
}

/** 长期保存的私信草稿 */
export interface MessageDraft {
  text: string;
  updatedAt: number;
}

/** 评论、提及或通知的动作类型 */
export type ActivityMessageKind =
  | "commentReply"
  | "mention"
  | "mentionComment"
  | "likedComment"
  | "likedNote"
  | "likedTopic"
  | "likedProgram"
  | "sharedProgram"
  | "subscribedProgram"
  | "subscribedRadio"
  | "sharedPlaylist"
  | "subscribedPlaylist"
  | "notice";

/** 评论、提及或通知列表项 */
export interface ActivityMessage {
  id: string;
  user?: MessageUser;
  kind: ActivityMessageKind;
  /** 通用通知由服务端提供的动作文案 */
  action?: string;
  text: string;
  detail?: string;
  time: number;
  target?: MessageTarget;
  imageUrl?: string;
  resource?: MessageResource;
}

/** 消息分页结果 */
export interface MessagePage<T> {
  items: T[];
  more: boolean;
  cursor?: number;
}

/** 四类消息的未读数量 */
export type MessageUnreadCounts = Record<MessageCategory, number>;
