/**
 * Phone multi-attach (“Attach all”) contracts after the Android MIME/label fix.
 *
 * After home restart + phone hard-refresh on Chat:
 * 1. Paperclip opens the gallery via a label-driven picker (not input.click()).
 * 2. Single JPG/PNG → “Attaching…” then a chip / success hint.
 * 3. Multi-select → chips for each, or “Attached N of M” + the exact error text.
 * 4. Empty-MIME Android Camera_*.jpg compresses (not “too large”).
 * 5. Paste screenshot still works on the same stageClipboard path.
 */

/** Progress hint while phone files are prepared and staged. */
export function phoneAttachProgressHint(fileCount: number): string {
  return fileCount > 1 ? `Attaching ${fileCount} files…` : 'Attaching…';
}

/** Final status after a phone multi/single attach attempt. */
export function phoneAttachResultHint(input: {
  okCount: number;
  total: number;
  lastError?: string;
  singleName?: string;
}): string {
  const { okCount, total, lastError = '', singleName } = input;
  if (okCount === total && total > 0) {
    return total > 1 ? `Attached ${okCount} files.` : `Attached ${singleName || 'file'}.`;
  }
  if (okCount > 0) {
    return `Attached ${okCount} of ${total}. ${lastError}`.trim();
  }
  return lastError || 'Attach failed.';
}

/** Exact “too large” copy that empty-MIME camera JPEGs must not hit when compression runs. */
export const PHONE_ATTACH_TOO_LARGE_WITHOUT_COMPRESSION =
  'That file is too large to send from the phone. Try a smaller photo or a screenshot.';

export const PHONE_ATTACH_STILL_TOO_LARGE_AFTER_COMPRESSION =
  'That photo is still too large after compression. Try a screenshot or a smaller crop.';

/** Clipboard Paste empty-state hint (screenshot path). */
export const PHONE_ATTACH_PASTE_EMPTY_HINT =
  'No image on the clipboard. Copy a screenshot, then tap Paste.';
