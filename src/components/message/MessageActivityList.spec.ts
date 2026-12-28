import { mount } from "@vue/test-utils";
import { expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";
import zhCN from "@/i18n/locales/zh-CN.json";
import { normalizeActivityMessages } from "@/utils/format/netease-message";
import MessageActivityList from "./MessageActivityList.vue";

const open = vi.fn();
vi.mock("./useMessageNavigation", () => ({ useMessageNavigation: () => ({ open }) }));

it("评论列表只显示回复和引用，点击仍可定位评论，通知保留资源卡片", async () => {
  const comment = {
    commentId: 987,
    content: "这条回复",
    beRepliedContent: "原评论",
    threadId: "R_SO_4_111",
    resourceJson: JSON.stringify({ id: 111, name: "测试歌曲" }),
  };
  const { items } = normalizeActivityMessages({ comments: [comment] }, "comment");
  const wrapper = mount(MessageActivityList, {
    props: { items, loading: false, loadingMore: false, error: "", more: false },
    global: {
      plugins: [createI18n({ legacy: false, locale: "zh-CN", messages: { "zh-CN": zhCN } })],
      stubs: {
        MessageAvatar: true,
        MessageResourceCard: { props: ["resource"], template: "<div>{{ resource.title }}</div>" },
        SLoading: true,
        SButton: true,
        IconLucideCircleAlert: true,
        IconLucideInbox: true,
      },
    },
  });
  try {
    expect(wrapper.text()).toContain(comment.content);
    expect(wrapper.text()).toContain(comment.beRepliedContent);
    expect(wrapper.text()).not.toContain("测试歌曲");
    await wrapper.get("article button[aria-label]").trigger("click");
    expect(open).toHaveBeenCalledWith({ kind: "song", id: "111", commentId: "987" }, "测试歌曲");

    const notices = normalizeActivityMessages({ notices: [{ notice: { comment } }] }, "notice");
    await wrapper.setProps({ items: notices.items });
    expect(wrapper.text()).toContain("测试歌曲");
  } finally {
    wrapper.unmount();
  }
});
