export interface RuntimeMessage {
  action: string;
  data?:
    | CloseTabData
    | OpenPopoutData
    | RotateVideoData
    | StoreDimensionsAndPositionData
    | ExportPlaylistData;
}

export interface CloseTabData {
  enforceDomainRestriction: boolean;
}

export interface OpenPopoutData {
  closeTab: boolean;
  enforceDomainRestriction: boolean;
}

export interface RotateVideoData {
  rotationAmount: number;
}

export interface StoreDimensionsAndPositionData {
  dimensions: {
    width?: number;
    height?: number;
  };
  position: {
    top?: number;
    left?: number;
  };
}
export type PlaylistExportFormat = "json" | "csv" | "txt";

export type PlaylistEXTag = "isMix" | "isQueue" | "isPrivate" | "WL";

export interface PlaylistVideoItem {
  title: string;
  author: string;
  length: string;
  videoId: string;
  videoUrl: string;
  thumbnailUrl: string;
  viewCount?: string;
  publishedDate?: string;
  sourcePlaylistId?: string;
  sourcePlaylistTitle?: string;
  sourcePlaylistEXTag?: PlaylistEXTag;
  sourceSeedVideoId?: string;
}

export interface ScrapedPlaylistData {
  playlistId: string;
  rawTitle: string;
  safeTitle: string;
  currentVideoId?: string;
  sourcePlaylistEXTag?: PlaylistEXTag;
  isShuffled?: boolean;
  videos: PlaylistVideoItem[];
}

export interface ExportPlaylistData {
  format: PlaylistExportFormat;
}