export const DOWNLOAD_CHANNELS = ["stable", "beta", "alpha", "nightly"] as const;
export type DownloadChannel = (typeof DOWNLOAD_CHANNELS)[number];

const REPO = "smzase/SPlayer-Next-Plus";
export const RELEASES_URL = `https://github.com/${REPO}/releases`;

interface GitHubRelease {
  tag_name: string;
  name: string | null;
  published_at: string;
  draft: boolean;
  assets: { name: string; browser_download_url: string; size: number }[];
}

export type ChannelReleases = Partial<Record<DownloadChannel, GitHubRelease>>;

/**
 * 按版本标签区分下载类型，兼容标记为 Latest 的预览版
 * @param release - GitHub 发布记录
 * @returns 可在下载页展示的通道
 */
const getReleaseChannel = ({
  draft,
  tag_name: tag,
}: GitHubRelease): DownloadChannel | undefined => {
  if (draft) return;
  if (tag === "nightly") return "nightly";
  const match = /^v\d+\.\d+\.\d+(?:-(alpha|beta)(?:\.\d+)?)?$/.exec(tag);
  if (!match) return;
  if (match[1] === "alpha" || match[1] === "beta") return match[1];
  return "stable";
};

/**
 * 按时间从新到旧读取发布列表，只保留各通道的最新版本
 * @param signal - 离开下载页时取消请求
 * @returns 已发布的通道及其版本信息
 */
export const fetchChannelReleases = async (signal: AbortSignal): Promise<ChannelReleases> => {
  const releases: ChannelReleases = {};
  for (let page = 1; ; page++) {
    const response = await fetch(
      `https://api.github.com/repos/${REPO}/releases?per_page=10&page=${page}`,
      { signal },
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const entries: GitHubRelease[] = await response.json();
    for (const entry of entries) {
      const channel = getReleaseChannel(entry);
      if (channel && !releases[channel]) releases[channel] = entry;
    }
    if (
      DOWNLOAD_CHANNELS.every((id) => releases[id]) ||
      !response.headers.get("Link")?.includes('rel="next"')
    ) {
      return releases;
    }
  }
};
