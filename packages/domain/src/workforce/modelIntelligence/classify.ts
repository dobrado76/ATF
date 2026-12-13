import type { ExecutionTier, ModelCapabilityDomain, TaskAssessment, TaskComplexityLevel, TaskMediaIntent } from './types.js';

export type ClassifyTaskInput = {
  title: string;
  description?: string;
  workKind?: string;
  positionTitle?: string;
  requiredCapabilities?: readonly string[];
  requiredTools?: readonly string[];
  estimatedContextTokens?: number;
  reversible?: boolean;
  privacyLocalOnly?: boolean;
  requiresApprovalGate?: boolean;
};

const LABELS: Record<TaskComplexityLevel, TaskAssessment['complexityLabel']> = {
  1: 'Trivial',
  2: 'Routine',
  3: 'Substantial',
  4: 'Complex',
  5: 'Critical',
};

const IMAGE_GENERATION_RE =
  /\b(?:generate\s+(?:an?\s+)?image|create\s+(?:an?\s+)?image|render\s+(?:an?\s+)?image|image\s+generation|illustrations?|artwork|photo(?:graph)?s?|portraits?|banners?|thumbnails?|logos?|visual\s+assets?|ragdoll|hero\s+art)\b/i;

const DIAGRAM_RE =
  /\b(?:diagrams?|flowcharts?|mermaid|svg|sequence\s+diagrams?|architecture\s+diagrams?|erd|entity[- ]relationship\s+diagrams?|mind\s+maps?|wireframes?)\b/i;

const INFOGRAPHIC_RE =
  /\b(?:infographics?|notebooklm\s+infographic)\b/i;

const PRESENTATION_RE =
  /\b(?:powerpoint|pptx|presentations?|slide\s+decks?|slides|pitch\s+decks?|keynote)\b/i;

const MUSIC_GENERATION_RE =
  /\b(?:generate\s+(?:a\s+)?(?:music|song|track|soundtrack|jingle|beat|melody)|compose\s+(?:music|a\s+song|a\s+soundtrack|a\s+score)|music\s+generation|background\s+music|lyria|eleven(?:labs)?\s+music)\b/i;

const SOUND_EFFECTS_RE =
  /\b(?:sound\s+effects?|sfx|foley|ambient\s+sound|audio\s+effect|sound\s+design|generate\s+(?:a\s+)?sound)\b/i;

const SPEECH_GENERATION_RE =
  /\b(?:text[- ]to[- ]speech|tts|voiceover|voice[- ]over|narrat(?:e|ion)|read\s+aloud|speech\s+generation|synthesi[sz]e\s+speech|eleven(?:labs)?\s+voice)\b/i;

const SPEECH_TO_TEXT_RE =
  /\b(?:transcri(?:be|ption)|speech[- ]to[- ]text|stt|diariz(?:e|ation)|subtitles?|captions?|whisper|scribe)\b/i;

const VIDEO_EXPLAINER_RE =
  /\b(?:video\s+explainer|video\s+overview|explainer\s+video|narrated\s+video|notebooklm\s+video)\b/i;

const AUDIO_OVERVIEW_RE =
  /\b(?:audio\s+overview|notebooklm\s+(?:audio|podcast)|deep\s+dive\s+podcast|two[- ]host\s+podcast)\b/i;

const DUBBING_RE =
  /\b(?:dubbing|dub\s+(?:the\s+)?(?:video|audio)|voice\s+clon(?:e|ing)|voice\s+design|speech[- ]to[- ]speech|audio\s+isolation|voice\s+isolat(?:or|ion))\b/i;

const COMPUTER_USE_RE =
  /\b(?:computer\s+use|drive\s+(?:the\s+)?(?:mouse|keyboard|ui)|click\s+through\s+(?:the\s+)?ui|gui\s+(?:test(?:ing)?|automation)|desktop\s+(?:ui\s+)?automation|playwright\s+ui\s+test|test\s+(?:the\s+)?ui\s+with\s+mouse|control\s+(?:the\s+)?(?:mouse|keyboard|screen))\b/i;

/** True when the owner is asking for a GUI pass rather than a scripted check. */
export function requestsComputerUse(text: string): boolean {
  return COMPUTER_USE_RE.test(text);
}

const MULTI_SLIDE_CONTEXT_RE =
  /\b(?:multi[- ]slide|\d+\+?[- ]+slides?|comprehensive\s+deck|executive\s+deck|board\s+deck|full\s+deck|detailed\s+presentation)\b/i;

/**
 * Deterministic task complexity & tool-eligibility classifier.
 * Recognises when no LLM is needed at all (Level 0 deterministic tool) before ever choosing a paid model.
 */
export function classifyTaskComplexity(input: ClassifyTaskInput): TaskAssessment {
  const blob = `${input.title}\n${input.description ?? ''}`.toLowerCase();
  const reasons: string[] = [];

  // 1. Check whether a deterministic tool can execute without AI inference.
  let deterministicTool: TaskAssessment['deterministicToolCandidate'] = { eligible: false };
  if (/\b(?:compare hash|sha256|checksum|verify hash)\b/i.test(blob)) {
    deterministicTool = { eligible: true, toolName: 'hash_compare', reason: 'Exact hash comparison is deterministic; zero LLM inference needed.' };
  } else if (/\b(?:git status|branch status|working tree clean)\b/i.test(blob) && !/\b(?:architect|design|debug|refactor|review)\b/i.test(blob)) {
    deterministicTool = { eligible: true, toolName: 'git_status', reason: 'Git status check is a deterministic command.' };
  } else if (/\b(?:copy file|backup copy)\b/i.test(blob) && !/\b(?:rewrite|edit|summarise|summarize)\b/i.test(blob)) {
    deterministicTool = { eligible: true, toolName: 'file_copy', reason: 'Known file copy requires no language model.' };
  } else if (/\b(?:validate json|schema validation|validate schema)\b/i.test(blob) && !/\b(?:fix|write|explain)\b/i.test(blob)) {
    deterministicTool = { eligible: true, toolName: 'json_validate', reason: 'JSON Schema validation is deterministic.' };
  } else if (/^\s*(?:calculate|compute)\s+[0-9+\-*/().\s]+$/i.test(input.title)) {
    deterministicTool = { eligible: true, toolName: 'math_calc', reason: 'Arithmetic calculation is deterministic.' };
  }

  // 2. Complexity heuristics (deterministic, zero LLM cost).
  let complexity: TaskComplexityLevel = 2;
  let consequence: TaskAssessment['consequence'] = 'low';

  if (deterministicTool.eligible) {
    complexity = 1;
    reasons.push(deterministicTool.reason!);
  } else if (/\b(?:5-year|five-year|irreversible|security boundary|production deployment|governance change|strategic direction|self-modification)\b/i.test(blob)) {
    complexity = 5;
    consequence = 'irreversible';
    reasons.push('High-consequence strategic or governance task classified as Level 5 (Critical).');
  } else if (/\b(?:architecture|concurrency|deadlock|cross-domain|root cause|complex debug|system design|redesign|protocol)\b/i.test(blob)) {
    complexity = 4;
    consequence = 'high';
    reasons.push('Multi-constraint architecture/debugging work classified as Level 4 (Complex).');
  } else if (/\b(?:implement|refactor|synthesi[sz]e|research|plan|milestone|investigate|proposal|benchmark|regression)\b/i.test(blob)) {
    complexity = 3;
    consequence = 'medium';
    reasons.push('Multi-step implementation or synthesis classified as Level 3 (Substantial).');
  } else if (/\b(?:classify|extract|tag|rename variable|format|lint|categorise|categorize|json extract)\b/i.test(blob)) {
    complexity = 1;
    consequence = 'low';
    reasons.push('Bounded extraction/classification/formatting classified as Level 1 (Trivial).');
  } else {
    complexity = 2;
    consequence = 'low';
    reasons.push('Standard summary/drafting/routine work classified as Level 2 (Routine).');
  }

  // 3. Specialised media, audio, music, speech, NotebookLM, diagram & presentation task intents.
  const isImageGeneration = !deterministicTool.eligible && IMAGE_GENERATION_RE.test(blob);
  const isInfographic = !deterministicTool.eligible && INFOGRAPHIC_RE.test(blob);
  const isDiagram = !deterministicTool.eligible && (DIAGRAM_RE.test(blob) || isInfographic);
  const isPresentation = !deterministicTool.eligible && PRESENTATION_RE.test(blob);
  const isMusicGeneration = !deterministicTool.eligible && MUSIC_GENERATION_RE.test(blob);
  const isSoundEffects = !deterministicTool.eligible && SOUND_EFFECTS_RE.test(blob);
  const isSpeechGeneration = !deterministicTool.eligible && SPEECH_GENERATION_RE.test(blob);
  const isSpeechToText = !deterministicTool.eligible && SPEECH_TO_TEXT_RE.test(blob);
  const isVideoExplainer = !deterministicTool.eligible && VIDEO_EXPLAINER_RE.test(blob);
  const isAudioOverview = !deterministicTool.eligible && AUDIO_OVERVIEW_RE.test(blob);
  const isDubbing = !deterministicTool.eligible && DUBBING_RE.test(blob);
  const isComputerUse = !deterministicTool.eligible && COMPUTER_USE_RE.test(blob);

  let mediaIntent: TaskMediaIntent | undefined;
  let requiresImageGeneration = false;

  if (isComputerUse) {
    if (complexity < 3) {
      complexity = 3;
      if (consequence === 'low') consequence = 'medium';
    }
    mediaIntent = 'computer_use';
    reasons.push('Computer Use / GUI automation task detected (routes to computer_use slot).');
  }

  if (isImageGeneration) {
    if (complexity < 2) complexity = 2;
    mediaIntent = 'image_generation';
    requiresImageGeneration = true;
    reasons.push('Image generation task detected (complexity >= 2, requires tool calling / image generation).');
  }
  if (isMusicGeneration) {
    if (!mediaIntent) mediaIntent = 'music_generation';
    reasons.push('Music generation task detected (routes to music_generation slot).');
  }
  if (isSoundEffects) {
    if (!mediaIntent) mediaIntent = 'sound_effects';
    reasons.push('Sound effects / foley generation task detected (routes to sound_effects slot).');
  }
  if (isDubbing) {
    if (!mediaIntent) mediaIntent = 'dubbing';
    reasons.push('Voice studio / dubbing / cloning / audio isolation task detected (routes to voice_studio slot).');
  }
  if (isSpeechGeneration && !isAudioOverview) {
    if (!mediaIntent) mediaIntent = 'speech_generation';
    reasons.push('Speech / TTS generation task detected (routes to tts slot).');
  }
  if (isSpeechToText) {
    if (!mediaIntent) mediaIntent = 'speech_to_text';
    reasons.push('Speech-to-text transcription task detected (routes to audio_transcription slot).');
  }
  if (isVideoExplainer) {
    if (!mediaIntent) mediaIntent = 'video_explainer';
    reasons.push('Video explainer / NotebookLM Video Overview task detected (routes to notebooklm_media / video_generation).');
  }
  if (isAudioOverview) {
    if (!mediaIntent) mediaIntent = 'audio_overview';
    reasons.push('Audio Overview / NotebookLM podcast task detected (routes to notebooklm_media).');
  }
  if (isDiagram) {
    if (complexity < 3) {
      complexity = 3;
      if (consequence === 'low') consequence = 'medium';
    }
    if (!mediaIntent) mediaIntent = isInfographic && /\bnotebooklm\b/i.test(blob) ? 'infographic' : 'diagram';
    reasons.push('Diagram / structured visual specification task classified as Level 3+ with structured output.');
  }
  if (isPresentation) {
    if (complexity < 3) {
      complexity = 3;
      if (consequence === 'low') consequence = 'medium';
    }
    if (!mediaIntent) mediaIntent = 'presentation';
    reasons.push('PowerPoint / slide deck task classified as Level 3+ requiring structured planning and tool use.');
  }

  // 4. Prioritised capability domains.
  const domains = new Set<ModelCapabilityDomain>();
  const wk = (input.workKind ?? '').toLowerCase();
  if (wk === 'software' || /\b(?:code|implement|debug|refactor|typescript|test|bug|concurrency|variable)\b/i.test(blob)) {
    domains.add(complexity >= 4 || /\bdebug|concurrency|race|fix\b/i.test(blob) ? 'debugging' : 'software_development');
    domains.add('software_development');
  }
  if (wk === 'research' || /\b(?:research|evidence|citation|source|context seed|tr-\d+|paper)\b/i.test(blob)) {
    domains.add('scientific_research');
    domains.add('evidence_synthesis');
  }
  if (wk === 'writing' || wk === 'marketing' || /\b(?:write|draft|changelog|article|prose|documentation|copy)\b/i.test(blob)) {
    domains.add(/\b(?:story|novel|fiction|creative)\b/i.test(blob) ? 'creative_writing' : 'technical_writing');
  }
  if (/\b(?:plan|decompose|roadmap|milestone|priorit|strategy|architecture)\b/i.test(blob)) {
    domains.add('planning');
    domains.add('general_reasoning');
  }
  if (/\b(?:extract|classify|tag|json|structured)\b/i.test(blob)) {
    domains.add('structured_extraction');
  }
  if (isImageGeneration) {
    domains.add('creative_writing');
    domains.add('tool_use');
    domains.add('instruction_following');
  }
  if (isDiagram) {
    domains.add('software_development');
    domains.add('structured_extraction');
    domains.add('planning');
    domains.add('technical_writing');
  }
  if (isPresentation) {
    domains.add('planning');
    domains.add('technical_writing');
    domains.add('structured_extraction');
    domains.add('tool_use');
    if (MULTI_SLIDE_CONTEXT_RE.test(blob) || (input.estimatedContextTokens ?? 0) >= 16_000) {
      domains.add('long_context');
    }
  }
  if (complexity >= 4) domains.add('general_reasoning');
  if ((input.estimatedContextTokens ?? 0) >= 24_000) domains.add('long_context');

  const requiredTools = [...(input.requiredTools ?? [])];
  const requiresToolCalling = requiredTools.length > 0
    || isImageGeneration
    || isPresentation
    || /\b(?:wiki|searchContextSeeds|tool|jev\.decide|files?)\b/i.test(blob);
  if (requiresToolCalling) domains.add('tool_use');
  if (domains.size === 0) domains.add('instruction_following');

  const requiredRuntimeCapabilities: TaskAssessment['requiredRuntimeCapabilities'] = [];
  if (input.requiredCapabilities?.includes('code')) requiredRuntimeCapabilities.push('coding_agent');
  if (requiresToolCalling) requiredRuntimeCapabilities.push('tool_loop');
  if (!requiredRuntimeCapabilities.length) requiredRuntimeCapabilities.push('openai_compatible');

  const requiresStructuredOutput = isDiagram || /\b(?:json|schema|structured|extract)\b/i.test(blob);

  let recommendedTier: ExecutionTier;
  if (deterministicTool.eligible) recommendedTier = 'deterministic_tool';
  else if (complexity === 1) recommendedTier = 'efficient_local';
  else if (complexity <= 3) recommendedTier = 'balanced';
  else recommendedTier = 'advanced';

  const reversible = input.reversible ?? (consequence !== 'irreversible');
  const requiresApprovalGate = input.requiresApprovalGate ?? (complexity === 5 || !reversible);

  return {
    complexity,
    complexityLabel: LABELS[complexity],
    workKind: input.workKind ?? 'general',
    prioritisedDomains: [...domains],
    requiredTools,
    requiredRuntimeCapabilities,
    requiresToolCalling,
    requiresStructuredOutput,
    ...(mediaIntent ? { mediaIntent } : {}),
    ...(requiresImageGeneration ? { requiresImageGeneration: true } : {}),
    estimatedContextTokens: input.estimatedContextTokens ?? (complexity >= 4 ? 12_000 : 3_000),
    estimatedOutputTokens: complexity >= 4 ? 2_500 : complexity === 1 ? 400 : 1_200,
    consequence,
    reversible,
    privacyLocalOnly: input.privacyLocalOnly === true,
    requiresApprovalGate,
    deterministicToolCandidate: deterministicTool,
    recommendedTier,
    reasons,
  };
}
