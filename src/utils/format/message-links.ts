import type { MessageTarget } from "@/types/message";
import { isExternalUrl } from "@/utils/url";

export type MessageTextPart = { type: "text"; value: string } | { type: "link"; value: string };

const MESSAGE_URL_PATTERN = /https?:\/\/[^\s<>"']+/giu;
const TRAILING_PUNCTUATION_PATTERN = /[\]),.!?;:，。！？；：、）】》}”’…]+$/u;

const threadKinds = {
  R_SO_4: "song",
  R_AL_3: "album",
  A_PL_0: "playlist",
  A_DJ_1: "program",
} as const;

/**
 * 从评论线程还原资源，动态线程同时包含笔记和作者标识
 * @param threadId - 网易云评论线程
 * @param commentId - 消息指向的具体评论
 * @returns 可在应用内定位的资源
 */
export const messageThreadTarget = (
  threadId: string,
  commentId?: string,
): MessageTarget | undefined => {
  const focus = commentId && /^[1-9]\d*$/.test(commentId) ? { commentId } : {};
  const event = /^A_EV_2_([1-9]\d*)_([1-9]\d*)$/.exec(threadId);
  if (event) return { kind: "event", id: event[1], userId: event[2], ...focus };
  for (const [prefix, kind] of Object.entries(threadKinds)) {
    if (!threadId.startsWith(`${prefix}_`)) continue;
    const id = threadId.slice(prefix.length + 1);
    if (/^[1-9]\d*$/.test(id)) return { kind, id, ...focus };
  }
  return undefined;
};

/**
 * 将客户端分享链接转换为站内跳转，网页活动只允许打开 HTTP(S) 地址
 * @param values - 按优先级排列的客户端链接及网页备用地址
 * @returns 消息的点击目标
 */
export const messageLinkTarget = (...values: unknown[]): MessageTarget | undefined => {
  for (const value of values) {
    if (typeof value !== "string" || !URL.canParse(value)) continue;
    const url = new URL(value);
    const native = url.protocol === "orpheus:";
    if (!native && !isExternalUrl(value)) continue;
    if (!native && !["music.163.com", "y.music.163.com"].includes(url.hostname)) {
      return { kind: "link", url: value };
    }
    const path =
      !native && url.hash.startsWith("#/") ? new URL(url.origin + url.hash.slice(1)) : url;
    const segments = path.pathname.split("/").filter(Boolean);
    if (!native && segments[0] === "m") segments.shift();
    const name = native ? url.hostname.toLowerCase() : segments.shift();
    const params = path.searchParams;
    const commentId = params.get("commentId") || params.get("commentid") || undefined;
    const thread = messageThreadTarget(
      params.get("threadId") ?? (name === "comment" ? params.get("id") : null) ?? segments[0] ?? "",
      commentId,
    );
    if (thread) return thread;
    const id = params.get("id") || params.get("songId") || params.get("eventId") || segments[0];
    if (id && /^[1-9]\d*$/.test(id)) {
      const focus = commentId && /^[1-9]\d*$/.test(commentId) ? { commentId } : {};
      switch (name) {
        case "song":
        case "album":
        case "playlist":
        case "program":
          return { kind: name, id, ...focus };
        case "artist":
        case "user":
          return { kind: name, id };
        case "djradio":
        case "radio":
          return { kind: "radio", id };
        case "event": {
          const userId = params.get("userId") || params.get("uid") || segments[1];
          if (userId && /^[1-9]\d*$/.test(userId)) return { kind: "event", id, userId, ...focus };
          break;
        }
        case "mv":
          return { kind: "link", url: `https://music.163.com/#/mv?id=${id}` };
      }
    }
    if (!native) return { kind: "link", url: value };
    const web = params.get("url") || params.get("webUrl");
    if (isExternalUrl(web) && URL.canParse(web)) return { kind: "link", url: web };
  }
  return undefined;
};

/**
 * 将私信正文拆分为普通文本与 HTTP(S) 链接
 * @param text - 私信正文
 * @returns 保持原始顺序的文本片段
 */
export const splitMessageLinks = (text: string): MessageTextPart[] => {
  const parts: MessageTextPart[] = [];
  let cursor = 0;

  const pushText = (value: string): void => {
    if (!value) return;
    const previous = parts.at(-1);
    if (previous?.type === "text") previous.value += value;
    else parts.push({ type: "text", value });
  };

  for (const match of text.matchAll(MESSAGE_URL_PATTERN)) {
    const start = match.index;
    if (start === undefined) continue;
    const candidate = match[0];
    const url = candidate.replace(TRAILING_PUNCTUATION_PATTERN, "");
    if (!url) continue;

    pushText(text.slice(cursor, start));
    parts.push({ type: "link", value: url });
    pushText(candidate.slice(url.length));
    cursor = start + candidate.length;
  }

  pushText(text.slice(cursor));
  return parts.length > 0 ? parts : [{ type: "text", value: text }];
};
