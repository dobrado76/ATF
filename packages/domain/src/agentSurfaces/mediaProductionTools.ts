/**
 * Media production + multi-platform publication tools — preparation verbs only.
 * Never publish, send, deploy, delete or approve.
 */

export const MEDIA_PRODUCTION_READ_TOOLS = [
  'listMediaProductionCapabilities',
  'listPublicationPackages',
  'getPublicationPackage',
  'listMediaProductionDocuments',
  'getMediaProductionDocument',
] as const;

export const MEDIA_PRODUCTION_WRITE_TOOLS = [
  'prepareMediaProductionProject',
  'preparePublicationPackage',
  'analysePublicationPackage',
] as const;

export const MEDIA_PRODUCTION_TOOL_NAMES = [
  ...MEDIA_PRODUCTION_READ_TOOLS,
  ...MEDIA_PRODUCTION_WRITE_TOOLS,
] as const;

export const MEDIA_PRODUCTION_LOOP_SYSTEM = [
  'Media production & distribution tools: listMediaProductionCapabilities, prepareMediaProductionProject, preparePublicationPackage, analysePublicationPackage, listPublicationPackages, getPublicationPackage, listMediaProductionDocuments, getMediaProductionDocument.',
  'Layers are not interchangeable: Media Manager asset ≠ timeline production project ≠ Deliverables Registry entry ≠ platform publication record.',
  'YouTube may use Data API resumable upload when configured — always choose explicit privacy (default public is forbidden). Private upload and public publish need separate HITL approvals.',
  'Spotify audio is RSS/host based; Spotify video is assisted (Creators UI or authorised partner) — never claim a prepared file is already on Spotify.',
  'Preparation is not publication. Do not flip private→public quietly.',
].join(' ');

export type MediaProductionToolResult = { ok: boolean; output: unknown };

export type MediaProductionToolView = {
  capabilities: () => Record<string, unknown>;
  prepareProject: (input: Record<string, unknown>, actor: { employeeId: string }) => Record<string, unknown>;
  preparePublication: (input: Record<string, unknown>, actor: { employeeId: string }) => Record<string, unknown>;
  validatePublication: (packageId: string) => Record<string, unknown>;
  listPackages: (input: { limit?: number }) => Array<Record<string, unknown>>;
  getPackage: (packageId: string) => Record<string, unknown> | null;
  listDocuments: (input: { limit?: number }) => Array<Record<string, unknown>>;
  getDocument: (documentId: string) => Record<string, unknown> | null;
};

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export async function executeMediaProductionTool(
  view: MediaProductionToolView,
  request: Record<string, unknown>,
  options: { actorEmployeeId: string; allowWrites?: boolean },
): Promise<MediaProductionToolResult> {
  const tool = str(request.tool);
  if ((MEDIA_PRODUCTION_WRITE_TOOLS as readonly string[]).includes(tool) && options.allowWrites === false) {
    return { ok: false, output: { message: 'Write tools are not available for this actor.' } };
  }
  const actor = { employeeId: options.actorEmployeeId };
  switch (tool) {
    case 'listMediaProductionCapabilities':
      return { ok: true, output: view.capabilities() };
    case 'prepareMediaProductionProject':
      return { ok: true, output: view.prepareProject(request, actor) };
    case 'preparePublicationPackage':
      return { ok: true, output: view.preparePublication(request, actor) };
    case 'analysePublicationPackage': {
      const packageId = str(request.packageId);
      if (!packageId) return { ok: false, output: { message: 'analysePublicationPackage needs packageId.' } };
      return { ok: true, output: view.validatePublication(packageId) };
    }
    case 'listPublicationPackages':
      return { ok: true, output: { packages: view.listPackages({ limit: Number(request.limit) || 20 }) } };
    case 'getPublicationPackage': {
      const packageId = str(request.packageId);
      if (!packageId) return { ok: false, output: { message: 'getPublicationPackage needs packageId.' } };
      const pkg = view.getPackage(packageId);
      return pkg ? { ok: true, output: { package: pkg } } : { ok: false, output: { message: `Package not found: ${packageId}` } };
    }
    case 'listMediaProductionDocuments':
      return { ok: true, output: { documents: view.listDocuments({ limit: Number(request.limit) || 20 }) } };
    case 'getMediaProductionDocument': {
      const documentId = str(request.documentId);
      if (!documentId) return { ok: false, output: { message: 'getMediaProductionDocument needs documentId.' } };
      const doc = view.getDocument(documentId);
      return doc ? { ok: true, output: { document: doc } } : { ok: false, output: { message: `Document not found: ${documentId}` } };
    }
    default:
      return { ok: false, output: { message: `Unknown media production tool: ${tool}` } };
  }
}
