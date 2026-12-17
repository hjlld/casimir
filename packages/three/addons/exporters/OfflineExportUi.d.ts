export interface OfflineExportUiOptions {
  title?: string;
  showOverlay?: boolean;
  pauseAnimationFrames?: boolean;
}

export interface OfflineExportProgress {
  message?: string;
  current?: number;
  total?: number;
  indeterminate?: boolean;
  elapsedMs?: number;
}

export class OfflineExportUi {
  constructor(options?: OfflineExportUiOptions);
  readonly title: string;
  readonly overlayShown: boolean;
  readonly rafCallbacksSuppressed: number;
  open(message?: string): void;
  update(progress?: OfflineExportProgress): void;
  close(): void;
}

export default OfflineExportUi;
