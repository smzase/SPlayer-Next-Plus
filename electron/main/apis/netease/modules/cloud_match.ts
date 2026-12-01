/**
 * 云盘歌曲信息匹配纠正
 * @param query - 包含用户 ID、云盘歌曲 ID 与目标歌曲 ID（0 表示解绑）的查询参数
 * @param request - 网易云底层请求函数
 * @returns 网易云接口响应
 */

import { createOption } from "../core/option";
import type { NeteaseModule } from "../core/types";

const cloudMatch: NeteaseModule = (query, request) => {
  const data = {
    userId: query.uid,
    songId: query.sid,
    adjustSongId: query.asid,
  };
  return request("/api/cloud/user/song/match", data, createOption(query, "weapi"));
};

export default cloudMatch;
