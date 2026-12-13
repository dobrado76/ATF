import net from 'node:net';
import { IPC } from '../../shared/contracts.js';
import { isLoopbackAddress, isTailscaleIpv4 } from './paths.js';

export const LIBRARY_ACCESS_PORT = 47321;

/** Loopback, a Tailscale address, or a hostname. Never every interface or a LAN/public IP. */
export function acceptableListenHost(host: string): boolean {
  if (!host || /\s/.test(host)) return false;
  if (host === '0.0.0.0' || host === '::' || host === '[::]' || host === '*') return false;
  if (isLoopbackAddress(host) || isTailscaleIpv4(host)) return true;
  return net.isIP(host) === 0;
}

/** Channels that always run on this computer. */
const STAY_LOCAL = new Set<string>([
  IPC.libraryOpen,
  IPC.libraryStatus,
  IPC.libraryListAvailable,
  IPC.libraryPickHome,
  IPC.libraryCreate,
  IPC.libraryRename,
  IPC.libraryDelete,
  IPC.libraryRelocate,
  IPC.librarySelect,
  IPC.demoCatalogue,
  IPC.demoInstall,
  IPC.demoReset,
  IPC.demoRemove,
  IPC.demoValidate,
  IPC.demoScenariosList,
  IPC.demoScenarioStart,
  IPC.demoScenarioVerify,
  IPC.demoSettingsSet,
  IPC.libraryAccessStatus,
  IPC.libraryAccessPair,
  IPC.libraryAccessUnpair,
  IPC.libraryAccessRefresh,
  IPC.libraryAccessConfigureServer,
  IPC.libraryAccessRevealToken,
  IPC.libraryAccessDetectTailscale,
  IPC.libraryAccessFirewallRule,
  IPC.settingsGet,
  IPC.settingsSet,
  IPC.screenshotCapture,
  IPC.screenshotGetDraft,
  IPC.screenshotUpdatePrompt,
  IPC.screenshotDismiss,
  IPC.screenshotDiscard,
  IPC.screenshotRemoveAttachment,
  IPC.screenshotReorder,
  IPC.screenshotSend,
  IPC.screenshotList,
  IPC.screenshotGet,
  IPC.screenshotReadDataUrl,
  IPC.screenshotPaste,
  IPC.screenshotOpenComposer,
  IPC.screenshotSetShortcut,
  IPC.screenshotShortcutStatus,
  IPC.screenshotCompleteRegion,
  IPC.screenshotNotice,
  // stagePaths / openPreview need local disk paths or a desktop shell — stay on this computer.
  // Draft/clipboard/dataUrl staging runs on the library owner (home) so the phone can attach.
  IPC.workforceChatAttachmentsStagePaths,
  IPC.workforceChatAttachmentsOpenPreview,
  IPC.mediaManagerList,
  IPC.mediaManagerGet,
  IPC.mediaManagerCollection,
  IPC.mediaManagerCreateCollection,
  IPC.mediaManagerUpdateAsset,
  IPC.mediaManagerReadDataUrl,
  IPC.mediaManagerImport,
  IPC.mediaManagerRunAction,
  IPC.mediaManagerRebuild,
  IPC.uiStateGet,
  IPC.uiStateSet,
  IPC.appGetInfo,
  IPC.appCheckUpdate,
  IPC.appInstallUpdate,
  IPC.appCheckRemoteUpdate,
  IPC.appInstallRemoteUpdate,
  IPC.appOpenHelp,
  IPC.pasdSupportStatus,
  IPC.pasdSupportSync,
  IPC.pasdSupportAsk,
  IPC.pasdSupportSearchOffline,
  IPC.pasdSupportConsult,
  IPC.pasdSupportUiContext,
  IPC.pasdSupportResolveGuidance,
  IPC.pasdSupportLiveSession,
  IPC.pasdSupportLiveStart,
  IPC.pasdSupportLiveAction,
  IPC.supervisorStatus,
  IPC.supervisorRestart,
  IPC.telegramStatus,
  IPC.telegramSetEnabled,
  IPC.telegramSetToken,
  IPC.telegramClearToken,
  IPC.telegramTest,
  IPC.telegramBeginPairing,
  IPC.telegramConfirmPairing,
  IPC.telegramRejectPairing,
  IPC.telegramRevoke,
  IPC.telegramSetDefaults,
  IPC.telegramSetNotifications,
  IPC.telegramReleaseHeld,
  IPC.telegramDismissHeld,
  IPC.telegramClearHeld,
  IPC.shellReveal,
  IPC.shellOpenPath,
  IPC.shellOpenExternalEditor,
  IPC.shellOpenExternalUrl,
  IPC.shellPickDirectory,
  IPC.shellPickFiles,
  IPC.shellRevealAbsolute,
  IPC.shellOpenAbsolute,
  IPC.shellPickLsmProject,
  IPC.shellLaunchLsmProject,
  IPC.shellPreviewLocalFile,
  IPC.documentsShowContextMenu,
  IPC.globalTrackerSnapshot,
  IPC.globalTrackerSetTracked,
  IPC.motivationDailyQuote,
  IPC.motivationDeleteQuote,
  IPC.debugLog,
  IPC.eventsChanged,
  IPC.eventsDocumentsFsChanged,
  IPC.eventsWikiChanged,
]);

const BLOCKED_REMOTE = new Map<string, string>([
  [IPC.importScanFolder, 'Folder import reads disks on the computer that owns the library. Run it on the home desktop, or switch to a library stored on this computer.'],
  [IPC.importScanGit, 'Git import reads a repository on the computer that owns the library. Run it on the home desktop, or switch to a library stored on this computer.'],
  [IPC.libraryProfileImportImage, 'Choosing a logo reads a file on this computer. Change the logo on the computer that stores the library.'],
  [IPC.newsFolioImportVault, 'Importing a NewsFolio folder reads disks on the computer that owns the library. Run it on the home desktop.'],
  [IPC.knowledgeFoundationsImportPackage, 'Importing a knowledge package folder reads disks on the computer that owns the library. Run it on the home desktop.'],
  [IPC.knowledgeFoundationsExportPackage, 'Exporting a knowledge package writes to a folder on the computer that owns the library. Run it on the home desktop.'],
  [IPC.principalContextPickZip, 'Picking a Principal Context ZIP reads local disks on the computer that owns the library. Run it on the home desktop.'],
  [IPC.principalContextExportVault, 'Exporting a Principal Context Vault writes to disks on the computer that owns the library. Run it on the home desktop.'],
  [IPC.shellLaunchLsmProject, 'LSM Studio launches on the computer that stores the library. This library is on the home server, so open the project there. A downloaded copy is not saved back.'],
]);

export type ForwardDecision = 'local' | 'forward' | 'blocked';

export function forwardDecision(channel: string, mode: 'local' | 'remote' | 'none'): ForwardDecision {
  if (mode !== 'remote') return 'local';
  if (BLOCKED_REMOTE.has(channel)) return 'blocked';
  if (STAY_LOCAL.has(channel)) return 'local';
  if (!channel.startsWith('mmg:')) return 'local';
  return 'forward';
}

/**
 * Channels the phone HTTP `/v1/invoke` may run on the home library host.
 * Draft/clipboard staging must run here so Attach + Paste work after a home restart.
 * Disk pickers / desktop preview stay refused.
 */
export function phoneHostChannel(channel: string): boolean {
  if (channel === IPC.supervisorStatus || channel === IPC.supervisorRestart) return true;
  if (channel === IPC.screenshotUploadFromPhone) return true;
  if (channel.startsWith('mmg:media-manager:')) {
    return channel !== IPC.mediaManagerImport;
  }
  if (!channel.startsWith('mmg:workforce:chatAttachments:')) return false;
  return channel !== IPC.workforceChatAttachmentsStagePaths
    && channel !== IPC.workforceChatAttachmentsOpenPreview;
}

/** Whether phone `/v1/invoke` is allowed to execute this channel on the home host. */
export function phoneHostAllowsInvoke(channel: string): boolean {
  const decision = forwardDecision(channel, 'remote');
  if (decision === 'blocked') return false;
  if (decision === 'forward') return true;
  return phoneHostChannel(channel);
}

export function remoteBlockMessage(channel: string): string {
  return BLOCKED_REMOTE.get(channel) ?? 'That action is not available while this library is on another computer.';
}

const READ_HINT = /(?:^|:)(get|list|status|query|read|search|preview|validate|analytics|snapshot|stamp|diff|history|findings|coverage|expand|graph|benchmark)/i;

export function channelIsMutation(channel: string): boolean {
  if (READ_HINT.test(channel) && !/save|write|set|create|delete|apply|commit/i.test(channel)) return false;
  return /save|create|delete|remove|write|set|apply|commit|rename|move|upload|import|publish|discard|rebase|restore|toggle|upsert|command|connect|disconnect|sync|push|rebuild|backup|migrate|review|transition|patch|queue|dispatch|paste|mkdir|diskAction|cancel|export|compile|record|promote|supersede|report|propose|runIntegrity/i.test(channel);
}

export const COPY_OPENED_MESSAGE =
  'Opened a temporary copy on this computer. It is not the library file. Edits to the copy are not saved back.';

export const FOLDER_STAYS_MESSAGE =
  'That folder stays on the computer that owns the library. Browse it in MCC. This computer cannot open that folder in the file explorer.';

export function offlineMessage(): string {
  return 'The home library is offline. Nothing was saved. Unsaved edits in this window are still here. Try again after this computer can reach the home MCC.';
}

export function deniedMessage(): string {
  return 'The home library refused this connection. Check the pairing token on both computers.';
}

export function unconfirmedMessage(): string {
  return 'The home library did not confirm this change. It was not reported as saved. Unsaved edits are still here. Retrying the same change will not apply it twice.';
}
