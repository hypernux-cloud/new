
export interface ScriptStep {
  time: string;
  narration: string;
  visual: string;
  imagePrompt: string;
}

export interface ShortsScriptResponse {
  titles: string[];
  description: string;
  tags: string[];
  script: ScriptStep[];
}

export interface CuratedNewsItem {
  category: string;
  originalTitle: string;
  optimizedTitleA: string;
  thumbnailCopy: string;
  source: string;
  url: string;
  summary: string;
}

export interface CuratedNewsResponse {
  items: CuratedNewsItem[];
  topTrends: string[];
  bestUploadTime: string;
}

export interface ThumbnailSet {
  mainText: string;
  subText: string;
  emotion: string;
  background: string;
  color: string;
}

export interface ShortsStrategyResponse {
  titles: {
    a: string;
    b: string;
    c: string;
    recommendation: string;
    reason: string;
  };
  thumbnails: {
    a: ThumbnailSet;
    b: ThumbnailSet;
    c: ThumbnailSet;
  };
  hashtags: string[];
}

export enum AppStatus {
  IDLE = 'IDLE',
  LOADING = 'LOADING',
  SUCCESS = 'SUCCESS',
  ERROR = 'ERROR'
}

export interface WordPressConfig {
  url: string;
  username: string;
  appPassword: string;
}
