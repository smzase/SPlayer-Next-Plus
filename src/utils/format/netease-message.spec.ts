import { describe, expect, it } from "vitest";
import {
  normalizeActivityMessages,
  normalizePrivateHistory,
  normalizePrivateThreads,
  normalizeUnreadCounts,
} from "./netease-message";

describe("picInfo private message", () => {
  it("parses direct picInfo", () => {
    const page = normalizePrivateHistory(
      {
        msgs: [
          {
            id: 4,
            fromUser: { userId: 1 },
            time: 3000,
            msg: JSON.stringify({
              type: 3,
              picInfo: { originUrl: "direct-picture", width: 1920, height: 1080 },
            }),
          },
        ],
      },
      1,
    );

    expect(page.items[0].image).toEqual({
      url: "direct-picture?param=640y640",
      width: 1920,
      height: 1080,
    });
  });

  it("parses wrapped string picinfo", () => {
    const page = normalizePrivateHistory(
      {
        msgs: [
          {
            id: 5,
            fromUser: { userId: 1 },
            time: 4000,
            msg: JSON.stringify({
              msg: JSON.stringify({
                type: 3,
                picinfo: JSON.stringify({
                  picUrl: "wrapped-picture",
                  width: 640,
                  height: 360,
                }),
              }),
            }),
          },
        ],
      },
      1,
    );

    expect(page.items[0].image).toEqual({
      url: "wrapped-picture?param=640y640",
      width: 640,
      height: 360,
    });
  });
});

describe("网易云消息格式化", () => {
  it("笔记点赞使用笔记作者，通知发送者仍是点赞用户", () => {
    const { items } = normalizeActivityMessages(
      {
        notices: [
          {
            noticeId: 52,
            time: 100,
            notice: JSON.stringify({
              type: 1,
              user: { userId: 23 },
              track: {
                id: 111,
                user: { userId: 7 },
                json: JSON.stringify({ msg: "笔记正文" }),
                pics: [{ squareUrl: "pic" }],
              },
            }),
          },
          {
            noticeId: 54,
            time: 90,
            notice: { type: 1, track: { id: 112, pics: [{ squareUrl: "cover" }] } },
          },
        ],
      },
      "notice",
      7,
    );
    expect(items[0]).toMatchObject({
      user: { userId: 23 },
      kind: "likedNote",
      text: "笔记正文",
      imageUrl: "pic?param=128y128",
      target: { kind: "event", id: "111", userId: "7" },
    });
    expect(items[1].target).toEqual({ kind: "event", id: "112", userId: "7" });
    expect(items[1].imageUrl).toBe("cover?param=128y128");
  });

  it("通用通知展示服务端动作并打开对应专辑", () => {
    const generalNotice = {
      actionDesc: "收藏了你的专辑",
      content: "新专辑",
      nativeUrl: "orpheus://album/38",
    };
    const [item] = normalizeActivityMessages(
      {
        notices: [{ notice: { type: 10, user: { userId: 8, nickname: "云音乐" }, generalNotice } }],
      },
      "notice",
    ).items;
    expect(item).toMatchObject({
      action: "收藏了你的专辑",
      text: "新专辑",
      target: { kind: "album", id: "38" },
    });
    expect(item.resource).toBeUndefined();
  });

  it.each([
    [2, "playlist", "subscribedPlaylist", "playlist"],
    [3, "playlist", "sharedPlaylist", "playlist"],
    [4, "program", "sharedProgram", "program"],
    [5, "program", "subscribedProgram", "program"],
    [7, "program", "likedProgram", "program"],
    [8, "djRadio", "subscribedRadio", "radio"],
  ] as const)("按原始通知编号 %i 区分 %s 互动", (type, field, kind, targetKind) => {
    const notice = { type, [field]: { id: 200, name: "标题", coverUrl: "cover" } };
    const [item] = normalizeActivityMessages({ notices: [{ notice }] }, "notice").items;
    expect(item).toMatchObject({
      kind,
      target: { kind: targetKind, id: "200" },
      resource: { title: "标题" },
    });
    expect(item.text).toBe("");
  });

  it("评论和点赞通知定位同一条楼中楼，保留所属资源信息", () => {
    const comment = {
      commentId: 987,
      parentCommentId: 765,
      beRepliedContent: "原评论",
      content: "这条回复",
      threadId: "R_SO_4_111",
      resourceType: 4,
      resourceJson: JSON.stringify({ id: 111, name: "歌曲", imgUrl: "cover", creator: "歌手" }),
    };
    const [item] = normalizeActivityMessages({ comments: [comment] }, "comment").items;
    expect(item.target).toEqual({ kind: "song", id: "111", commentId: "987" });
    expect(item.resource).toEqual({
      kind: "song",
      id: "111",
      title: "歌曲",
      imageUrl: "cover?param=128y128",
      subtitle: "歌手",
    });
    const [liked] = normalizeActivityMessages(
      { notices: [{ notice: { type: 6, comment } }] },
      "notice",
    ).items;
    expect(liked).toMatchObject({ kind: "likedComment", detail: "这条回复", target: item.target });
  });

  it("从 @我 的 JSON 解析笔记和专辑评论，优先定位评论所属的线程", () => {
    const comment = { commentId: 73, content: "@你", user: { userId: 9 } };
    const event = { id: 321, user: { userId: 12 }, json: JSON.stringify({ msg: "笔记" }) };
    const { items } = normalizeActivityMessages(
      {
        forwards: [
          { id: 1, type: 1, json: JSON.stringify(event) },
          { id: 2, type: 2, json: JSON.stringify({ comment, resource: event }) },
          {
            id: 3,
            type: 3,
            json: JSON.stringify({ comment, resourceType: 3, resource: { id: 77, name: "专辑" } }),
          },
          {
            id: 4,
            type: 3,
            json: JSON.stringify({
              comment: { ...comment, threadId: "A_EV_2_123_456" },
              resourceType: 4,
              resource: { id: 5 },
            }),
          },
        ],
      },
      "mention",
    );
    expect(items[0]).toMatchObject({
      kind: "mention",
      text: "笔记",
      target: { kind: "event", id: "321", userId: "12" },
    });
    expect(items[1]).toMatchObject({
      kind: "mentionComment",
      text: "@你",
      target: { kind: "event", id: "321", userId: "12", commentId: "73" },
    });
    expect(items[2].target).toEqual({ kind: "album", id: "77", commentId: "73" });
    expect(items[3].target).toEqual({ kind: "event", id: "123", userId: "456", commentId: "73" });
  });

  it("合并通知与关注数量并保留四类未读", () => {
    expect(
      normalizeUnreadCounts({ privateMsg: 2, comment: 3, forward: 4, notice: 5, follow: 1 }),
    ).toEqual({ private: 2, comment: 3, mention: 4, notice: 6 });
  });

  it("从私信会话中选择对方并解析 JSON 消息", () => {
    const page = normalizePrivateThreads(
      {
        more: true,
        msgs: [
          {
            id: 10,
            fromUser: { userId: 1, nickname: "我" },
            toUser: { userId: 2, nickname: "云小编", avatarUrl: "avatar" },
            lastMsg: JSON.stringify({ msg: "审核已经完成" }),
            lastMsgTime: 1234,
            newMsgCount: 2,
          },
        ],
      },
      1,
    );

    expect(page.more).toBe(true);
    expect(page.items[0]).toMatchObject({
      user: { userId: 2, nickname: "云小编" },
      lastMessage: "审核已经完成",
      unreadCount: 2,
    });
  });

  it("按时间排列私信历史并解析歌曲卡片", () => {
    const page = normalizePrivateHistory(
      {
        msgs: [
          {
            id: 2,
            fromUser: { userId: 2 },
            time: 2000,
            msg: JSON.stringify({
              msg: "分享一首歌",
              song: { name: "测试歌曲", artists: [{ name: "测试歌手" }], picUrl: "cover" },
            }),
          },
          { id: 1, fromUser: { userId: 1 }, time: 1000, msg: '{"msg":"你好"}' },
        ],
      },
      1,
    );

    expect(page.items.map((item) => item.id)).toEqual(["1", "2"]);
    expect(page.items[0].mine).toBe(true);
    expect(page.items[1].resource).toEqual({
      title: "测试歌曲",
      subtitle: "测试歌手",
      imageUrl: "cover?param=128y128",
    });
  });

  it("解析私信会话与历史中的图片消息", () => {
    const rawMessage = JSON.stringify({
      type: "image",
      msg: JSON.stringify({ picUrl: "picture", width: 1280, height: 720, msg: "截图" }),
    });
    const threads = normalizePrivateThreads(
      {
        msgs: [
          {
            fromUser: { userId: 2, nickname: "图片发送者" },
            toUser: { userId: 1, nickname: "我" },
            lastMsg: rawMessage,
            lastMsgTime: 2000,
          },
        ],
      },
      1,
    );
    const history = normalizePrivateHistory(
      { msgs: [{ id: 3, fromUser: { userId: 2 }, time: 2000, msg: rawMessage }] },
      1,
    );

    expect(threads.items[0]).toMatchObject({
      lastMessage: "截图",
      lastMessageIsImage: true,
    });
    expect(history.items[0].image).toEqual({
      url: "picture?param=640y640",
      width: 1280,
      height: 720,
    });
    expect(history.items[0].text).toBe("截图");
  });

  it("提取评论回复、原评论与资源名称", () => {
    const page = normalizeActivityMessages(
      {
        comments: [
          {
            resourceInfo: { name: "测试歌曲" },
            comment: {
              commentId: 7,
              user: { userId: 2, nickname: "回复者" },
              content: "这是回复",
              time: 3000,
              beReplied: [{ content: "这是原评论" }],
            },
          },
        ],
      },
      "comment",
    );

    expect(page.items[0]).toMatchObject({
      kind: "commentReply",
      text: "这是回复",
      detail: "这是原评论",
      resource: { title: "测试歌曲" },
    });
  });

  it("提取点赞通知中的原评论内容", () => {
    const page = normalizeActivityMessages(
      {
        notices: [
          {
            time: 4000,
            notice: JSON.stringify({
              type: 2,
              user: { userId: 2, nickname: "点赞用户" },
              comment: { commentId: 8, content: "终于等到苍新歌力！！！今晚我就……" },
            }),
          },
        ],
      },
      "notice",
    );

    expect(page.items[0]).toMatchObject({
      kind: "likedComment",
      detail: "终于等到苍新歌力！！！今晚我就……",
    });
    expect(page.items[0].resource).toBeUndefined();
  });
});
