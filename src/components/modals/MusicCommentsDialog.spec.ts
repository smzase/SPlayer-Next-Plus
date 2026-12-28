import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, expect, it, vi } from "vitest";
import { createI18n } from "vue-i18n";
import { routerKey } from "vue-router";
import zhCN from "@/i18n/locales/zh-CN.json";
import MusicCommentsDialog from "./MusicCommentsDialog.vue";

const target = { kind: "playlist", id: "12", source: "netease", title: "测试歌单" };
vi.mock("@/stores/status", () => ({
  useStatusStore: () => ({ commentsOpen: true, commentsTarget: target }),
}));
vi.mock("@/stores/user", () => ({ useUserStore: () => ({ profile: { userId: 7 } }) }));
vi.mock("@/utils/voicePlayer", () => ({ stopVoice: vi.fn() }));
vi.mock("@/composables/useToast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

afterEach(() => vi.unstubAllGlobals());

it("预览和展开的楼中楼都能回复，提交时使用选中的子评论 ID", async () => {
  const preview = { id: "101", userName: "小雨", text: "预览回复" };
  const child = { id: "102", userName: "小雪", text: "另一条回复", likedCount: 0 };
  const parent = {
    id: "1",
    userName: "楼主",
    text: "主评论",
    reply: [preview],
    replyTotal: 2,
    hasMoreReply: true,
  };
  const sourceId = "builtin:netease";
  const reply = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("api", {
    comments: {
      sources: async () => [{ id: sourceId, name: "NCM", platform: "netease", sorts: ["new"] }],
      get: async () => ({ ok: true, data: { list: [parent], total: 1 } }),
      replies: async () => ({ ok: true, data: { list: [preview, child], hasMore: false } }),
      reply,
    },
  });
  const container = { template: "<div><slot /></div>" };
  const wrapper = mount(MusicCommentsDialog, {
    global: {
      plugins: [createI18n({ legacy: false, locale: "zh-CN", messages: { "zh-CN": zhCN } })],
      provide: { [routerKey as symbol]: {} },
      stubs: {
        SDialog: container,
        SCard: container,
        SContextMenu: container,
        SButton: { template: "<button><slot /></button>" },
        SVirtualList: {
          props: ["items"],
          methods: { scrollTo: vi.fn() },
          template: '<div><slot v-for="item in items" :item="item" /></div>',
        },
        MusicCommentEditorDialog: {
          props: ["open", "replyTo"],
          template: `<button v-if="open" class="submit" @click="$emit('submit', '收到')">{{ replyTo }}</button>`,
        },
        STabs: true,
        SPopselect: true,
        SLoading: true,
        FollowRichText: true,
        IconLucideMessageCircleOff: true,
        IconLucideUserRound: true,
        IconLucideChevronDown: true,
        IconLucideChevronUp: true,
      },
    },
  });
  try {
    await flushPromises();
    await wrapper.get('[aria-label="回复 小雨"]').trigger("click");
    expect(wrapper.get(".submit").text()).toBe("小雨");
    await wrapper.get(".submit").trigger("click");
    await flushPromises();
    await wrapper
      .findAll("button")
      .find((button) => button.text() === "展开 2 条回复")!
      .trigger("click");
    await flushPromises();
    await wrapper.get('[aria-label="回复 小雪"]').trigger("click");
    expect(wrapper.get(".submit").text()).toBe("小雪");
    await wrapper.get(".submit").trigger("click");
    await flushPromises();
    expect(reply.mock.calls).toEqual([
      [{ target, sourceId, commentId: preview.id, content: "收到" }],
      [{ target, sourceId, commentId: child.id, content: "收到" }],
    ]);
  } finally {
    wrapper.unmount();
  }
});
