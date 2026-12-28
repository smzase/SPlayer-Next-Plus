import { createAndroidOption } from "../core/option";
import type { NeteaseModule } from "../core/types";

/**
 * 读取消息中分享或获赞的单期播客节目
 * @param query - 节目 ID
 * @param request - 网易云请求入口
 * @returns 节目详情和播放所需的歌曲信息
 */
const djProgramDetail: NeteaseModule = (query, request) =>
  request("/api/dj/program/detail", { id: query.id }, createAndroidOption(query));

export default djProgramDetail;
