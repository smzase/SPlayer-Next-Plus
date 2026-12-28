import { expect, it, vi } from "vitest";
import { callNetease } from "@main/apis/netease";
import type { CommentQuery } from "@shared/types/comment";
import type { Track } from "@shared/types/player";
import { getComments } from "./index";

vi.mock("@main/apis/netease", () => ({ callNetease: vi.fn() }));
vi.mock("@main/plugins/registry", () => ({}));
vi.mock("@main/plugins/router", () => ({}));
vi.mock("@main/utils/logger", () => ({}));

const track: Track = { id: "15", source: "netease", title: "测试歌曲", artists: [], duration: 0 };
const query: CommentQuery = {
  sourceId: "builtin:netease",
  target: { kind: "song", source: "netease", id: track.id, title: track.title, track },
  sort: "recommended",
  page: 1,
  limit: 20,
};

it.each([
  { sortType: 1, cursor: "20" },
  { sortType: 99, cursor: "1798301887507" },
])("从通知定位评论后按服务端选择的排序 $sortType 翻页", async ({ sortType, cursor }) => {
  const comment = { commentId: 123, threadId: "R_SO_4_15", content: "被点赞的评论" };
  vi.mocked(callNetease)
    .mockResolvedValueOnce({
      status: 200,
      body: { code: 200, data: { sortType, cursor, hasMore: true, comments: [] } },
    })
    .mockResolvedValueOnce({ status: 200, body: { code: 200, data: comment } })
    .mockResolvedValueOnce({ status: 200, body: { code: 200, data: { hasMore: false } } });

  const page = await getComments({ ...query, focusCommentId: "123" });
  expect(callNetease).toHaveBeenNthCalledWith(
    1,
    "comment_music",
    expect.objectContaining({ sortType: undefined, cursor: "-1" }),
  );
  expect(page.list[0]).toMatchObject({ id: "123", text: comment.content });
  await getComments({ ...query, page: 2, cursor: page.nextCursor });
  expect(callNetease).toHaveBeenLastCalledWith(
    "comment_music",
    expect.objectContaining({ pageNo: 2, sortType, cursor }),
  );
});
