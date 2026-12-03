import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Browser } from "wxt/browser";

import { debounce } from "@/utils/misc";
import type { PlaylistEXTag, PlaylistVideoItem, ScrapedPlaylistData } from "@/utils/types";
import {
  ClearTempQueue,
  GetTempQueue,
  TEMP_QUEUE_STORAGE_KEY,
  ShuffleVideos,
  BuildEmbedPlaylistParam,
} from "@/utils/youtube";

const YT_BASE = ["https://", "www.youtube.com"].join("");
const YT_IMG_BASE = ["https://", "i.ytimg.com", "/vi/"].join("");

export default function PopoutApp() {
  const query = useMemo(() => new URLSearchParams(window.location.search), []);
  const embedBaseUrl = query.get("embedUrl") ?? "";
  const playlistId = query.get("list") ?? "";
  const initialVideoId = query.get("v") ?? "";
  const isTempQueue = playlistId.toUpperCase() === "TEMP_QUEUE";
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [isShuffled, setIsShuffled] = useState<boolean>(
    () => query.get("shuffle") === "1",
  );
  const [shuffledVideos, setShuffledVideos] = useState<PlaylistVideoItem[]>([]);

  const [playlistData, setPlaylistData] = useState<ScrapedPlaylistData | null>(
    null,
  );
  const [activeVideoId, setActiveVideoId] = useState<string>(initialVideoId);
  const [embedVideoTitle, setEmbedVideoTitle] = useState<string>("");
  const [autoHide, setAutoHide] = useState<boolean>(true);
  const [drawerHovered, setDrawerHovered] = useState<boolean>(false);
  const activeItemRef = useRef<HTMLLIElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const videos = playlistData?.videos ?? [];

  const youtubePlaylistUrl = useMemo(() => {
    if (!playlistId || isTempQueue) return "";
    const seedVideoId = activeVideoId || videos[0]?.videoId || "";
    if (playlistId.toUpperCase().startsWith("RD") && seedVideoId) {
      return `${YT_BASE}/watch?v=${encodeURIComponent(seedVideoId)}&list=${encodeURIComponent(playlistId)}`;
    }
    return `${YT_BASE}/playlist?list=${encodeURIComponent(playlistId)}`;
  }, [playlistId, isTempQueue, activeVideoId, videos]);

  const loadStoredPlaylist = useCallback(async () => {
    if (!playlistId) return;
    if (isTempQueue) {
      const queue = await GetTempQueue();
      setPlaylistData({
        playlistId: "TEMP_QUEUE",
        rawTitle: "Temporary Queue",
        safeTitle: "Temporary_Queue",
        videos: queue,
      });
      
      if (!activeVideoId && queue.length > 0) {
        setActiveVideoId(queue[0]?.videoId || "");
      }
      return;
    }

    const storageKey = `playlist_cache_${playlistId}`;
    const stored = await browser.storage.local.get(storageKey);
    const data = stored[storageKey] as ScrapedPlaylistData | undefined;
    if (data && Array.isArray(data.videos)) {
      setPlaylistData(data);
        if (data.isShuffled) {
         setIsShuffled(true);
         setShuffledVideos(data.videos);
      }

      if (!activeVideoId && data.videos.length > 0) {
        setActiveVideoId(data.currentVideoId || data.videos[0]?.videoId || "");
      }
    }
  }, [playlistId, isTempQueue, activeVideoId]);

  useEffect(() => {
    loadStoredPlaylist();
  }, [loadStoredPlaylist]);

    useEffect(() => {
    if (!isTempQueue) return;

    const handleStorageChange = (
      changes: Record<string, Browser.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== "local" || !changes[TEMP_QUEUE_STORAGE_KEY]) return;
      const newQueue = Array.isArray(changes[TEMP_QUEUE_STORAGE_KEY].newValue)
        ? (changes[TEMP_QUEUE_STORAGE_KEY].newValue as PlaylistVideoItem[])
        : [];

      setPlaylistData({
        playlistId: "TEMP_QUEUE",
        rawTitle: "Temporary Queue",
        safeTitle: "Temporary_Queue",
        videos: newQueue,
      });

      if (!activeVideoId && newQueue.length > 0) {
        setActiveVideoId(newQueue[0]?.videoId || "");
      }
    };

    browser.storage.onChanged.addListener(handleStorageChange);
    return () => {
      browser.storage.onChanged.removeListener(handleStorageChange);
    };
  }, [isTempQueue, activeVideoId]);

  useEffect(() => {
    const sendDimensions = () => {
      browser.runtime
        .sendMessage({
          action: "popout-resized",
          data: {
            dimensions: {
              width: window.innerWidth,
              height: window.innerHeight,
            },
            position: {
              top: window.screenY,
              left: window.screenX,
            },
          },
        })
        .catch(() => {});
    };

    const onResize = debounce(sendDimensions, 400);
    window.addEventListener("resize", onResize);
    window.onbeforeunload = sendDimensions;

    return () => {
      window.removeEventListener("resize", onResize);
    };
  }, []);

  useEffect(() => {
    activeItemRef.current?.scrollIntoView({
      block: "nearest",
      behavior: "auto",
    });
  }, [activeVideoId, playlistData]);

  const usesRollingEmbed = useMemo(() => {
    if (isTempQueue) return true;
    const tag = playlistData?.sourcePlaylistEXTag;
    const upperId = playlistId.toUpperCase();
    return (
      tag === "WL" ||
      tag === "isQueue" ||
      tag === "isPrivate" ||
      upperId === "WL" ||
      upperId.startsWith("TLPQM")
    );
  }, [isTempQueue, playlistData?.sourcePlaylistEXTag, playlistId]);

  const sendEmbedShuffle = useCallback((enable: boolean) => {
    iframeRef.current?.contentWindow?.postMessage(
      JSON.stringify({
        event: "command",
        func: "setShuffle",
        args: [enable],
      }),
      "*",
    );
  }, []);

  const handleToggleShuffle = useCallback(() => {
    if (!isShuffled) {
      setIsShuffled(true);
      if (usesRollingEmbed) {
        setShuffledVideos(ShuffleVideos(videos, activeVideoId));
      } else {
        setShuffledVideos(videos);
        sendEmbedShuffle(true);
      }
    } else {
      setIsShuffled(false);
      setShuffledVideos([]);
      if (!usesRollingEmbed) {
        sendEmbedShuffle(false);
      }
    }
  }, [isShuffled, usesRollingEmbed, videos, activeVideoId, sendEmbedShuffle]);

  const handleReshuffle = useCallback(() => {
    if (usesRollingEmbed) {
      setIsShuffled(true);
      setShuffledVideos(ShuffleVideos(videos, activeVideoId));
    } else {
      setIsShuffled(true);
      sendEmbedShuffle(false);
      setTimeout(() => sendEmbedShuffle(true), 80);
    }
  }, [usesRollingEmbed, videos, activeVideoId, sendEmbedShuffle]);

  // Keep shuffledVideos in sync if new items arrive in TEMP_QUEUE while shuffled
  useEffect(() => {
    if (!isShuffled || !usesRollingEmbed) return;
    setShuffledVideos((prev) => {
      if (prev.length === 0) return ShuffleVideos(videos, activeVideoId);
      const existingIds = new Set(prev.map((v) => v.videoId));
      const validPrev = prev.filter((v) =>
        videos.some((cur) => cur.videoId === v.videoId),
      );
      const newlyAdded = videos.filter((v) => !existingIds.has(v.videoId));
      return [...validPrev, ...newlyAdded];
    });
  }, [videos, isShuffled, usesRollingEmbed, activeVideoId]);

  const displayVideos =
    isShuffled && shuffledVideos.length > 0 ? shuffledVideos : videos;

  const groupedSections = useMemo(() => {
    if (!isTempQueue) {
      return [
        {
          key: "default",
          title: "",
          playlistId: "",
          sourcePlaylistEXTag: undefined,
          firstVideoId: "",
          items: displayVideos,
        },
      ];
    }
    if (isShuffled) {
        return [
         {
          key: "shuffled",
          title: "Shuffled Order",
          playlistId: "",
          sourcePlaylistEXTag: undefined,
          firstVideoId: "",
          items: displayVideos,
        },
       ];
      }
    
    const sections: {
      key: string;
      title: string;
      playlistId: string;
      sourcePlaylistEXTag?: PlaylistEXTag;
      firstVideoId: string;
      items: PlaylistVideoItem[];
    }[] = [];

    for (const video of displayVideos) {
      const groupKey = video.sourcePlaylistId || "standalone";
      const last = sections[sections.length - 1];
      if (last && last.key === groupKey) {
        last.items.push(video);
      } else {
        sections.push({
          key: groupKey,
          title: video.sourcePlaylistTitle || "Queued Videos",
          playlistId: video.sourcePlaylistId || "",
          sourcePlaylistEXTag: video.sourcePlaylistEXTag,
          firstVideoId: video.sourceSeedVideoId || video.videoId,
          items: [video],
        });
      }
    }
    return sections;
  }, [isTempQueue, isShuffled, displayVideos]);

  const iframeSrc = useMemo(() => {
    if (!embedBaseUrl) return "";

    try {
      const parsed = new URL(embedBaseUrl);
        parsed.searchParams.set("enablejsapi", "1");
        parsed.searchParams.set("origin", window.location.origin);

      const targetVideoId = usesRollingEmbed ? activeVideoId : initialVideoId;
      if (targetVideoId) {
        const pathParts = parsed.pathname.split("/");
        pathParts[pathParts.length - 1] = targetVideoId;
        parsed.pathname = pathParts.join("/");
      }
        if (usesRollingEmbed && displayVideos.length > 0) {
        parsed.searchParams.delete("list");
        parsed.searchParams.delete("listType");
        parsed.searchParams.set(
          "playlist",
          BuildEmbedPlaylistParam(displayVideos, activeVideoId),
        );
      }

      return parsed.toString();
    } catch {
      return embedBaseUrl;
    }
  }, [embedBaseUrl, activeVideoId, initialVideoId, usesRollingEmbed, displayVideos]);

  const activeVideo = useMemo(
    () => videos.find((v) => v.videoId === activeVideoId),
    [videos, activeVideoId],
  );

  const baseTitle =
    playlistData?.rawTitle || (playlistId ? `Playlist (${playlistId})` : "Playlist");

  const windowTitle =
    activeVideo?.title || embedVideoTitle
      ? `${baseTitle} - ${activeVideo?.title || embedVideoTitle}`
      : baseTitle;

  useEffect(() => {
    document.title = windowTitle;
  }, [windowTitle]);
  
    useEffect(() => {
    const handleEmbedMessage = (event: MessageEvent) => {
      if (
        typeof event.origin !== "string" ||
        (!event.origin.includes("youtube.com") &&
          !event.origin.includes("youtube-nocookie.com"))
      ) {
        return;
      }

      try {
        const payload =
          typeof event.data === "string" ? JSON.parse(event.data) : event.data;

        const videoData = payload?.info?.videoData;
        const newVideoId =
          videoData?.video_id || payload?.info?.videoId || undefined;
        const incomingTitle =
          typeof videoData?.title === "string" ? videoData.title.trim() : "";
        const incomingAuthor =
          typeof videoData?.author === "string" ? videoData.author.trim() : "";

        if (incomingTitle) {
          setEmbedVideoTitle(incomingTitle);
        }

        const embedQueueIds = payload?.info?.playlist;
        if (
          isShuffled &&
          !usesRollingEmbed &&
          Array.isArray(embedQueueIds) &&
          embedQueueIds.length > 0 &&
          videos.length > 0
        ) {
          const byId = new Map(videos.map((v) => [v.videoId, v]));
          const reordered: PlaylistVideoItem[] = [];
          for (const vid of embedQueueIds) {
            const match = byId.get(vid);
            if (match) {
              reordered.push(match);
              byId.delete(vid);
            }
          }
          for (const leftover of byId.values()) {
            reordered.push(leftover);
          }
          if (reordered.length > 0) {
            setShuffledVideos(reordered);
          }
        }

        if (typeof newVideoId === "string" && newVideoId.length === 11) {
          if (newVideoId !== activeVideoId) {
            setActiveVideoId(newVideoId);
          }

          if (!isTempQueue && playlistId) {
            setPlaylistData((prev) => {
              const existing = prev?.videos ?? [];
              if (existing.some((v) => v.videoId === newVideoId)) {
                return prev;
              }
              const newItem: PlaylistVideoItem = {
                title: incomingTitle || newVideoId,
                author: incomingAuthor,
                length: "",
                videoId: newVideoId,
                videoUrl: `${YT_BASE}/watch?v=${newVideoId}`,
                thumbnailUrl: `${YT_IMG_BASE}${newVideoId}/mqdefault.jpg`,
              };
              const updated: ScrapedPlaylistData = {
                playlistId,
                rawTitle: prev?.rawTitle || `Mix (${playlistId})`,
                safeTitle: prev?.safeTitle || playlistId,
                currentVideoId: newVideoId,
                videos: [...existing, newItem],
              };
              browser.storage.local
                .set({ [`playlist_cache_${playlistId}`]: updated })
                .catch(() => {});
              return updated;
            });
          }
        }
      } catch {
        // Ignore non-JSON postMessages
      }
    };

    window.addEventListener("message", handleEmbedMessage);
    return () => {
      window.removeEventListener("message", handleEmbedMessage);
    };
  }, [activeVideoId, isTempQueue, playlistId, isShuffled, usesRollingEmbed, videos]);

  const containerClasses = [
    "RYPP",
    autoHide ? "auto-hide" : "",
    drawerHovered ? "drawer-hovered" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={containerClasses}>
      <div className="RYPP-video">
        {iframeSrc && (
          <iframe
            ref={iframeRef}
            key={embedBaseUrl}
            src={iframeSrc}
            title={windowTitle}
            onLoad={() => {
              iframeRef.current?.contentWindow?.postMessage(
                JSON.stringify({ event: "listening" }),
                "*",
              );
              if (isShuffled && !usesRollingEmbed) {
              setTimeout(() => sendEmbedShuffle(true), 150);
            }
            }}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        )}
      </div>

      {autoHide && (
        <div
          className="RYPP-hover-edge"
          onMouseEnter={() => setDrawerHovered(true)}
          title="Hover to show playlist"
        />
      )}

      <aside
        className="RYPP-playlist"
        onMouseEnter={() => setDrawerHovered(true)}
        onMouseLeave={() => setDrawerHovered(false)}
      >
        <header>
          <div className="_h1" title={baseTitle}>
            {baseTitle}
          </div>
          <p>
            <span>
              {videos.length > 0
                ? `${videos.length} videos`
                : "No scraped items"}
            </span>
            <button
              type="button"
              className={`RYPP-btn ${!autoHide ? "active" : ""}`}
              onClick={() => setAutoHide((prev) => !prev)}
              title={
                autoHide
                  ? "Pin drawer open"
                  : "Auto-hide drawer when mouse leaves"
              }
            >
              {autoHide ? "Pin" : "Auto-Hide"}
            </button>
          </p>        
    
            {(videos.length > 1 || isTempQueue || youtubePlaylistUrl) && (
            <div className="RYPP-header-actions">
                {videos.length > 1 && (
              <>
                <button
                  type="button"
                  className={`RYPP-btn ${isShuffled ? "active" : ""}`}
                  onClick={handleToggleShuffle}
                  title={isShuffled ? "Disable shuffle" : "Shuffle playlist"}
                >
                  {isShuffled ? "Shuffled" : "Shuffle"}
                </button>
                {isShuffled && (
                  <button
                    type="button"
                    className="RYPP-btn"
                    onClick={handleReshuffle}
                    title="Generate a new shuffle order"
                  >
                    Reshuffle
                  </button>
                )}
              </>
            )}
              {isTempQueue ? (
                <button
                  type="button"
                  className="RYPP-btn"
                  onClick={async () => {
                    await ClearTempQueue();
                    setIsShuffled(false);
                    setShuffledVideos([]);
                    setPlaylistData({
                      playlistId: "TEMP_QUEUE",
                      rawTitle: "Temporary Queue",
                      safeTitle: "Temporary_Queue",
                      videos: [],
                    });
                  }}
                >
                  Clear Queue
                </button>
              ) : (
                youtubePlaylistUrl && (
                  <a
                    className="RYPP-btn"
                    href={youtubePlaylistUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{ textDecoration: "none" }}
                  >
                    Open on YT
                  </a>
                )
              )}
            </div>
          )}

        </header>

        <div className="RYPP-items">
          {videos.length > 0 ? 
            (groupedSections.map((section) => {
              const isCollapsed =
                isTempQueue &&
                section.key !== "default" &&
                Boolean(collapsedGroups[section.key]);

              // When collapsed, keep only the currently playing video visible
              const visibleItems = isCollapsed
                ? section.items.filter((v) => v.videoId === activeVideoId)
                : section.items;

              return (
                <div key={section.key} className="RYPP-group">
                  {isTempQueue && section.key !== "default" && (
                    <div
                      className="RYPP-group-header"
                      onClick={() =>
                        setCollapsedGroups((prev) => ({
                          ...prev,
                          [section.key]: !isCollapsed,
                        }))
                      }
                    >
                      <span>
                        {isCollapsed ? "▸" : "▾"} {section.title} (
                        {section.items.length})
                      </span>
                      {section.playlistId &&
                        section.playlistId !== "unknown" && 
                        section.playlistId !== "TLPQM_DOM_QUEUE" && (
                          <a
                            href={
                              section.sourcePlaylistEXTag === "isMix" ||
                              section.playlistId.toUpperCase().startsWith("RD")
                                ? `${YT_BASE}/watch?v=${encodeURIComponent(section.firstVideoId)}&list=${encodeURIComponent(section.playlistId)}`
                                : `${YT_BASE}/playlist?list=${encodeURIComponent(section.playlistId)}`
                            }
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            title="Open playlist on YouTube"
                          >
                            YT ↗
                          </a>
                        )}
                    </div>
                  )}

                   {visibleItems.length > 0 && (
                    <ol className={isCollapsed ? "collapsed-active-only" : undefined}>
                      {visibleItems.map((video) => {
                        const isSelected = video.videoId === activeVideoId;
                        const thumbSrc = `${YT_IMG_BASE}${video.videoId}/mqdefault.jpg`;
                        return (
                          <li
                            key={video.videoId}
                            ref={isSelected ? activeItemRef : null}
                            className={isSelected ? "selected" : undefined}
                            onClick={() => {
                              setActiveVideoId(video.videoId);
                              if (!usesRollingEmbed) {
                                const targetIdx = videos.findIndex((v) => v.videoId === video.videoId);
                                if (targetIdx >= 0) {
                                  iframeRef.current?.contentWindow?.postMessage(
                                    JSON.stringify({
                                      event: "command",
                                      func: "playVideoAt",
                                      args: [targetIdx],
                                    }),
                                    "*",
                                  );
                                }
                              }
                            }}
                          >
                            <img
                              src={thumbSrc}
                              alt=""
                              loading="lazy"
                              onError={(e) => {
                              if (!e.currentTarget.src.endsWith("/default.jpg")) {
                                e.currentTarget.src = `${YT_IMG_BASE}${video.videoId}/default.jpg`;
                              } else {
                                e.currentTarget.onerror = null;
                                e.currentTarget.style.visibility = "hidden";
                              }
                            }}
                            />
                            <p>
                              <span>{video.title || video.videoId}</span>
                              <small>
                                {[video.author, video.length]
                                  .filter(Boolean)
                                  .join(" • ")}
                              </small>
                            </p>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </div>
              );
            })
          ) : (
            <div className="RYPP-empty">
              <p>
                Playlist items weren't loaded from the source page yet.
              </p>
              {youtubePlaylistUrl && (
                <a
                  href={youtubePlaylistUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open Playlist Page on YouTube
                </a>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
