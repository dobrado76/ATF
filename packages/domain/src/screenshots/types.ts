export const SCREENSHOT_SCHEMA = 'mcc.screenshots' as const;
export const SCREENSHOT_SCHEMA_VERSION = 1 as const;

export type ScreenshotCaptureMode = 'region' | 'window' | 'screen' | 'all_monitors';

export type ScreenshotDraftState =
  | 'empty'
  | 'composing'
  | 'dismissed'
  | 'sending'
  | 'sent'
  | 'send_failed'
  | 'discarded';

export type ScreenshotAnnotationKind =
  | 'crop'
  | 'rectangle'
  | 'arrow'
  | 'highlight'
  | 'freehand'
  | 'text'
  | 'blur'
  | 'marker';

export type ScreenshotAnnotation = {
  id: string;
  kind: ScreenshotAnnotationKind;
  createdAt: string;
  /** Annotated derivative asset id (never overwrites the source). */
  derivativeAssetId: string;
  notes?: string;
};

export type ScreenshotAsset = {
  id: string;
  libraryId: string;
  createdAt: string;
  updatedAt: string;
  title: string;
  captureMode: ScreenshotCaptureMode;
  relativePath: string;
  thumbnailRelativePath?: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  width: number;
  height: number;
  byteSize: number;
  contentHash: string;
  monitorLabel?: string;
  windowTitle?: string;
  draftId?: string;
  conversationId?: string;
  messageEventId?: string;
  workSpecId?: string;
  parentAssetId?: string;
  annotationOf?: string;
  annotations: ScreenshotAnnotation[];
  tags: string[];
  notes?: string;
  privacyClass?: 'business' | 'sensitive' | 'restricted';
  archived?: boolean;
  /** Related before/after or comparison group. */
  collectionId?: string;
  collectionLabel?: string;
};

export type ScreenshotDraftAttachment = {
  assetId: string;
  order: number;
  label?: string;
};

export type ScreenshotCaptureDraft = {
  id: string;
  libraryId: string;
  destinationEmployeeId: string | null;
  conversationId: string | null;
  state: ScreenshotDraftState;
  prompt: string;
  attachments: ScreenshotDraftAttachment[];
  createdAt: string;
  updatedAt: string;
  lastError?: string;
  /** Idempotency key for send acknowledgements. */
  sendAttemptId?: string;
  sentMessageEventId?: string;
  workSpecId?: string;
};

export type ScreenshotStore = {
  schema: typeof SCREENSHOT_SCHEMA;
  schemaVersion: typeof SCREENSHOT_SCHEMA_VERSION;
  libraryId: string;
  assets: ScreenshotAsset[];
  drafts: ScreenshotCaptureDraft[];
  updatedAt: string;
};

export type ScreenshotComposerBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};
