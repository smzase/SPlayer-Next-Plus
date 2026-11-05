import { detectFormat, parseLyric as parseWithKit } from "lyric-kit";
import type { LyricInput, LyricResult, ParseOptions } from "lyric-kit";

/**
 * 统一解析歌词，延续 fork 忽略纯时间标签行且不提前截断上一行的行为
 * @param input - 主歌词与可选翻译、音译
 * @param options - 上游解析选项
 * @returns 保留逐字边界、背景歌词和元数据的解析结果
 */
export const parseLyric = (input: LyricInput, options: ParseOptions = {}): LyricResult => {
  const normalized = { ...input };
  for (const [contentKey, formatKey] of [
    ["content", "format"],
    ["translation", "translationFormat"],
    ["romaji", "romajiFormat"],
  ] as const) {
    const content = input[contentKey];
    if (!content) continue;
    const format = input[formatKey] ?? (contentKey === "content" ? options.format : undefined);
    if ((format ?? detectFormat(content)) !== "lrc") continue;
    normalized[contentKey] = content.replace(
      /^[\t ]*(?:\[\d+:\d+(?:[.:]\d{1,3})?\][\t ]*)+\r?$/gm,
      "",
    );
  }
  const result = parseWithKit(normalized, options);
  const format = input.format ?? options.format ?? detectFormat(normalized.content);
  const hasWordTimestamps = /<\d+:\d+(?:[.:]\d{1,3})?>|[^\]\s]\[\d+:\d+(?:[.:]\d{1,3})?\]/.test(
    normalized.content,
  );
  if (format === "lrc" && !hasWordTimestamps) {
    for (const line of result.lines) {
      const word = line.words[0];
      // 普通 LRC 的整行音译不是逐词时间轴，否则渲染器会误启用扫亮
      if (
        line.words.length === 1 &&
        word.startTime === line.startTime &&
        word.endTime === line.endTime
      ) {
        delete word.romanWord;
      }
    }
  }
  return result;
};
