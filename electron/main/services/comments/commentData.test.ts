import test from "node:test";
import assert from "node:assert/strict";

import {
  buildCommentSources,
  normalizeNeteaseCommentPage,
  normalizeNeteaseCommentReplies,
  normalizeNeteaseMutationComment,
} from "./data";

test("normalizeNeteaseCommentPage maps hot and latest Netease comments to the shared shape", () => {
  const page = normalizeNeteaseCommentPage(
    {
      total: 2,
      hotComments: [
        {
          commentId: 101,
          content: "hot text",
          time: 1710000000000,
          likedCount: 9,
          liked: true,
          ipLocation: { location: "北京" },
          user: {
            userId: 1,
            nickname: "Hot User",
            avatarUrl: "https://example.com/avatar.jpg",
          },
          beReplied: [
            {
              beRepliedCommentId: 99,
              content: "reply text",
              user: { userId: 2, nickname: "Reply User", avatarUrl: "" },
            },
          ],
        },
      ],
      comments: [
        {
          commentId: "202",
          content: "new text",
          time: 1710000001000,
          likedCount: 3,
          user: { userId: "3", nickname: "New User", avatarUrl: "" },
        },
      ],
    },
    "R_SO_4_1",
    2,
    20,
  );

  assert.equal(page.total, 2);
  assert.equal(page.page, 2);
  assert.equal(page.limit, 20);
  assert.deepEqual(page.list[0], {
    id: "101",
    userId: "1",
    userName: "Hot User",
    avatar: "https://example.com/avatar.jpg",
    text: "hot text",
    time: 1710000000000,
    location: "北京",
    likedCount: 9,
    liked: true,
    reply: [
      {
        id: "99",
        userId: "2",
        userName: "Reply User",
        text: "reply text",
      },
    ],
  });
});

test("歌单语音评论保留主创标识、点赞状态和回复游标，过滤其他资源", () => {
  const comment = {
    commentId: 100,
    threadId: "A_PL_0_123",
    liked: true,
    tag: { extDatas: [{ type: 4, text: "主创说" }] },
    contentResource: { resourceType: 1014, url: "http://example.com/voice", duration: 3 },
    voiceExt: { asrText: "语音转写" },
    showFloorComment: { replyCount: 3, comments: [{ commentId: 101, content: "楼中楼" }] },
  };
  const page = normalizeNeteaseCommentPage(
    {
      data: {
        comments: [comment, { ...comment, threadId: "R_SO_4_123" }],
        hasMore: true,
        cursor: "next",
        totalCount: 8,
      },
    },
    comment.threadId,
    1,
    2,
  );
  assert.equal(page.list.length, 1);
  assert.equal(page.nextCursor, "next");
  assert.equal(page.list[0].liked, true);
  assert.equal(page.list[0].isCreator, true);
  assert.deepEqual(page.list[0].badges, ["主创说"]);
  assert.equal(page.list[0].hasMoreReply, true);
  assert.deepEqual(page.list[0].voice, {
    url: "https://example.com/voice",
    duration: 3000,
    transcript: "语音转写",
  });
  const replies = normalizeNeteaseCommentReplies({
    data: {
      comments: comment.showFloorComment.comments,
      hasMore: true,
      time: 456,
    },
  });
  assert.equal(replies.nextCursor, "456");
  assert.deepEqual(replies.list, page.list[0].reply);
});

test("buildCommentSources includes builtin Netease and plugin sources with search and comment actions", () => {
  const sources = buildCommentSources([
    {
      manifest: { id: "plugin-a", name: "Plugin A" },
      enabled: true,
      status: {
        state: "ready",
        sources: {
          tx: { name: "QQ", actions: ["musicSearch", "musicComment"] },
          bad: { name: "No Search", actions: ["musicComment"] },
        },
      },
    },
    {
      manifest: { id: "plugin-b", name: "Plugin B" },
      enabled: false,
      status: {
        state: "ready",
        sources: {
          kg: { name: "KG", actions: ["musicSearch", "musicComment"] },
        },
      },
    },
  ]);

  assert.deepEqual(
    sources.map((source) => ({ id: source.id, name: source.name, kind: source.kind })),
    [
      { id: "builtin:netease", name: "NCM", kind: "builtin" },
      { id: "plugin:plugin-a:tx", name: "QQ", kind: "plugin" },
    ],
  );
  assert.deepEqual(
    sources.map((source) => source.sorts),
    [
      ["recommended", "hot", "new"],
      ["hot", "new"],
    ],
  );
});

test("normalizeNeteaseMutationComment reads direct and nested mutation responses", () => {
  assert.deepEqual(
    normalizeNeteaseMutationComment({
      code: 200,
      comment: {
        commentId: 301,
        content: "new comment",
        time: 1710000002000,
        user: { userId: 4, nickname: "Current User" },
      },
    }),
    {
      id: "301",
      userId: "4",
      userName: "Current User",
      text: "new comment",
      time: 1710000002000,
    },
  );

  assert.equal(
    normalizeNeteaseMutationComment({
      code: 200,
      data: {
        comment: {
          commentId: 302,
          content: "reply comment",
          user: { userId: 4, nickname: "Current User" },
        },
      },
    })?.id,
    "302",
  );
});
