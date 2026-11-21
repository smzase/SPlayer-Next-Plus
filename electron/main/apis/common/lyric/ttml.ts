import { buildFingerprint } from "@main/database/lyricMatchCache";
import type { Track } from "@shared/types/player";
import { getTTMLSearchText, normalize, pickBestCandidate, type LyricCandidate } from "./utils";
import { coreLog } from "@main/utils/logger";
import { appVersion } from "@main/utils/config";
import { store } from "@main/store";
import { isValidTtmlServer } from "@shared/utils/ttmlServer";
import { DEFAULT_AMLL_DB_SERVERS, OFFICIAL_AMLL_API } from "@shared/defaults/lyrics";
import type { LyricCacheTarget } from "@main/database/trackLyricCache";
import {
  getCachedTTML,
  setCachedTTML,
  type Platform as TtmlPlatform,
} from "@main/database/lyricTtmlCache";

const TIMEOUT_MS = 8000;
const USER_AGENT = `SPlayer-Next-Plus/${appVersion} (https://github.com/smzase/SPlayer-Next-Plus)`;

/** 搜索接口单条结果中用到的部分 */
interface AmllSong {
  id: number;
  musicNames: string[];
  artistNames: string[];
  albumNames: string[];
}

const SEARCH_PAGE_SIZE = "50";
const OFFICIAL_API = OFFICIAL_AMLL_API.slice(0, OFFICIAL_AMLL_API.lastIndexOf("/"));

interface FetchResult {
  content: string | null;
  stale?: string | null;
}

/** 请求完成即释放，预热与播放请求复用同一来源的进行中请求 */
const inflight = new Map<string, Promise<FetchResult>>();

/** 元数据搜索仅保留进行中的请求，完成后释放 */
const searchInflight = new Map<string, Promise<string | null>>();

/** 仅保留进行中的完整回退流程，结束后释放 */
const pending = new Set<{
  platform: TtmlPlatform;
  ids: readonly string[];
  promise: Promise<string | null>;
}>();

/**
 * 从单个源获取歌词并维护独立缓存
 * @param platform - 歌词平台
 * @param id - 歌曲 ID
 * @param template - 来源地址模板
 * @returns 最新歌词与临时故障时可回退的过期内容
 */
const doFetch = async (
  platform: TtmlPlatform,
  id: string,
  template: string,
): Promise<FetchResult> => {
  const cached = getCachedTTML(platform, id, template);
  if (cached?.fresh) return { content: cached.content };
  const stale = cached?.content ?? null;
  const official = template === OFFICIAL_AMLL_API;
  const path = platform === "netease" ? "ncm-lyrics" : "qq-lyrics";
  const query = platform === "netease" ? "ncmMusicId" : "qqMusicId";
  const url = official
    ? `${template}?${query}=${encodeURIComponent(id)}`
    : template.replaceAll("%p", path).replaceAll("%s", encodeURIComponent(id));
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 200) {
      const content = official
        ? ((await res.json()) as { data?: { lyrics?: string } }).data?.lyrics
        : await res.text();
      if (!content?.trim()) {
        if (official) setCachedTTML(platform, id, template, null);
        return { content: null };
      }
      setCachedTTML(platform, id, template, content);
      return { content };
    }
    if (res.status === 404) {
      setCachedTTML(platform, id, template, null);
      return { content: null };
    }
    // 临时故障不写负缓存，后续请求仍可重试此源
    coreLog.warn(`[ttml] ${platform}:${id} HTTP ${res.status}`);
    return { content: null, stale };
  } catch (err) {
    coreLog.warn(`[ttml] ${platform}:${id} fetch failed:`, err);
    return { content: null, stale };
  }
};

/**
 * 合并同一来源、平台和歌曲 ID 的并发请求
 * @param platform - 歌词平台
 * @param id - 歌曲 ID
 * @param template - 来源地址模板
 * @returns 共享的歌词请求
 */
const fetchOne = (platform: TtmlPlatform, id: string, template: string): Promise<FetchResult> => {
  const key = JSON.stringify([template, platform, id]);
  const existing = inflight.get(key);
  if (existing) return existing;
  const promise = doFetch(platform, id, template).finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
};

/**
 * 按来源优先级依次尝试各候选 ID，命中即停止
 * @param platform - 歌词平台
 * @param ids - 按优先级排列的歌曲 ID 或 QQ 音乐 mid
 * @returns 首个命中的歌词，临时故障时沿用过期缓存，无可用内容时为 null
 */
export const fetchTTML = (
  platform: TtmlPlatform,
  ids: readonly string[],
): Promise<string | null> => {
  if (!store.get("lyric.enableOnlineTTMLLyric")) return Promise.resolve(null);
  const configured = store.get("lyric.amllDbServer");
  const templates = configured.length > 0 ? [...configured] : [...DEFAULT_AMLL_DB_SERVERS];
  const promise = (async () => {
    let stale: string | null = null;
    for (const template of templates) {
      if (!isValidTtmlServer(template)) continue;
      for (const id of ids) {
        if (!id) continue;
        const result = await fetchOne(platform, id, template);
        if (result.content) return result.content;
        stale ??= result.stale ?? null;
      }
    }
    return stale;
  })();
  const request = { platform, ids, promise };
  pending.add(request);
  return promise.finally(() => pending.delete(request));
};

/**
 * 清缓存前等待关联的 TTML 预热与多源回退完成，避免晚到结果重新写入
 * @param targets - 歌曲关联的平台缓存键
 * @param fingerprint - 歌曲的元数据指纹
 */
export const waitForTrackTTML = async (
  targets: readonly LyricCacheTarget[],
  fingerprint?: string,
): Promise<void> => {
  const requests = [...pending].filter((request) =>
    targets.some(
      (target) => target.platform === request.platform && request.ids.includes(target.id),
    ),
  );
  await Promise.allSettled([
    ...requests.map((request) => request.promise),
    ...(fingerprint && searchInflight.has(fingerprint) ? [searchInflight.get(fingerprint)!] : []),
  ]);
};

/**
 * 在平台 ID 确定后预热歌词，播放时复用进行中的请求
 * @param platform - 歌词平台
 * @param ids - 候选歌曲 ID
 */
export const prefetchTTML = (platform: TtmlPlatform, ids: readonly string[]): void => {
  void fetchTTML(platform, ids);
};

/**
 * 请求官方 API，非 2xx 抛错，避免把网络问题记成未命中
 * @param path - 接口路径与查询参数
 * @returns 响应中的 data
 */
const requestOfficial = async <T>(path: string): Promise<T> => {
  const res = await fetch(`${OFFICIAL_API}/${path}`, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${path}`);
  return ((await res.json()) as { data: T }).data;
};

/**
 * 按关键词搜索 TTML 候选，开关关闭时不发请求
 * @param keyword - 搜索关键词
 * @param track - 歌曲信息，条目有多个歌名时优先展示与它一致的
 * @returns 归一化后的候选列表，extra 为 AMLL 条目 id
 */
export const searchTTMLCandidates = async (
  keyword: string,
  track: Track,
): Promise<LyricCandidate<string>[]> => {
  if (!store.get("lyric.enableOnlineTTMLLyric")) return [];
  const query = new URLSearchParams({
    q: getTTMLSearchText(keyword, track),
    pageSize: SEARCH_PAGE_SIZE,
  });
  const { items } = await requestOfficial<{ items: AmllSong[] }>(`search?${query}`);
  const title = normalize(track.title);
  return items.map((item) => ({
    name: item.musicNames.find((name) => normalize(name) === title) ?? item.musicNames[0],
    artist: item.artistNames.join(" / "),
    album: item.albumNames[0],
    extra: String(item.id),
  }));
};

/**
 * 按 AMLL 条目 id 取 TTML，开关关闭时不发请求
 * @param id - AMLL 条目 id
 * @returns TTML 文本，不存在时为 null
 */
export const fetchTTMLById = async (id: string): Promise<string | null> => {
  if (!store.get("lyric.enableOnlineTTMLLyric")) return null;
  const cached = getCachedTTML("amll", id, OFFICIAL_AMLL_API);
  if (cached?.fresh) return cached.content;
  try {
    const { lyrics } = await requestOfficial<{ lyrics: string }>(
      `get?id=${encodeURIComponent(id)}`,
    );
    setCachedTTML("amll", id, OFFICIAL_AMLL_API, lyrics);
    return lyrics;
  } catch (err) {
    coreLog.warn(`[ttml] get ${id} failed:`, err);
    return cached?.content ?? null;
  }
};

/**
 * 按歌曲元数据搜索 TTML，用于没有可用平台 ID 或 ID 未命中的歌曲
 * @param track - 歌曲信息
 * @returns TTML 文本，未匹配时为 null
 */
export const searchTTML = (track: Track): Promise<string | null> => {
  if (!store.get("lyric.enableOnlineTTMLLyric") || !track.title) return Promise.resolve(null);
  const fingerprint = buildFingerprint(track);
  const existing = searchInflight.get(fingerprint);
  if (existing) return existing;
  const task = (async () => {
    const cached = getCachedTTML("search", fingerprint, OFFICIAL_AMLL_API);
    if (cached?.fresh) return cached.content;
    try {
      const query = new URLSearchParams({ musicName: track.title, pageSize: SEARCH_PAGE_SIZE });
      const { items } = await requestOfficial<{ items: AmllSong[] }>(`search?${query}`);
      // 接口的歌手条件要求整串包含，多歌手会漏，交给本地比对
      const candidates: LyricCandidate<number>[] = items.flatMap((item) =>
        item.musicNames.map((name) => ({
          name,
          artist: item.artistNames.join("&"),
          album: item.albumNames[0],
          extra: item.id,
        })),
      );
      const best = pickBestCandidate(candidates, track);
      const lyrics = best
        ? (await requestOfficial<{ lyrics: string }>(`get?id=${best.extra}`)).lyrics
        : null;
      const content = lyrics?.trim() ? lyrics : null;
      setCachedTTML("search", fingerprint, OFFICIAL_AMLL_API, content);
      return content;
    } catch (err) {
      coreLog.warn(`[ttml] search ${track.title} failed:`, err);
      return cached?.content ?? null;
    }
  })().finally(() => searchInflight.delete(fingerprint));
  searchInflight.set(fingerprint, task);
  return task;
};
