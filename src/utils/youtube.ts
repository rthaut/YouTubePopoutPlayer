import { GetParamFromURL } from "@/utils/misc";
import type {
  PlaylistExportFormat,
  PlaylistEXTag,
  PlaylistVideoItem,
  ScrapedPlaylistData,
} from "@/utils/types";

const VIDEO_ID_PATTERN = String.raw`([^?&/#]{11})(?=$|[?&/#])`;
const YOUTUBE_HOST_PATTERN = String.raw`(?:[a-z0-9-]+\.)*youtube\.com`;
const YOUTUBE_LINK_OR_EMBED_HOST_PATTERN = String.raw`(?:(?:[a-z0-9-]+\.)*youtube(?:-nocookie)?\.com|(?:www\.)?youtu\.be)`;
const URL_PREFIX_PATTERN = String.raw`^(?:https?:\/\/)?`;
const WATCH_PARAM_PATTERN = String.raw`watch\?(?:[^#&]*&)*v=`;

export const VideoIDRegEx = new RegExp(
  String.raw`${URL_PREFIX_PATTERN}${YOUTUBE_HOST_PATTERN}\/(?:(?:${WATCH_PARAM_PATTERN})|(?:live\/)|(?:shorts\/))${VIDEO_ID_PATTERN}`,
  "i",
);

export const VideoLinkOrEmbedRegEx = new RegExp(
  String.raw`${URL_PREFIX_PATTERN}(?:(?:${YOUTUBE_LINK_OR_EMBED_HOST_PATTERN}\/(?:(?:${WATCH_PARAM_PATTERN})|(?:embed\/)|(?:live\/)|(?:shorts\/)))|(?:(?:www\.)?youtu\.be\/))${VIDEO_ID_PATTERN}`,
  "i",
);

/**
 * Indicates if the given URL is for a YouTube video
 * @param {string} url a URL to check
 * @param {boolean} [external=true] if the test pattern should include link and embed formats
 * @returns {boolean} true if the URL is for a YouTube video
 */
export const IsVideoURL = (url: string, external: boolean = true): boolean =>
  (external ? VideoLinkOrEmbedRegEx : VideoIDRegEx).test(url);

/**
 * Gets the YouTube video ID from the given YouTube URL
 * @param {string} url a valid YouTube URL
 * @param {boolean} [external=true] if the test pattern should include link and embed formats
 * @returns {string|undefined} the video ID
 */
export const GetVideoIDFromURL = (
  url: string,
  external: boolean = true,
): string | undefined => {
  let id = undefined;

  const result = (external ? VideoLinkOrEmbedRegEx : VideoIDRegEx).exec(url);
  if (result && result[1]) {
    id = result[1];
  }

  return id;
};

/**
 * Gets the YouTube playlist ID from the given YouTube URL
 * @param {string} url a valid YouTube URL
 * @returns {string | undefined} the playlist ID
 */
export const GetPlaylistIDFromURL = (url: string): string | undefined => {
  const id = GetParamFromURL("list", url);
  return id ?? undefined;
};

/**
 * Finds the active watch-page playlist panel while strictly excluding the miniplayer.
 */
export const GetWatchPagePlaylistPanel = (): Element | null => {
  const panels = document.querySelectorAll("ytd-playlist-panel-renderer");
  for (const panel of panels) {
    if (!panel.closest("ytd-miniplayer")) {
      return panel;
    }
  }
  return null;
};
/**
 * Detects a YouTube Queue (or active panel list) on a /watch page even when
 * Polymer hasn't appended &list= to the browser URL yet.
 */
export const DetectWatchPageQueueIDFromDOM = (): string | undefined => {
  const urlList = new URLSearchParams(window.location.search).get("list");
  if (urlList) return urlList;

  const panel = GetWatchPagePlaylistPanel();
  if (!panel) return undefined;

  // Check if the panel has actual items or a header
  const headerLink = panel.querySelector(
    "#header-contents h3 a, #header-description h3 a",
  );
  const headerHref = headerLink?.getAttribute("href") ?? "";
  const listFromHeader = GetParamFromURL("list", headerHref);
  if (listFromHeader) return listFromHeader;

  const firstVideoLink = panel.querySelector(
    'ytd-playlist-panel-video-renderer a#wc-endpoint[href*="list="]',
  );
  const firstHref = firstVideoLink?.getAttribute("href") ?? "";
  const listFromItem = GetParamFromURL("list", firstHref);
  if (listFromItem) return listFromItem;

  // Fallback if Polymer hasn't attached list= to links yet, but Queue panel is populated
  const headerTitle =
    panel
      .querySelector(
        "#header-contents h3, #header-description h3, #header-contents .title",
      )
      ?.textContent?.trim() ?? "";
  const hasItems =
    panel.querySelectorAll("ytd-playlist-panel-video-renderer").length > 0;

  if (hasItems && headerTitle.toLowerCase() === "queue") {
    return "TLPQM_DOM_QUEUE";
  }

  return undefined;
};

/**
 * Classifies special playlist categories once so downstream logic can rely on sourcePlaylistEXTag.
 */
export const ClassifyPlaylistEXTag = (
  playlistId?: string,
  rawTitle?: string,
  isWatchPage: boolean = window.location.pathname === "/watch",
): PlaylistEXTag | undefined => {
  const normalizedId = (playlistId ?? "").toUpperCase();

  if (normalizedId === "WL") {
    return "WL";
  }
  if (normalizedId.startsWith("RD")) {
    return "isMix";
  }
  if (
    normalizedId.startsWith("TLPQM") ||
    (isWatchPage && (rawTitle ?? "").trim().toLowerCase() === "queue")
  ) {
    return "isQueue";
  }

  // Check for "Private" visibility badge on playlist browse pages
  if (!isWatchPage) {
    const browseRoot = document.querySelector(
      'ytd-browse[page-subtype="playlist"]:not([hidden])',
    );
    if (browseRoot) {
      const metadataTokens = browseRoot.querySelectorAll(
        "yt-page-header-view-model .yt-content-metadata-view-model__metadata-text, ytd-playlist-header-renderer .metadata-stats yt-formatted-string, badge-shape .badge-shape-wiz__text",
      );
      for (const token of metadataTokens) {
        if (token.textContent?.trim().toLowerCase() === "private") {
          return "isPrivate";
        }
      }
    }
  }

  return undefined;
};

/**
 * Gets the YouTube video IDs in the current playlist from the DOM (excluding miniplayer)
 * @return {string[]} the video IDs
 */
export const GetPlaylistVideoIDsFromDOM = (): string[] => {
  const anchors = Array.from(
        document.querySelectorAll(
          [
            'ytd-playlist-panel-renderer a[href*="v="]',
            'ytd-playlist-video-list-renderer a[href*="v="]',
          ].join(","),
        ),
    ).filter((elem) => !elem.closest("ytd-miniplayer"));

  const IDs = Array.from(
    new Set(
        anchors
          .map((elem) => GetParamFromURL("v", elem.getAttribute("href") ?? ""))
          .filter((id): id is string => Boolean(id)),
    ),
  );

  return IDs.filter((id) => id !== undefined && id !== null);
};

export const GetPlaylistMetadataFromDOM = (
  isWatchPage: boolean = window.location.pathname === "/watch",
): { 
  playlistId: string;
  rawTitle: string;
  safeTitle: string;
  sourcePlaylistEXTag?: PlaylistEXTag;
} => {
  const playlistId =
    new URLSearchParams(window.location.search).get("list") ||
    (isWatchPage ? DetectWatchPageQueueIDFromDOM() : undefined) ||
     "unknown";

  let rawTitle = "playlistExport";

  if (isWatchPage) {
    const panel = GetWatchPagePlaylistPanel();
    rawTitle =
      panel
        ?.querySelector(
          "#header-contents h3 a, #header-description h3 a, #header-contents h3, #header-contents .title, #header-contents yt-formatted-string.title, #header-description yt-formatted-string",
        )
        ?.textContent?.trim() || "Queue";
  } else {
    const selector =
      'ytd-browse[page-subtype="playlist"]:not([hidden]) yt-page-header-view-model h1, yt-dynamic-sizing-formatted-string#title, h1.style-scope.ytd-playlist-header-renderer';
    rawTitle =
      document.querySelector(selector)?.textContent?.trim() || "playlistExport";
  }

  const sourcePlaylistEXTag = ClassifyPlaylistEXTag(
    playlistId,
    rawTitle,
    isWatchPage,
  );
  
  // eslint-disable-next-line no-control-regex
  const safeTitle = rawTitle
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
    .replace(/\s+/g, "_")
    .slice(0, 100);

  return { playlistId, rawTitle, safeTitle, sourcePlaylistEXTag };
};

const buildWatchUrl = (videoId: string): string =>
  videoId ? `${window.location.origin}/watch?v=${videoId}` : "";

const buildThumbUrl = (videoId: string): string =>
  videoId
    ? ["https://", "i.ytimg.com", "/vi/", videoId, "/mqdefault.jpg"].join("")
    : "";

export const CollectPlaylistVideosFromDOM = (
  isWatchPage: boolean = window.location.pathname === "/watch",
  meta?: {
    playlistId: string;
    rawTitle: string;
    sourcePlaylistEXTag?: PlaylistEXTag;
  },
): PlaylistVideoItem[] => {
  const videos: PlaylistVideoItem[] = [];

  if (isWatchPage) {
    const panel = GetWatchPagePlaylistPanel();
    const panelItems = panel
     ? panel.querySelectorAll("ytd-playlist-panel-video-renderer")
     : [];

    for (const item of panelItems) {
      const linkEl = item.querySelector("a#wc-endpoint");
      const href = linkEl?.getAttribute("href") || "";

      if (href.includes("/watch")) {
        const videoId =
          new URL(href, window.location.origin).searchParams.get("v") || "";
        const title =
          item.querySelector("#video-title")?.textContent?.trim() || "";
        const author =
          item.querySelector("span#byline")?.textContent?.trim() || "";
        const length =
          item
            .querySelector(
              "ytd-thumbnail-overlay-time-status-renderer #text, badge-shape .badge-shape-wiz__text",
            )
            ?.textContent?.trim() || "";

        if (videoId) {
          videos.push({
            title,
            author,
            length,
            videoId,
            videoUrl: buildWatchUrl(videoId),
            thumbnailUrl: buildThumbUrl(videoId),
            ...(meta?.playlistId && meta.playlistId !== "unknown"
              ? { sourcePlaylistId: meta.playlistId }
              : {}),
            ...(meta?.rawTitle ? { sourcePlaylistTitle: meta.rawTitle } : {}),
            ...(meta?.sourcePlaylistEXTag
              ? { sourcePlaylistEXTag: meta.sourcePlaylistEXTag }
              : {}),
          });
        }
      }
    }
      } else {
    const browseRoot =
      document.querySelector(
        'ytd-browse[page-subtype="playlist"]:not([hidden]) #primary, ytd-two-column-browse-results-renderer[page-subtype="playlist"] #primary',
      ) ||
      document.querySelector("#primary") ||
      document;

    const seenIds = new Set<string>();
    const anchors = browseRoot.querySelectorAll<HTMLAnchorElement>(
      'a[href*="/watch?v="]',
    );

    for (const anchor of anchors) {
      if (
        anchor.closest(
          "ytd-miniplayer, #secondary, horizontal-shelf-view-model, ytd-horizontal-card-list-renderer, ytd-shelf-renderer, ytd-reel-shelf-renderer, ytd-rich-shelf-renderer",
        )
      ) {
        continue;
      }


      const href = anchor.getAttribute("href") || "";
      const parsedUrl = new URL(href, window.location.origin);
      const videoId = parsedUrl.searchParams.get("v") || "";
      if (!videoId || seenIds.has(videoId)) continue;

      const row =
        anchor.closest(
          "ytd-playlist-video-renderer, yt-lockup-view-model, ytd-rich-item-renderer",
        ) || anchor.parentElement;

      const titleEl =
        row?.querySelector(
          "#video-title, h3 a, .yt-lockup-metadata-view-model__title, [id='video-title']",
        ) || anchor;

      const title =
        titleEl.getAttribute("title")?.trim() ||
        titleEl.textContent?.trim() ||
        "";

      // Skip thumbnail-only anchors that have no text/title when a title anchor exists
      if (!title) continue;

      seenIds.add(videoId);

      const length =
        row
          ?.querySelector(
            "ytd-thumbnail-overlay-time-status-renderer #text, badge-shape .badge-shape-wiz__text, .yt-badge-shape__text, badge-shape",
          )
          ?.textContent?.trim() || "";

      const author =
        row
          ?.querySelector(
            "ytd-channel-name yt-formatted-string a, #channel-name a, .yt-content-metadata-view-model__metadata-row a",
          )
          ?.textContent?.trim() || "";

      const viewCount =
        row
          ?.querySelector("yt-formatted-string#video-info span:nth-child(1)")
          ?.textContent?.trim() || "";

      const publishedDate =
        row
          ?.querySelector("yt-formatted-string#video-info span:nth-child(3)")
          ?.textContent?.trim() || "";

      const videoData: PlaylistVideoItem = {
        title,
        author,
        length,
        videoId,
        videoUrl: buildWatchUrl(videoId),
        thumbnailUrl: buildThumbUrl(videoId),
        ...(meta?.playlistId && meta.playlistId !== "unknown"
          ? { sourcePlaylistId: meta.playlistId }
          : {}),
        ...(meta?.rawTitle ? { sourcePlaylistTitle: meta.rawTitle } : {}),
        ...(meta?.sourcePlaylistEXTag
          ? { sourcePlaylistEXTag: meta.sourcePlaylistEXTag }
          : {}),
      };
      if (viewCount) videoData.viewCount = viewCount;
      if (publishedDate) videoData.publishedDate = publishedDate;

      videos.push(videoData);
    }
  }

  return videos;
};


export const ScrapePlaylistFromDOM = (): ScrapedPlaylistData => {
  const isWatchPage = window.location.pathname === "/watch";
  const { playlistId, rawTitle, safeTitle, sourcePlaylistEXTag } =
    GetPlaylistMetadataFromDOM(isWatchPage);
  const currentVideoId =
    new URLSearchParams(window.location.search).get("v") || undefined;
  const isShuffled = DetectPlaylistShuffleStateFromDOM(isWatchPage);
  const videos = CollectPlaylistVideosFromDOM(isWatchPage, {
    playlistId,
    rawTitle,
    sourcePlaylistEXTag,
  });

  return {
    playlistId,
    rawTitle,
    safeTitle,
    currentVideoId,
    ...(sourcePlaylistEXTag ? { sourcePlaylistEXTag } : {}),
    ...(isShuffled ? { isShuffled } : {}),
    videos,
  };
};

export const BuildPlaylistExportBlob = (
  videos: PlaylistVideoItem[],
  exportType: PlaylistExportFormat,
): Blob => {
  if (exportType === "json") {
    const json = JSON.stringify(videos, null, 2);
    return new Blob([json], { type: "application/json;charset=utf-8;" });
  }

  if (exportType === "csv") {
    const schema: { header: string; key: keyof PlaylistVideoItem }[] = [
      { header: "Title", key: "title" },
      { header: "Author", key: "author" },
      { header: "Length", key: "length" },
      { header: "View Count", key: "viewCount" },
      { header: "Published Date", key: "publishedDate" },
      { header: "Video ID", key: "videoId" },
      { header: "Video URL", key: "videoUrl" },
      { header: "Thumbnail URL", key: "thumbnailUrl" },
    ];
    const escapeCsv = (val: string | undefined) =>
      `"${String(val ?? "").replace(/"/g, '""')}"`;
    const headers = schema.map((col) => col.header).join(",");
    const rows = videos.map((video) =>
      schema.map((col) => escapeCsv(video[col.key])).join(","),
    );
    const csv = [headers, ...rows].join("\n");
    return new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  }

  const txt = videos
    .map((video) =>
      Object.entries(video)
        .filter(([, val]) => val !== null && val !== undefined && val !== "")
        .map(
          ([key, val]) => `${key.charAt(0).toUpperCase() + key.slice(1)}: ${val}`,
        )
        .join("\n"),
    )
    .join("\n\n");

  return new Blob([txt], { type: "text/plain;charset=utf-8;" });
};

export const ExportPlaylistFromDOM = (
  exportType: PlaylistExportFormat,
): boolean => {
  const { playlistId, safeTitle, videos } = ScrapePlaylistFromDOM();

  if (videos.length === 0) {
    console.warn("[Playlist Export] No playlist videos found on this page.");
    return false;
  }

  const blob = BuildPlaylistExportBlob(videos, exportType);
  const objectUrl = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = `${safeTitle}_[${playlistId}].${exportType}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);

  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  return true;
};

// ============================================================================
// Temporary Queue Helpers (Compartmentalized)
// ============================================================================

export const TEMP_QUEUE_STORAGE_KEY = "temp_queue";

const YOUTUBE_ORIGIN = ["https://", "www.", "youtube.com"].join("");

export const FetchVideoMetadataForQueue = async (
  videoId: string,
): Promise<PlaylistVideoItem> => {
  const videoUrl = `${YOUTUBE_ORIGIN}/watch?v=${videoId}`;
  const thumbnailUrl = buildThumbUrl(videoId);

  try {
    const oembedUrl = `${YOUTUBE_ORIGIN}/oembed?url=${encodeURIComponent(videoUrl)}&format=json`;
    const response = await fetch(oembedUrl);
    if (response.ok) {
      const data = (await response.json()) as {
        title?: string;
        author_name?: string;
      };
      return {
        title: data.title || videoId,
        author: data.author_name || "",
        length: "",
        videoId,
        videoUrl,
        thumbnailUrl,
      };
    }
  } catch {
    // Fallback to minimal item if offline or oEmbed unavailable
  }

  return {
    title: videoId,
    author: "",
    length: "",
    videoId,
    videoUrl,
    thumbnailUrl,
  };
};

export const GetTempQueue = async (): Promise<PlaylistVideoItem[]> => {
  const stored = await browser.storage.local.get(TEMP_QUEUE_STORAGE_KEY);
  const queue = stored[TEMP_QUEUE_STORAGE_KEY];
  return Array.isArray(queue) ? (queue as PlaylistVideoItem[]) : [];
};

export const AddVideoToTempQueue = async (
  videoId: string,
): Promise<PlaylistVideoItem[]> => {
  const queue = await GetTempQueue();
  if (queue.some((item) => item.videoId === videoId)) {
    return queue; // Prevent duplicate entries
  }
  const item = await FetchVideoMetadataForQueue(videoId);
  const updated = [...queue, item];
  await browser.storage.local.set({ [TEMP_QUEUE_STORAGE_KEY]: updated });
  return updated;
};

export const ClearTempQueue = async (): Promise<void> => {
  await browser.storage.local.set({ [TEMP_QUEUE_STORAGE_KEY]: [] });
};

export const AddScrapedPlaylistToTempQueue = async (
  scraped: ScrapedPlaylistData = ScrapePlaylistFromDOM(),
): Promise<PlaylistVideoItem[]> => {
  if (!scraped.videos || scraped.videos.length === 0) {
    return GetTempQueue();
  }

  const queue = await GetTempQueue();
  const existingIds = new Set(queue.map((item) => item.videoId));

  const seedVideoId = scraped.currentVideoId || scraped.videos[0]?.videoId;
  const taggedNewItems: PlaylistVideoItem[] = scraped.videos
  .filter((video) => !existingIds.has(video.videoId))
  .map((video) => ({
    ...video,
    sourcePlaylistId: scraped.playlistId,
    sourcePlaylistTitle: scraped.rawTitle,
    ...(seedVideoId ? { sourceSeedVideoId: seedVideoId } : {}),
    ...(scraped.sourcePlaylistEXTag
      ? { sourcePlaylistEXTag: scraped.sourcePlaylistEXTag }
      : {}),
  }));

  if (taggedNewItems.length === 0) {
    return queue;
  }

  const updated = [...queue, ...taggedNewItems];
  await browser.storage.local.set({ [TEMP_QUEUE_STORAGE_KEY]: updated });
  return updated;
};

export const MAX_EMBED_PLAYLIST_ITEMS = 200;

export const BuildEmbedPlaylistParam = (
  videos: PlaylistVideoItem[],
  activeVideoId?: string,
): string => {
  if (videos.length === 0) return "";
  const first = videos[0];
  if (videos.length === 1) return first?.videoId ?? "";

const idx = activeVideoId
    ? Math.max(
        0,
        videos.findIndex((v) => v.videoId === activeVideoId),
      )
    : 0;

  const currentId = videos[idx]?.videoId;
  const nextId = videos[(idx + 1) % videos.length]?.videoId;
  const prevId = videos[(idx - 1 + videos.length) % videos.length]?.videoId;

  if (!currentId) return "";

  const windowIds = [currentId];
  if (nextId && nextId !== currentId) {
    windowIds.push(nextId);
  }
  if (prevId && prevId !== nextId && prevId !== currentId) {
    windowIds.push(prevId);
  }

  return windowIds.join(",");
};

export const DetectPlaylistShuffleStateFromDOM = (
  isWatchPage: boolean = window.location.pathname === "/watch",
): boolean => {
  if (new URLSearchParams(window.location.search).get("shuffle") === "1") {
    return true;
  }
  if (isWatchPage) {
    const panel = GetWatchPagePlaylistPanel();
    const shuffleBtn = panel?.querySelector(
      '#playlist-actions button[aria-pressed="true"][aria-label*="Shuffle" i]',
    );
    if (shuffleBtn) return true;
  }
  return false;
};

export const ShuffleVideos = (
  videos: PlaylistVideoItem[],
  pinnedVideoId?: string,
): PlaylistVideoItem[] => {
  if (videos.length <= 1) return [...videos];

  const pinned = pinnedVideoId
    ? videos.find((v) => v.videoId === pinnedVideoId)
    : undefined;
  const pool = pinned
    ? videos.filter((v) => v.videoId !== pinned.videoId)
    : [...videos];

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = pool[i];
    const swap = pool[j];
    if (temp && swap) {
      pool[i] = swap;
      pool[j] = temp;
    }
  }

  return pinned ? [pinned, ...pool] : pool;
};

