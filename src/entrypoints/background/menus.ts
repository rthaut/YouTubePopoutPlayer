import type { Browser } from "wxt/browser";

import {
  YOUTUBE_PLAYLIST_URL_PATTERNS,
  YOUTUBE_VIDEO_URL_PATTERNS,
} from "@/utils/constants";
import Options from "@/utils/options";
import {
  AddVideoToTempQueue,
  GetTempQueue,
  GetVideoIDFromURL,
} from "@/utils/youtube";

import { OpenPopoutBackgroundHelper, OpenPopoutPlayer } from "./popout";

type MenuProperties = Parameters<typeof browser.contextMenus.create>[0];

const GetMenus = async () => {
  const queue = await GetTempQueue();
  const menus: MenuProperties[] = [
    {
      id: "OpenVideo",
      title: browser.i18n.getMessage("LinkContextMenuEntry_OpenVideo_Text"),
      contexts: ["link"],
      targetUrlPatterns: Array.from(YOUTUBE_VIDEO_URL_PATTERNS),
    },
    {
      id: "OpenPlaylist",
      title: browser.i18n.getMessage("LinkContextMenuEntry_OpenPlaylist_Text"),
      contexts: ["link"],
      targetUrlPatterns: Array.from(YOUTUBE_PLAYLIST_URL_PATTERNS),
    },
        {
      id: "AddToQueue",
      title: "Add Video to Popout Queue",
      contexts: ["link"],
      targetUrlPatterns: Array.from(YOUTUBE_VIDEO_URL_PATTERNS),
    },
    {
      id: "AddPlaylistToQueue",
      title: "Add Current Playlist to Popout Queue",
      contexts: ["page", "link"],
      documentUrlPatterns: ["https://www.youtube.com/*"],
    },
    {
      id: "OpenQueue",
      title: queue.length > 0
          ? `Open Popout Queue (${queue.length})`
          : "Open Popout Queue (Empty)",
      enabled: queue.length > 0,
      contexts: ["page", "link"],
      documentUrlPatterns: ["https://www.youtube.com/*"],
    },
    {
      id: "ExportPlaylist",
      title: "Export Playlist As...",
      contexts: ["page", "link"],
      documentUrlPatterns: ["https://www.youtube.com/*"],
     },
     {
       id: "ExportPlaylistJson",
       parentId: "ExportPlaylist",
       title: "JSON (.json)",
       contexts: ["page", "link"],
     },
     {
       id: "ExportPlaylistCsv",
       parentId: "ExportPlaylist",
       title: "CSV (.csv)",
       contexts: ["page", "link"],
     },
     {
       id: "ExportPlaylistTxt",
       parentId: "ExportPlaylist",
       title: "Plain Text (.txt)",
       contexts: ["page", "link"],
     },
  ];

  const showRotationMenus = await Options.GetLocalOption(
    "behavior",
    "showRotationMenus",
  );

  if (showRotationMenus !== false) {
    menus.push({
      id: "OpenVideoRotateLeft",
      title: browser.i18n.getMessage(
        "LinkContextMenuEntry_OpenVideoRotateLeft_Text",
      ),
      contexts: ["link"],
      targetUrlPatterns: Array.from(YOUTUBE_VIDEO_URL_PATTERNS),
    });
    menus.push({
      id: "OpenVideoRotateRight",
      title: browser.i18n.getMessage(
        "LinkContextMenuEntry_OpenVideoRotateRight_Text",
      ),
      contexts: ["link"],
      targetUrlPatterns: Array.from(YOUTUBE_VIDEO_URL_PATTERNS),
    });
  }

  return menus;
};

const OnMenuClicked = async (
  info: Browser.contextMenus.OnClickData,
  tab: Browser.tabs.Tab | undefined,
) => {

  switch (info.menuItemId) {
    case "OpenVideo":
    case "OpenPlaylist":
        if (!info.linkUrl) {
    return;
  }

      OpenPopoutBackgroundHelper({
        url: info.linkUrl,
        tabId: tab?.id,
        includeList: info.menuItemId === "OpenPlaylist", // omit playlist when opening video only
        allowCloseTab: true,
        allowCloseTabOnAnyDomain: false,
      });
      break;
    case "AddToQueue": {
      if (!info.linkUrl) {
        return;
      }
      const videoId = GetVideoIDFromURL(info.linkUrl);
      if (videoId) {
        await AddVideoToTempQueue(videoId);
      }
      break;
    }

    case "AddPlaylistToQueue": {
      if (!tab?.id) {
        return;
      }
      await browser.tabs.sendMessage(tab.id, {
        action: "add-playlist-to-temp-queue",
      });
      break;
    }

    case "OpenQueue": {
      const queue = await GetTempQueue();
      if (queue.length > 0) {
        await OpenPopoutPlayer({
          id: queue[0]?.videoId,
          list: "TEMP_QUEUE",
          originTabId: tab?.id ?? -1,
        });
      }
      break;
    }

    case "OpenVideoRotateLeft":
      if (!info.linkUrl) {
    return;
  }
      OpenPopoutBackgroundHelper({
        url: info.linkUrl,
        tabId: tab?.id,
        allowCloseTab: true,
        allowCloseTabOnAnyDomain: false,
        rotation: 270,
      });
      break;

    case "OpenVideoRotateRight":
      if (!info.linkUrl) {
    return;
  }
      OpenPopoutBackgroundHelper({
        url: info.linkUrl,
        tabId: tab?.id,
        allowCloseTab: true,
        allowCloseTabOnAnyDomain: false,
        rotation: 90,
      });
      break;

    case "ExportPlaylistJson":
    case "ExportPlaylistCsv":
    case "ExportPlaylistTxt": {
    if (!tab?.id) break;
    const format =
      info.menuItemId === "ExportPlaylistCsv"
        ? "csv"
        : info.menuItemId === "ExportPlaylistTxt"
          ? "txt"
          : "json";
    await browser.tabs.sendMessage(tab.id, {
      action: "export-playlist",
      data: { format },
    });
    break;
  }
}};

const CreateMenus = async (reset = true) => {
  try {
    if (reset) {
      await browser.contextMenus.removeAll();
    }

    if (!browser.contextMenus.onClicked.hasListener(OnMenuClicked)) {
      browser.contextMenus.onClicked.addListener(OnMenuClicked);
    }

    const menus = await GetMenus();
    menus.forEach((menu) => browser.contextMenus.create(menu));
  } catch (ex) {
    console.error("Failed to initialize context menus", ex);
  }
};

/**
 * Initializes menus and event handlers
 */
  export const InitMenus = async () => {
  CreateMenus();
  browser.storage.local.onChanged.addListener((changes) => {
    const changedKeys = Object.keys(changes);
    if (
      changedKeys.includes("behavior.showRotationMenus") ||
      changedKeys.includes("temp_queue")
    ) {
      CreateMenus(true);
    }
  });
};
