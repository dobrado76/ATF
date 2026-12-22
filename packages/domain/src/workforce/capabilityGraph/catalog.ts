import type { BuiltinCapabilityId, CapabilityDefinition, CapabilityId, CapRequirement } from './types.js';

/** Built-in organisational capabilities. References chips, skills and runtimes — does not duplicate those registries. */
export const BUILTIN_CAPABILITIES: CapabilityDefinition[] = [
  {
    id: 'planning',
    title: 'Planning',
    summary: 'Break objectives into routed work.',
    tags: ['organisation'],
    employeeChips: ['plan'],
    verificationChips: ['plan'],
    skillHints: ['work-execution', 'plan'],
  },
  {
    id: 'delegation',
    title: 'Delegation',
    summary: 'Assign work to another employee within standing authority.',
    tags: ['organisation'],
    employeeChips: ['delegate'],
    verificationChips: ['delegate'],
    authorityNeeds: ['delegate_task'],
  },
  {
    id: 'review',
    title: 'Review',
    summary: 'Critique plans, code or decisions without executing them.',
    tags: ['quality'],
    employeeChips: ['review'],
    verificationChips: ['review'],
  },
  {
    id: 'web_research',
    title: 'Web research',
    summary: 'Gather and synthesise information from authorised sources.',
    tags: ['research'],
    employeeChips: ['research'],
    verificationChips: ['research'],
    runtimeNeeds: ['instruction', 'network'],
    skillHints: ['research', 'web'],
    dependsOn: ['model_inference'],
  },
  {
    id: 'knowledge_curation',
    title: 'Knowledge curation',
    summary: 'Maintain wiki and institutional knowledge without inventing sources.',
    tags: ['knowledge'],
    employeeChips: ['knowledge'],
    verificationChips: ['knowledge'],
    skillHints: ['curator', 'knowledge'],
  },
  {
    id: 'scientific_citation',
    title: 'Scientific citation verification',
    summary: 'Check citations against authorised knowledge sources.',
    tags: ['research', 'knowledge'],
    dependsOn: ['web_research', 'knowledge_curation'],
    skillHints: ['citation', 'research'],
  },
  {
    id: 'code_editing',
    title: 'Code editing',
    summary: 'Change software in an isolated workspace.',
    tags: ['software'],
    employeeChips: ['code'],
    verificationChips: ['code'],
    runtimeNeeds: ['instruction', 'filesystem_write', 'shell'],
    skillHints: ['code', 'engineer'],
    toolProviders: ['copilot_engineer', 'git'],
    dependsOn: ['filesystem_access', 'shell_execution', 'model_inference'],
  },
  {
    id: 'testing',
    title: 'Testing',
    summary: 'Run and record automated tests as evidence.',
    tags: ['software', 'quality'],
    employeeChips: ['tests'],
    verificationChips: ['tests'],
    runtimeNeeds: ['shell'],
    toolProviders: ['node_test', 'git'],
    dependsOn: ['shell_execution'],
  },
  {
    id: 'git_operations',
    title: 'Git operations',
    summary: 'Branch, diff and commit in an isolated worktree.',
    tags: ['software'],
    runtimeNeeds: ['shell', 'filesystem_write'],
    toolProviders: ['git'],
    dependsOn: ['shell_execution', 'filesystem_access'],
  },
  {
    id: 'document_generation',
    title: 'Document generation',
    summary: 'Produce documents from supplied facts.',
    tags: ['writing'],
    employeeChips: ['writing'],
    verificationChips: ['writing'],
    runtimeNeeds: ['instruction'],
    skillHints: ['writing', 'document'],
    toolProviders: ['markdown'],
    dependsOn: ['model_inference'],
  },
  {
    id: 'marketing_campaign',
    title: 'Marketing campaign preparation',
    summary: 'Rank opportunities, propose campaigns and prepare channel content without publishing.',
    tags: ['marketing'],
    employeeChips: ['marketing'],
    verificationChips: ['marketing'],
    runtimeNeeds: ['instruction'],
    skillHints: ['marketing', 'campaign'],
    dependsOn: ['model_inference'],
  },
  {
    id: 'writing',
    title: 'Writing',
    summary: 'Draft prose faithful to supplied facts.',
    tags: ['writing'],
    employeeChips: ['writing'],
    verificationChips: ['writing'],
    dependsOn: ['document_generation'],
  },
  {
    id: 'operations',
    title: 'Operations',
    summary: 'Configure schedules, settings and routine organisational processes.',
    tags: ['operations'],
    employeeChips: ['operations'],
    toolProviders: ['settings'],
  },
  {
    id: 'soe_canon_validation',
    title: 'SOE canon validation',
    summary: 'Validate structured encyclopedia records against the SOE schema and bucket rules.',
    tags: ['soe'],
    toolProviders: ['soe'],
    skillHints: ['soe'],
  },
  {
    id: 'image_generation',
    title: 'Image generation',
    summary: 'Produce images through a capable model or external service.',
    tags: ['media'],
    modelNeeds: ['vision', 'image', 'image_generation'],
    dependsOn: ['model_inference'],
  },
  {
    id: 'ffmpeg_processing',
    title: 'FFmpeg media processing',
    summary: 'Deterministic audio/video trim, concat, extract and encode via FFmpeg.',
    tags: ['media', 'local'],
    toolProviders: ['ffmpeg'],
  },
  {
    id: 'speech_to_text',
    title: 'Speech to text',
    summary: 'Transcribe audio or video speech with an installed STT runtime.',
    tags: ['media', 'speech'],
    toolProviders: ['whisper', 'faster-whisper'],
  },
  {
    id: 'text_to_speech',
    title: 'Text to speech',
    summary: 'Synthesise narration from text with a configured TTS engine.',
    tags: ['media', 'speech'],
    toolProviders: ['tts'],
  },
  {
    id: 'video_compositing',
    title: 'Video compositing',
    summary: 'Assemble clips, narration and subtitles into an export.',
    tags: ['media'],
    dependsOn: ['ffmpeg_processing'],
    toolProviders: ['ffmpeg'],
  },
  {
    id: 'comfyui_runtime',
    title: 'ComfyUI runtime',
    summary: 'Local ComfyUI workflows for image (and compatible video) generation.',
    tags: ['media', 'local'],
    toolProviders: ['comfyui'],
    dependsOn: ['image_generation'],
  },
  {
    id: 'blender_runtime',
    title: 'Blender runtime',
    summary: 'Background Blender jobs for modelling, animation and rendering.',
    tags: ['media', 'local', '3d'],
    toolProviders: ['blender'],
  },
  {
    id: 'external_api_access',
    title: 'External API access',
    summary: 'Call an external HTTP API from an authorised runtime.',
    tags: ['integration'],
    runtimeNeeds: ['network'],
    authorityNeeds: [],
    toolProviders: ['http'],
    dependsOn: ['model_inference'],
  },
  {
    id: 'jev_decision',
    title: 'JEV decision support',
    summary: 'Structured decision framing through the JEV Decision Service.',
    tags: ['decision'],
    toolProviders: ['jev'],
    skillHints: ['jev-decision', 'jev'],
    employeeChips: ['review'],
  },
  {
    id: 'model_inference',
    title: 'Model inference',
    summary: 'A configured model runtime that can answer instructions.',
    tags: ['runtime'],
    runtimeNeeds: ['instruction'],
  },
  {
    id: 'filesystem_access',
    title: 'Filesystem access',
    summary: 'Read or write files in an authorised workspace.',
    tags: ['runtime'],
    runtimeNeeds: ['filesystem_read'],
    toolProviders: ['filesystem'],
  },
  {
    id: 'shell_execution',
    title: 'Shell execution',
    summary: 'Run shell commands in an authorised workspace.',
    tags: ['runtime'],
    runtimeNeeds: ['shell'],
    toolProviders: ['shell'],
  },
  {
    id: 'mcp_tools',
    title: 'MCP tools',
    summary: 'Invoke Model Context Protocol tools from a compatible runtime.',
    tags: ['runtime', 'integration'],
    runtimeNeeds: ['mcp_tools'],
    toolProviders: ['mcp'],
  },
];

const BY_ID = new Map(BUILTIN_CAPABILITIES.map((item) => [item.id, item]));

export function capabilityDefinition(id: CapabilityId, custom: readonly CapabilityDefinition[] = []): CapabilityDefinition | undefined {
  return custom.find((item) => item.id === id) ?? BY_ID.get(id as BuiltinCapabilityId);
}

export function mergeCapabilityCatalog(custom: readonly CapabilityDefinition[] = []): CapabilityDefinition[] {
  const map = new Map<string, CapabilityDefinition>();
  for (const item of BUILTIN_CAPABILITIES) map.set(item.id, item);
  for (const item of custom) map.set(item.id, { ...map.get(item.id), ...item, id: item.id });
  return [...map.values()];
}

/** Default requirements for a Work Engine kind. Alternatives share a groupId. */
export function requirementsForWorkKind(workKind: string): CapRequirement[] {
  switch (workKind) {
    case 'software':
      return [
        { capabilityId: 'code_editing', role: 'mandatory' },
        { capabilityId: 'git_operations', role: 'mandatory' },
        { capabilityId: 'testing', role: 'mandatory' },
        { capabilityId: 'review', role: 'optional' },
      ];
    case 'research':
      return [
        { capabilityId: 'web_research', role: 'mandatory' },
        { capabilityId: 'scientific_citation', role: 'optional' },
        { capabilityId: 'knowledge_curation', role: 'optional' },
      ];
    case 'writing':
      return [
        { capabilityId: 'document_generation', role: 'mandatory', groupId: 'doc', note: 'Any document tool path' },
        { capabilityId: 'writing', role: 'alternative', groupId: 'doc' },
      ];
    case 'marketing':
      return [
        { capabilityId: 'marketing_campaign', role: 'mandatory', groupId: 'mkt', note: 'Marketing chip or document drafting path' },
        { capabilityId: 'document_generation', role: 'alternative', groupId: 'mkt' },
        { capabilityId: 'web_research', role: 'optional' },
        { capabilityId: 'image_generation', role: 'optional' },
      ];
    case 'creative':
      return [
        { capabilityId: 'planning', role: 'mandatory' },
        { capabilityId: 'image_generation', role: 'optional' },
        { capabilityId: 'ffmpeg_processing', role: 'optional' },
        { capabilityId: 'speech_to_text', role: 'optional' },
        { capabilityId: 'text_to_speech', role: 'optional' },
        { capabilityId: 'video_compositing', role: 'optional' },
        { capabilityId: 'review', role: 'optional' },
      ];
    case 'operations':
      return [
        { capabilityId: 'operations', role: 'mandatory' },
        { capabilityId: 'planning', role: 'optional' },
      ];
    default:
      return [
        { capabilityId: 'planning', role: 'optional' },
        { capabilityId: 'model_inference', role: 'mandatory' },
      ];
  }
}

const REQUEST_SIGNALS: Array<{ pattern: RegExp; requirement: CapRequirement }> = [
  { pattern: /\b(jev|decision service)\b/i, requirement: { capabilityId: 'jev_decision', role: 'mandatory' } },
  { pattern: /\b(soe|encyclopedia)\b/i, requirement: { capabilityId: 'soe_canon_validation', role: 'mandatory' } },
  { pattern: /\b(image|illustration|cover art|generate (?:an )?image)\b/i, requirement: { capabilityId: 'image_generation', role: 'mandatory' } },
  { pattern: /\b(transcri(?:be|ption)|speech.?to.?text|whisper|subtitle|caption)\b/i, requirement: { capabilityId: 'speech_to_text', role: 'mandatory' } },
  { pattern: /\b(text.?to.?speech|tts|narrat(?:e|ion)|voice.?over)\b/i, requirement: { capabilityId: 'text_to_speech', role: 'mandatory' } },
  { pattern: /\b(ffmpeg|concat(?:enate)? (?:clips|video)|mux|encode video)\b/i, requirement: { capabilityId: 'ffmpeg_processing', role: 'mandatory' } },
  { pattern: /\b(comfyui|stable diffusion workflow)\b/i, requirement: { capabilityId: 'comfyui_runtime', role: 'mandatory' } },
  { pattern: /\b(blender|3d render|gltf|glb)\b/i, requirement: { capabilityId: 'blender_runtime', role: 'mandatory' } },
  { pattern: /\b(citation|cite|doi|pubmed)\b/i, requirement: { capabilityId: 'scientific_citation', role: 'mandatory' } },
  { pattern: /\b(mcp|tool call)\b/i, requirement: { capabilityId: 'mcp_tools', role: 'optional' } },
  { pattern: /\b(external api|http (?:get|post)|webhook)\b/i, requirement: { capabilityId: 'external_api_access', role: 'mandatory' } },
  { pattern: /\b(git|worktree|branch|commit|diff)\b/i, requirement: { capabilityId: 'git_operations', role: 'mandatory' } },
];

/** Merge kind defaults with request-specific signals. Deduplicates by capabilityId, keeping the stricter role. */
export function inferCapabilityRequirements(input: { workKind: string; request: string }): CapRequirement[] {
  const byId = new Map<string, CapRequirement>();
  const rank = (role: CapRequirement['role']) => (role === 'mandatory' ? 0 : role === 'alternative' ? 1 : 2);
  const add = (item: CapRequirement) => {
    const prior = byId.get(item.capabilityId);
    if (!prior || rank(item.role) < rank(prior.role)) byId.set(item.capabilityId, item);
  };
  for (const item of requirementsForWorkKind(input.workKind)) add(item);
  for (const signal of REQUEST_SIGNALS) {
    if (signal.pattern.test(input.request)) add(signal.requirement);
  }
  return [...byId.values()];
}

export function chipToCapabilities(chip: string, catalog: readonly CapabilityDefinition[]): CapabilityId[] {
  const needle = chip.trim().toLowerCase();
  return catalog.filter((item) => item.employeeChips?.some((value) => value.toLowerCase() === needle) || item.verificationChips?.some((value) => value.toLowerCase() === needle)).map((item) => item.id);
}
