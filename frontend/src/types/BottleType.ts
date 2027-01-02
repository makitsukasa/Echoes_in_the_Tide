/**
 * The Graphから取得するボトルの生データ
 */
export interface BottleGraphData {
  id: string;
  tokenURI?: string;
  sender?: string;
}

/**
 * IPFSから取得するボトルのメタデータ（全フィールド任意）
 */
export interface BottleMetadata {
  name?: string;
  description?: string;
  message?: string;
  image?: string;
  html?: string;
}

/**
 * Filebaseにアップロードするメタデータ（name・descriptionは必須）
 */
export interface BottleUploadMetadata {
  name: string;
  description: string;
  image: string | null;
}

/**
 * 完全なボトルデータ（Graph + メタデータ）
 */
export interface BottleData extends BottleGraphData {
  name?: string;
  description?: string;
  message?: string;
  image?: string;
  html?: string;
  date?: string;
  status?: string;
  interactions?: number;
  owner?: string;
  metadata_url?: string;
  claimable?: boolean;
}

/**
 * ユーザーが所有するボトルの型
 */
export interface Bottle {
  id: string;
  tokenId: string;
  tokenURI: string;
  name?: string;
  description?: string;
  message?: string;
  image?: string;
  html?: string;
  date: string;
  status: string;
  timestamp: string;
  claimedAt?: number;
  generated?: boolean;
}
