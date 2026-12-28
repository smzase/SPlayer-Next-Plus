import { createAndroidOption } from "../core/option";
import type { NeteaseModule } from "../core/types";

/**
 * 根据消息中的资源线程和评论 ID 获取指定评论
 * @param query - 资源线程标识与评论标识
 * @param request - 网易云请求入口
 * @returns 目标评论详情
 */
const commentDetail: NeteaseModule = (query, request) =>
  request(
    "/api/comment/detail/v2",
    { threadId: query.threadId, commentId: query.commentId },
    createAndroidOption(query),
  );

export default commentDetail;
