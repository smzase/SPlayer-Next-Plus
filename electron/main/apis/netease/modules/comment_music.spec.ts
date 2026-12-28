import { describe, expect, it, vi } from "vitest";
import type { Query } from "../core/option";
import type { RequestFn } from "../core/types";
import commentFloor from "./comment_floor";
import commentMusic from "./comment_music";

describe("网易云资源评论", () => {
  it("歌曲评论首页由服务端选择推荐排序", async () => {
    const request = vi.fn().mockResolvedValue({ status: 200, body: {}, cookie: [] });

    await commentMusic({ id: "1" } satisfies Query, request as unknown as RequestFn);

    expect(request).toHaveBeenCalledWith(
      "/api/v2/resource/comments",
      { threadId: "R_SO_4_1", sortType: 0, pageNo: 1, pageSize: 20, cursor: "-1", showInner: true },
      expect.any(Object),
    );
  });

  it("按资源前缀请求歌单、专辑和播客评论", async () => {
    const request = vi.fn().mockResolvedValue({ status: 200, body: {}, cookie: [] });

    await commentMusic(
      { id: "2", type: "A_PL_0_" } satisfies Query,
      request as unknown as RequestFn,
    );
    await commentMusic(
      { id: "3", type: "R_AL_3_" } satisfies Query,
      request as unknown as RequestFn,
    );
    await commentMusic(
      { id: "4", type: "A_DJ_1_" } satisfies Query,
      request as unknown as RequestFn,
    );

    expect(request.mock.calls.map(([, data]) => data.threadId)).toEqual([
      "A_PL_0_2",
      "R_AL_3_3",
      "A_DJ_1_4",
    ]);
  });

  it("推荐首屏返回热门游标时按热门排序续页", async () => {
    const request = vi.fn().mockResolvedValue({ status: 200, body: {}, cookie: [] });
    await commentMusic(
      { id: "4", type: "A_PL_0_", sortType: 1, pageNo: 2, cursor: "normalHot#20" },
      request,
    );
    expect(request.mock.calls[0]?.[1]).toMatchObject({
      threadId: "A_PL_0_4",
      sortType: 2,
      pageNo: 2,
      cursor: "normalHot#20",
    });
  });

  it("热门评论和楼中楼沿用相同的歌单前缀，各自使用对应的游标", async () => {
    const request = vi.fn().mockResolvedValue({ status: 200, body: {}, cookie: [] });

    const target = { id: "4", type: "A_PL_0_" };
    await commentMusic({ ...target, sortType: 2, pageNo: 2, cursor: "next" }, request);
    await commentFloor({ ...target, parentCommentId: "123", time: 456, limit: 5 }, request);

    expect(request.mock.calls[0]?.[1]).toMatchObject({
      threadId: "A_PL_0_4",
      sortType: 2,
      pageNo: 2,
      cursor: "next",
    });
    expect(request.mock.calls[1]?.[1]).toEqual({
      threadId: "A_PL_0_4",
      parentCommentId: "123",
      time: 456,
      limit: 5,
    });
  });
});
