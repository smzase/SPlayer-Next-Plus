import { createI18n } from "vue-i18n";
import { describe, expect, it } from "vitest";
import enUS from "./en-US.json";
import zhCN from "./zh-CN.json";

describe("消息中心中文文案", () => {
  it("保留完整中文而不是编码替换字符", () => {
    expect(zhCN.messages.title).toBe("消息");
    expect(zhCN.messages.tabs).toEqual({
      private: "私信",
      comment: "评论",
      mention: "{'@'}我",
      notice: "通知",
    });
    expect(zhCN.messages.markAllReadDone).toBe("所有消息已标记为已读");
    expect(JSON.stringify(zhCN.messages)).not.toContain("??");
  });

  it("可由 Vue I18n 编译包含 @ 的标签和笔记回复提示", () => {
    const i18n = createI18n({
      legacy: false,
      locale: "zh-CN",
      messages: { "zh-CN": zhCN, "en-US": enUS },
    });

    expect(i18n.global.t("messages.tabs.mention")).toBe("@我");
    expect(i18n.global.t("comments.editor.replyingTo", { name: "小雨" })).toBe("正在回复 @小雨");
    i18n.global.locale.value = "en-US";
    expect(i18n.global.t("comments.editor.replyingTo", { name: "Rain" })).toBe("Replying to @Rain");
  });
});
