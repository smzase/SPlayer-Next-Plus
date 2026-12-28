import { describe, expect, it } from "vitest";
import { normalizePrivateHistory, normalizePrivateThreads } from "./netease-message";

describe("私信资源卡片", () => {
  it("同时保留歌词审核正文、通用歌曲卡片和会话摘要", () => {
    const msg = JSON.stringify({
      type: 23,
      msg: "歌词翻译已经通过审核，获得200积分。",
      generalMsg: {
        title: "Deux Livres (TV size)",
        subTitle: "遠藤ナオキ",
        cover: "https://p1.music.126.net/song.jpg",
        nativeUrl: "orpheus://song/987?switch=true",
      },
    });
    const [item] = normalizePrivateHistory({ msgs: [{ msg }] }, 1).items;
    expect(item.text).toBe("歌词翻译已经通过审核，获得200积分。");
    expect(item.resource).toEqual({
      kind: "song",
      id: "987",
      title: "Deux Livres (TV size)",
      subtitle: "遠藤ナオキ",
      imageUrl: "https://p1.music.126.net/song.jpg?param=128y128",
    });
    expect(item.image).toBeUndefined();
    const [thread] = normalizePrivateThreads({ msgs: [{ lastMsg: msg }] }, 1).items;
    expect(thread.lastMessage).toBe(item.text);
  });

  it("解包字符串形式的会员权益卡片并保留带参数的封面和活动地址", () => {
    const url = "https://st.music.163.com/g/member?from=msg&level=5";
    const cover = "https://p1.music.126.net/vip.jpg?param=140y140";
    const generalMsg = JSON.stringify({
      title: "您有等级权益可领取",
      nativeUrl: `orpheus://openurl?url=${encodeURIComponent(url)}`,
      cover,
    });
    const [item] = normalizePrivateHistory(
      {
        msgs: [{ msg: JSON.stringify({ msg: "本月等级权益已更新", generalMsg }) }],
      },
      1,
    ).items;
    expect(item.text).toBe("本月等级权益已更新");
    expect(item.resource).toEqual({
      kind: "link",
      title: "您有等级权益可领取",
      url,
      imageUrl: cover,
    });
  });

  it("兼容推广链接、服务号资源和嵌套专辑，纯卡片无需重复输出标题", () => {
    const { items } = normalizePrivateHistory(
      {
        msgs: [
          {
            msg: {
              type: 12,
              title: "会员权益",
              promotionUrl: {
                text: "福利已更新",
                coverUrl: "vip",
                url: "https://music.163.com/g/vip",
              },
            },
          },
          {
            content: "审核通过",
            backgroundPicUrl: "bg",
            noticeAccountResourceInfo: {
              resourceType: 1,
              resourceId: 321,
              resourceTitle: "歌名",
              authorName: "歌手",
            },
          },
          {
            msg: {
              msg: JSON.stringify({
                album: { id: 987, name: "专辑", artist: { name: "歌手" }, picUrl: "abc" },
              }),
            },
          },
        ],
      },
      1,
    );
    expect(items[0]).toMatchObject({
      text: "福利已更新",
      resource: { title: "会员权益", kind: "link", imageUrl: "vip?param=128y128" },
    });
    expect(items[1]).toMatchObject({
      text: "审核通过",
      resource: {
        title: "歌名",
        subtitle: "歌手",
        kind: "song",
        id: "321",
        imageUrl: "bg?param=128y128",
      },
    });
    expect(items[2]).toMatchObject({
      text: "",
      resource: { title: "专辑", subtitle: "歌手", kind: "album", id: "987" },
    });
  });

  it("保留歌曲资源类型和 ID", () => {
    const page = normalizePrivateHistory(
      {
        msgs: [
          {
            id: 1,
            fromUser: { userId: 2 },
            time: 1000,
            msg: JSON.stringify({
              msg: "分享歌曲",
              song: { id: 101, name: "歌曲", artists: [{ name: "歌手" }] },
            }),
          },
        ],
      },
      1,
    );

    expect(page.items[0].resource).toMatchObject({ kind: "song", id: "101", title: "歌曲" });
  });

  it("保留专辑资源类型和 ID", () => {
    const page = normalizePrivateHistory(
      {
        msgs: [
          {
            id: 2,
            fromUser: { userId: 2 },
            time: 2000,
            msg: JSON.stringify({
              msg: "发布新专辑",
              album: { id: 202, name: "专辑", artist: { name: "歌手" } },
            }),
          },
        ],
      },
      1,
    );

    expect(page.items[0].resource).toMatchObject({ kind: "album", id: "202", title: "专辑" });
  });

  it("保留歌单资源类型和 ID", () => {
    const page = normalizePrivateHistory(
      {
        msgs: [
          {
            id: 3,
            fromUser: { userId: 2 },
            time: 3000,
            msg: JSON.stringify({
              msg: "分享歌单",
              playlist: { id: 303, name: "歌单", creator: { nickname: "用户" } },
            }),
          },
        ],
      },
      1,
    );

    expect(page.items[0].resource).toMatchObject({
      kind: "playlist",
      id: "303",
      title: "歌单",
    });
  });
});
