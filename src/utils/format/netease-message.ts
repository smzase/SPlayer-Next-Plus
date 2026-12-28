import type {
  ActivityMessage,
  ActivityMessageKind,
  MessageCategory,
  MessagePage,
  MessageImage,
  MessageResource,
  MessageTarget,
  MessageUnreadCounts,
  MessageUser,
  PrivateChatMessage,
  PrivateMessageThread,
} from "@/types/message";
import { messageLinkTarget, messageThreadTarget } from "./message-links";
import { normalizeFollowPost } from "./netease-event";
import { withPicSize } from "./netease";

type RawRecord = Record<string, unknown>;

const asRecord = (value: unknown): RawRecord | undefined =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as RawRecord)
    : undefined;

const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const parseRecord = (value: unknown): RawRecord | undefined => {
  const direct = asRecord(value);
  if (direct) return direct;
  if (typeof value !== "string" || !value.trim().startsWith("{")) return undefined;
  try {
    return asRecord(JSON.parse(value));
  } catch {
    return undefined;
  }
};

const firstRecord = (...values: unknown[]): RawRecord | undefined => {
  for (const value of values) {
    const record = parseRecord(value);
    if (record) return record;
  }
  return undefined;
};

const firstString = (...values: unknown[]): string => {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
};

const firstNumber = (...values: unknown[]): number => {
  for (const value of values) {
    const number =
      typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
    if (Number.isFinite(number)) return number;
  }
  return 0;
};

const isMore = (value: unknown): boolean => value === true || value === 1 || value === "true";

const toUser = (value: unknown): MessageUser | undefined => {
  const user = parseRecord(value);
  if (!user) return undefined;
  const userId = firstNumber(user.userId, user.id);
  const nickname = firstString(user.nickname, user.name);
  if (!userId && !nickname) return undefined;
  const avatarUrl = withPicSize(firstString(user.avatarUrl, user.avatar, user.picUrl), 96);
  return { userId, nickname, ...(avatarUrl ? { avatarUrl } : {}) };
};

const artistNames = (value: unknown): string =>
  asArray(value)
    .map((item) => firstString(asRecord(item)?.name))
    .filter(Boolean)
    .join(" / ");

type ResourceKind = Exclude<MessageTarget["kind"], "link">;
const cardFields = {
  song: "song",
  album: "album",
  playlist: "playlist",
  artist: "artist",
  program: "program",
  djRadio: "radio",
  radio: "radio",
} as const;

/**
 * 保留字符串形式的资源标识，避免长 ID 经浮点数转换后丢失精度
 * @param values - 同一标识的可选字段
 * @returns 有效的标识或空串
 */
const firstId = (...values: unknown[]): string => {
  for (const value of values) {
    if (typeof value !== "number" && typeof value !== "string") continue;
    const id = String(value).trim();
    if (/^[1-9]\d*$/.test(id)) return id;
  }
  return "";
};

/**
 * 解析评论关联资源的类型，数字沿用网易云评论线程的资源编号
 * @param value - 资源类型名或编号
 * @returns 可识别的站内资源类型
 */
const resourceKind = (value: unknown): ResourceKind | undefined => {
  switch (String(value).toLowerCase()) {
    case "0":
    case "playlist":
    case "songlist":
      return "playlist";
    case "1":
    case "program":
    case "djprogram":
      return "program";
    case "2":
    case "event":
    case "note":
      return "event";
    case "3":
    case "album":
      return "album";
    case "4":
    case "track":
    case "music":
    case "song":
      return "song";
    case "artist":
      return "artist";
    case "14":
    case "djradio":
    case "radio":
      return "radio";
    case "user":
      return "user";
  }
  return undefined;
};

/**
 * 将结构化卡片及其客户端链接转换为可点击的消息目标
 * @param resource - 卡片原始内容
 * @param kind - 外层字段确定的资源类型
 * @param ownerId - 自己收到笔记点赞通知时的作者 ID
 * @returns 站内资源或可访问的网页
 */
const resourceTarget = (
  resource: RawRecord,
  kind?: ResourceKind,
  ownerId?: number,
): MessageTarget | undefined => {
  if (kind === "event") {
    const thread = messageThreadTarget(
      firstString(resource.threadId, asRecord(resource.info)?.threadId),
    );
    if (thread?.kind === "event") return thread;
  }
  const id = firstId(
    resource.id,
    resource.resourceId,
    resource.songId,
    resource.albumId,
    resource.playlistId,
    resource.eventId,
    kind === "user" && resource.userId,
  );
  if (id && kind) {
    if (kind !== "event") return { kind, id };
    const userId = firstId(
      asRecord(resource.user)?.userId,
      resource.userId,
      resource.eventUserId,
      resource.resourceUserId,
      ownerId,
    );
    if (userId) return { kind, id, userId };
  }
  return messageLinkTarget(
    resource.nativeUrl,
    resource.orpheusUrl,
    resource.targetUrl,
    resource.resourceUrl,
    resource.url,
    resource.webUrl,
    resource.webviewUrl,
  );
};

/**
 * 提取私信和互动消息共用的资源卡片
 * @param value - 卡片对象或嵌套 JSON
 * @param kind - 由消息字段确定的资源类型
 * @returns 标题、封面、作者和跳转目标
 */
const toResource = (value: unknown, kind?: ResourceKind): MessageResource | undefined => {
  const resource = parseRecord(value);
  if (!resource) return undefined;
  const title = firstString(
    resource.name,
    resource.title,
    resource.resourceTitle,
    resource.resourceName,
    resource.resName,
    resource.nickname,
  );
  if (!title) return undefined;
  const album = firstRecord(resource.album, resource.al);
  const subtitle = firstString(
    resource.subTitle,
    resource.subtitle,
    resource.authorName,
    parseRecord(resource.artist)?.name,
    artistNames(resource.artists),
    artistNames(resource.ar),
    asRecord(resource.dj)?.nickname,
    asRecord(resource.creator)?.nickname,
    resource.creator,
    resource.description,
  );
  const cover = firstString(
    resource.picUrl,
    resource.coverImgUrl,
    resource.coverUrl,
    resource.cover,
    resource.imgUrl,
    resource.imageUrl,
    resource.avatarUrl,
    resource.img1v1Url,
    album?.picUrl,
    album?.coverImgUrl,
  );
  const imageUrl = cover.includes("?") ? cover : withPicSize(cover, 128);
  const resolved =
    kind ?? resourceKind(resource.resourceType ?? firstString(resource.type, resource.kind));
  const target = resourceTarget(resource, resolved);
  return {
    title,
    ...(subtitle && subtitle !== title ? { subtitle } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    ...target,
  };
};

/**
 * 识别私信中的分享、通用、推广及服务号卡片
 * @param payload - 解包后的一层消息
 * @param outerKind - 外层消息指定的资源类型
 * @returns 当前层提供的资源摘要
 */
const messageCard = (payload: RawRecord, outerKind?: ResourceKind): MessageResource | undefined => {
  for (const [field, kind] of Object.entries(cardFields)) {
    const card = toResource(payload[field], kind);
    if (card) return card;
  }
  const promotion = parseRecord(payload.promotionUrl);
  const direct =
    toResource(
      promotion && {
        ...promotion,
        title: firstString(promotion.title, payload.title, promotion.text),
      },
    ) ??
    toResource(
      payload.resource,
      resourceKind(payload.resourceType ?? firstString(payload.type)) ?? outerKind,
    );
  if (direct) return direct;
  const notice = parseRecord(payload.noticeAccountResourceInfo);
  if (notice) {
    const type = Number(notice.resourceType);
    const id = firstId(notice.resourceId);
    return toResource(
      {
        ...notice,
        resourceType: undefined,
        cover: notice.cover ?? payload.backgroundPicUrl,
        url: type === 2 && id ? `https://music.163.com/#/mv?id=${id}` : notice.url,
      },
      type === 1 ? "song" : undefined,
    );
  }
  const type = Number(payload.type);
  if (type === 10) return toResource(payload.user, "user");
  const sharedComment = parseRecord(payload.comment);
  if (sharedComment && type === 15) {
    const { target, resource } = commentDestination(sharedComment, payload);
    const title = firstString(sharedComment.content, resource?.title);
    if (title) return { title, subtitle: resource?.title, imageUrl: resource?.imageUrl, ...target };
  }
  const event = firstRecord(payload.activity, payload.event);
  if (event) {
    const post = normalizeFollowPost(event, 0);
    const title = firstString(post?.text, post?.resource?.title, event.title, post?.user.name);
    if (title)
      return {
        title,
        subtitle: post?.user.name,
        imageUrl:
          post?.resource?.cover ?? post?.images[0]?.url.replace("?param=720y720", "?param=128y128"),
        ...resourceTarget(event, "event"),
      };
  }
  const video = firstRecord(payload.mv, payload.video, payload.topic);
  if (video) {
    const id = firstString(video.vid) || firstId(video.id);
    const path = payload.mv ? "mv" : payload.topic ? "topic" : "video";
    const url = id ? `https://music.163.com/#/${path}?id=${encodeURIComponent(id)}` : undefined;
    return toResource({
      ...video,
      title: firstString(video.title, video.mainTitle),
      url: video.url ?? url,
    });
  }
  return undefined;
};

const toImage = (...values: unknown[]): MessageImage | undefined => {
  for (const value of values) {
    const image = parseRecord(value);
    if (!image) continue;
    const url = withPicSize(
      firstString(image.picUrl, image.imageUrl, image.originUrl, image.url),
      640,
    );
    if (!url) continue;
    const width = firstNumber(image.width, image.w);
    const height = firstNumber(image.height, image.h);
    return {
      url,
      ...(width > 0 ? { width } : {}),
      ...(height > 0 ? { height } : {}),
    };
  }
  return undefined;
};

const plainString = (value: unknown): string =>
  typeof value === "string" && !parseRecord(value) ? value.trim() : "";

/**
 * 解包历史消息与会话摘要，保留正文、图片及可同时出现的分享卡片
 * @param value - 原始消息体
 * @returns 消息气泡的展示内容
 */
const payloadDetails = (
  value: unknown,
): Pick<PrivateChatMessage, "text" | "resource" | "image"> => {
  const payload = parseRecord(value);
  if (!payload) return { text: plainString(value) };
  const general = firstRecord(payload.generalMsg, payload.generalMessage, payload.generalInfo);
  const content = firstRecord(general?.content, payload.content);
  const nested = firstRecord(payload.msg, payload.message, content?.msg, content?.message);
  const layers = [payload, general, content, nested];
  const outerKind = resourceKind(payload.resourceType ?? firstString(payload.type));
  let resource: MessageResource | undefined;
  let image: MessageImage | undefined;
  for (const layer of layers) {
    if (!layer) continue;
    resource ??= messageCard(layer, outerKind);
    image ??= toImage(
      layer.image,
      layer.pic,
      layer.photo,
      layer.picture,
      layer.picInfo,
      layer.picinfo,
      layer.imageInfo,
    );
  }
  resource ??=
    toResource(general) ?? toResource(firstRecord(nested?.generalMsg, content?.generalMsg));
  if (!resource) image ??= toImage(nested, payload);
  const text = firstString(
    plainString(nested?.msg),
    nested?.text,
    plainString(nested?.message),
    plainString(payload.msg),
    plainString(payload.content),
    payload.text,
    plainString(payload.message),
    plainString(general?.msg),
    general?.text,
    plainString(content?.msg),
    content?.text,
    parseRecord(payload.promotionUrl)?.text,
  );
  return {
    text,
    ...(resource ? { resource } : {}),
    ...(image ? { image } : {}),
  };
};

const findOtherUser = (raw: RawRecord, currentUserId: number): MessageUser => {
  const from = toUser(raw.fromUser);
  const to = toUser(raw.toUser);
  if (from?.userId === currentUserId && to) return to;
  if (to?.userId === currentUserId && from) return from;
  return from ?? to ?? { userId: 0, nickname: "" };
};

const listFrom = (body: RawRecord, ...keys: string[]): unknown[] => {
  for (const key of keys) {
    const value = body[key];
    if (Array.isArray(value)) return value;
  }
  const data = asRecord(body.data);
  if (data) {
    for (const key of keys) {
      const value = data[key];
      if (Array.isArray(value)) return value;
    }
  }
  return Array.isArray(body.data) ? body.data : [];
};

const pageCursor = (times: number[]): number | undefined => {
  const positive = times.filter((time) => time > 0);
  return positive.length ? Math.min(...positive) : undefined;
};

/** 将 `/pl/count` 返回值转换为四类未读数量 */
export const normalizeUnreadCounts = (value: unknown): MessageUnreadCounts => {
  const body = asRecord(value) ?? {};
  return {
    private: Math.max(0, firstNumber(body.privateMsg, body.msg, body.privateMessage)),
    comment: Math.max(0, firstNumber(body.comment, body.comments)),
    mention: Math.max(0, firstNumber(body.forward, body.forwards, body.at)),
    notice:
      Math.max(0, firstNumber(body.notice, body.notices)) +
      Math.max(0, firstNumber(body.follow, body.follows)),
  };
};

/**
 * 转换私信会话列表
 * @param value - 网易云原始响应
 * @param currentUserId - 当前登录用户 ID
 * @returns 会话摘要和分页状态
 */
export const normalizePrivateThreads = (
  value: unknown,
  currentUserId: number,
): MessagePage<PrivateMessageThread> => {
  const body = asRecord(value) ?? {};
  const items = listFrom(body, "msgs", "messages").flatMap((value, index) => {
    const raw = asRecord(value);
    if (!raw) return [];
    const user = findOtherUser(raw, currentUserId);
    const payload = payloadDetails(raw.lastMsg ?? raw.msg);
    const lastMessageTime = firstNumber(raw.lastMsgTime, raw.time, raw.updateTime);
    return [
      {
        id: String(raw.id ?? `${user.userId}-${lastMessageTime}-${index}`),
        user,
        lastMessage: payload.text || payload.resource?.title || "",
        lastMessageTime,
        unreadCount: Math.max(0, firstNumber(raw.newMsgCount, raw.unreadCount)),
        ...(payload.image ? { lastMessageIsImage: true } : {}),
      },
    ];
  });
  return { items, more: isMore(body.more) };
};

/**
 * 转换私信历史
 * @param value - 网易云原始响应
 * @param currentUserId - 当前登录用户 ID
 * @returns 按发送时间排序的消息和翻页游标
 */
export const normalizePrivateHistory = (
  value: unknown,
  currentUserId: number,
): MessagePage<PrivateChatMessage> => {
  const body = asRecord(value) ?? {};
  const items = listFrom(body, "msgs", "messages")
    .flatMap((value, index) => {
      const raw = asRecord(value);
      if (!raw) return [];
      const fromUserId = firstNumber(asRecord(raw.fromUser)?.userId, raw.fromUserId);
      const time = firstNumber(raw.time, raw.sendTime);
      const payload = payloadDetails(raw.msg ?? raw.message ?? raw);
      const resource = payload.resource ?? messageCard(raw) ?? toResource(raw.generalMsg);
      return [
        {
          id: String(raw.id ?? raw.msgId ?? raw.messageId ?? `${fromUserId}-${time}-${index}`),
          fromUserId,
          mine: fromUserId === currentUserId,
          text: payload.text,
          time,
          ...(resource ? { resource } : {}),
          ...(payload.image ? { image: payload.image } : {}),
        },
      ];
    })
    .sort((a, b) => a.time - b.time);
  return { items, more: isMore(body.more), cursor: pageCursor(items.map((item) => item.time)) };
};

/**
 * 对照通知携带的对象判断动作，网易云通知中的 track 指笔记
 * @param category - 消息分类
 * @param notice - 解包后的通知
 * @param comment - 消息涉及的评论
 * @returns 列表动作文案键
 */
const activityKind = (
  category: Exclude<MessageCategory, "private">,
  notice: RawRecord,
  comment?: RawRecord,
): ActivityMessageKind => {
  if (category === "comment") return "commentReply";
  if (category === "mention" || Number(notice.forwardType) > 0)
    return comment ? "mentionComment" : "mention";
  if (comment) return "likedComment";
  // 通知接口返回原始动作编号，和客户端内部合并私信后的类型编号不同
  const type = Number(notice.type);
  if (notice.track || notice.event || notice.note) return "likedNote";
  if (notice.program) {
    if (type === 4) return "sharedProgram";
    if (type === 5) return "subscribedProgram";
    return "likedProgram";
  }
  if (notice.djRadio) return "subscribedRadio";
  if (notice.playlist) return type === 3 ? "sharedPlaylist" : "subscribedPlaylist";
  if (notice.topic) return "likedTopic";
  if (type === 1) return "likedNote";
  if (type === 6) return "likedComment";
  if (type === 7) return "likedProgram";
  return "notice";
};

/**
 * 合并消息外层、评论及原资源的信息，优先采用评论本身的线程
 * @param comment - 点击后要定位的评论
 * @param context - 消息中的资源上下文
 * @param fallback - 消息正文或链接提供的资源目标
 * @returns 具体评论和对应资源卡片的独立跳转目标
 */
const commentDestination = (comment: RawRecord, context: RawRecord, fallback?: MessageTarget) => {
  const info = {
    ...firstRecord(context.resource, comment.resourceInfo, context.resourceInfo),
    ...firstRecord(comment.resourceJson, context.resourceJson),
  };
  const id = firstId(comment.commentId, comment.id, context.commentId);
  const thread = firstString(
    comment.threadId,
    context.threadId,
    info.threadId,
    info.commentThreadId,
    asRecord(info.info)?.threadId,
  );
  const kind = resourceKind(comment.resourceType ?? context.resourceType ?? info.resourceType);
  const resource = {
    ...info,
    id: firstId(info.id, info.resourceId, comment.resourceId, context.resourceId, comment.eventId),
    resourceUserId: firstId(info.resourceUserId, comment.resourceUserId, context.resourceUserId),
    resourceName: firstString(info.resourceName, comment.resourceName, context.resourceName),
    imgUrl: firstString(info.imgUrl, comment.resourceImgUrl, context.resourceImgUrl),
  };
  const card = toResource(resource, kind);
  const base =
    messageThreadTarget(thread) ??
    resourceTarget(resource, kind) ??
    messageLinkTarget(comment.orpheusUrl, comment.webviewUrl) ??
    fallback;
  const canFocus = base && ["song", "album", "playlist", "program", "event"].includes(base.kind);
  const target = canFocus && id ? { ...base, commentId: id } : base;
  return { target, resource: card && base?.kind ? { ...card, ...base } : card };
};

/**
 * 转换评论、提及和通知列表
 * @param value - 网易云原始响应
 * @param category - 消息分类
 * @param currentUserId - 笔记点赞通知省略作者时使用的当前用户 ID
 * @returns 包含点击目标的互动消息页
 */
export const normalizeActivityMessages = (
  value: unknown,
  category: Exclude<MessageCategory, "private">,
  currentUserId?: number,
): MessagePage<ActivityMessage> => {
  const body = asRecord(value) ?? {};
  const keys =
    category === "comment"
      ? ["comments"]
      : category === "mention"
        ? ["forwards", "events"]
        : ["notices"];
  const items: ActivityMessage[] = listFrom(body, ...keys).flatMap((value, index) => {
    const raw = asRecord(value);
    if (!raw) return [];
    const notice = firstRecord(raw.notice) ?? raw;
    const forward = firstRecord(notice.forwardJson, raw.json);
    const context = forward ?? notice;
    const comment =
      firstRecord(notice.comment, context.comment) ??
      (category === "comment" || notice.commentId ? notice : undefined);
    const kind = activityKind(category, notice, comment);
    const event = firstRecord(
      notice.track,
      notice.event,
      notice.note,
      context.event,
      kind === "mention" ? (forward?.id || forward?.eventId ? forward : raw) : undefined,
      kind === "mentionComment" && Number(raw.forwardType ?? raw.type) === 2
        ? context.resource
        : undefined,
    );
    const user =
      toUser(raw.user) ??
      toUser(raw.fromUser) ??
      toUser(notice.user) ??
      toUser(comment?.user) ??
      toUser(event?.user);
    const quoted = firstRecord(asArray(comment?.beReplied)[0], raw.beReplied);
    const general = firstRecord(notice.generalNotice);
    const ownerId = kind === "likedNote" ? currentUserId : undefined;
    const note = event && resourceTarget(event, "event", ownerId);
    const post = normalizeFollowPost(
      event && !event.user && note?.kind === "event"
        ? { ...event, user: { userId: note.userId } }
        : event,
      currentUserId ?? 0,
    );
    const payload = payloadDetails(firstRecord(event?.json) ?? general ?? context);
    const text = firstString(
      kind !== "likedComment" && comment?.content,
      raw.content,
      raw.forwards,
      context.forward,
      post?.text,
      payload.text,
      notice.message,
      notice.text,
      general?.content,
    );
    const detail =
      kind === "likedComment"
        ? firstString(comment?.content, notice.commentContent)
        : firstString(
            raw.beRepliedContent,
            comment?.beRepliedContent,
            quoted?.content,
            raw.repliedContent,
            general?.description,
          );
    const link = messageLinkTarget(
      raw.orpheusUrl,
      context.orpheusUrl,
      context.targetUrl,
      notice.targetUrl,
      raw.targetUrl,
      general?.nativeUrl,
      general?.url,
      raw.webviewUrl,
      context.webviewUrl,
    );
    const card = payload.resource ?? toResource(raw.resourceInfo);
    let base = note ?? link ?? (card?.kind ? card : undefined);
    if (!base) {
      for (const [field, kind] of Object.entries(cardFields)) {
        const resource = parseRecord(context[field]);
        if (resource) base = resourceTarget(resource, kind);
        if (base) break;
      }
    }
    const destination = comment && commentDestination(comment, context, base);
    const target = destination?.target ?? base;
    const resource = destination?.resource ?? card;
    const action = firstString(general?.actionDesc);
    const time = firstNumber(
      raw.time,
      raw.updateTime,
      comment?.time,
      event?.eventTime,
      notice.time,
    );
    const imageUrl =
      post?.images[0]?.url.replace("?param=720y720", "?param=128y128") ?? post?.resource?.cover;
    return [
      {
        id: String(
          raw.noticeId ??
            raw.forwardId ??
            raw.id ??
            comment?.commentId ??
            `${category}-${time}-${index}`,
        ),
        ...(user ? { user } : {}),
        kind,
        text,
        ...(action ? { action } : {}),
        ...(detail ? { detail } : {}),
        time,
        ...(target ? { target } : {}),
        ...(imageUrl && !resource ? { imageUrl } : {}),
        ...(resource ? { resource } : {}),
      },
    ];
  });
  return { items, more: isMore(body.more), cursor: pageCursor(items.map((item) => item.time)) };
};
