import { describe, expect, it } from "vitest";
import { messageLinkTarget, splitMessageLinks } from "./message-links";

describe("消息跳转地址", () => {
  it("识别客户端资源、评论线程和网易云网页路由", () => {
    expect(messageLinkTarget("orpheus://event?id=42&userId=18&commentId=77")).toEqual({
      kind: "event",
      id: "42",
      userId: "18",
      commentId: "77",
    });
    expect(messageLinkTarget("orpheus://comment?threadId=R_SO_4_123&commentId=456")).toEqual({
      kind: "song",
      id: "123",
      commentId: "456",
    });
    expect(messageLinkTarget("https://music.163.com/#/album?id=123")).toEqual({
      kind: "album",
      id: "123",
    });
    expect(messageLinkTarget("https://y.music.163.com/m/playlist?id=42")).toEqual({
      kind: "playlist",
      id: "42",
    });
  });

  it("忽略不支持的协议和无效参数，第三方网页只按外链处理", () => {
    expect(
      messageLinkTarget(
        "javascript:alert(1)",
        "file:///temp",
        "orpheus://openurl?url=file%3A%2F%2Ftemp",
      ),
    ).toBeUndefined();
    expect(messageLinkTarget("orpheus://song/0", "orpheus://album/abc")).toBeUndefined();
    const url = "https://example.com/song?id=10";
    expect(messageLinkTarget("orpheus://unsupported", url)).toEqual({ kind: "link", url });
  });
});

describe("私信链接拆分", () => {
  it("识别正文中的 HTTPS 链接", () => {
    expect(
      splitMessageLinks("查看权益到账，戳>https://music.163.com/g/vip-portal?nm_style=sbt"),
    ).toEqual([
      { type: "text", value: "查看权益到账，戳>" },
      { type: "link", value: "https://music.163.com/g/vip-portal?nm_style=sbt" },
    ]);
  });

  it("保留链接前后的换行和标点", () => {
    expect(splitMessageLinks("调查地址\n>>>http://welk.co/InMuaooGbY。\n感谢参与")).toEqual([
      { type: "text", value: "调查地址\n>>>" },
      { type: "link", value: "http://welk.co/InMuaooGbY" },
      { type: "text", value: "。\n感谢参与" },
    ]);
  });

  it("识别一条消息中的多个链接", () => {
    expect(splitMessageLinks("https://example.com/a 和 http://example.com/b")).toEqual([
      { type: "link", value: "https://example.com/a" },
      { type: "text", value: " 和 " },
      { type: "link", value: "http://example.com/b" },
    ]);
  });

  it("不把其他协议识别为链接", () => {
    expect(splitMessageLinks("javascript:alert(1)")).toEqual([
      { type: "text", value: "javascript:alert(1)" },
    ]);
  });
});
