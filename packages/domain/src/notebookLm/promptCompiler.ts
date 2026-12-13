import { getNotebookLmPreset } from './presets.js';
import type {
  NotebookLmAudience,
  NotebookLmDepth,
  NotebookLmOutputType,
  NotebookLmPreset,
  NotebookLmPromptFields,
  NotebookLmSourcePackage,
} from './types.js';

const AUDIENCE_LABEL: Record<NotebookLmAudience, string> = {
  general_public: 'general public',
  educated_non_specialists: 'educated non-specialists',
  curious_non_specialist: 'curious non-specialists',
  undergraduate: 'undergraduate students',
  graduate: 'graduate students',
  scientific_researcher: 'scientific researchers',
  software_engineer: 'software engineers',
  industry_professional: 'industry professionals',
  young_adult: 'young adults',
  executive: 'executive decision-makers',
};

const DEPTH_LABEL: Record<NotebookLmDepth, string> = {
  concise: 'concise',
  standard: 'standard-depth',
  detailed: 'detailed',
};

const OUTPUT_ROLE: Record<NotebookLmOutputType, string> = {
  audio_overview: 'the podcast should develop ideas conversationally between two presenters',
  video_overview: 'the video should explain conceptual structure visually',
  infographic: 'the infographic should present principal relationships visually',
  report: 'the report should organise claims with clear evidence trail',
  slide_deck: 'the slide deck should sequence key points for presentation',
  mind_map: 'the mind map should show concept clusters and links',
  study_guide: 'the study guide should scaffold learning and self-check questions',
};

export type CompiledNotebookLmPrompt = {
  prompt: string;
  warnings: string[];
  presetId?: string;
  outputTypes: NotebookLmOutputType[];
};

export function compileNotebookLmPrompt(input: {
  fields: NotebookLmPromptFields;
  outputTypes: NotebookLmOutputType[];
  sourcePackage?: NotebookLmSourcePackage;
  presetId?: string;
  customPresets?: NotebookLmPreset[];
  brandNotes?: string;
  editorialBrief?: string;
}): CompiledNotebookLmPrompt {
  const warnings: string[] = [];
  const preset = input.presetId
    ? getNotebookLmPreset(input.presetId, input.customPresets)
    : undefined;
  if (input.presetId && !preset) warnings.push(`Unknown preset: ${input.presetId}`);

  const outputs = input.outputTypes.length
    ? input.outputTypes
    : (preset?.outputTypes ?? ['audio_overview']);

  if (!input.fields.objective?.trim() && !preset?.defaultPromptTemplate) {
    warnings.push('Missing focus — add an objective or choose a preset.');
  }

  const audience = AUDIENCE_LABEL[input.fields.audience] ?? input.fields.audience;
  const depth = DEPTH_LABEL[input.fields.depth] ?? input.fields.depth;
  const parts: string[] = [];

  parts.push(
    `Produce ${outputs.length} complementary source-grounded output${outputs.length === 1 ? '' : 's'} for ${audience}.`,
  );
  parts.push(`Use ${depth} explanations.`);

  if (preset?.defaultPromptTemplate) {
    parts.push(preset.defaultPromptTemplate.trim());
  }

  if (input.fields.objective?.trim()) {
    parts.push(`Primary objective: ${input.fields.objective.trim()}`);
  }

  if (input.fields.audiencePriorKnowledge?.trim()) {
    parts.push(`Assume prior knowledge: ${input.fields.audiencePriorKnowledge.trim()}`);
  }

  const mediumRoles = outputs.map((type) => OUTPUT_ROLE[type]).filter(Boolean);
  if (mediumRoles.length > 1) {
    parts.push(`Medium roles: ${mediumRoles.join('; ')}. Each output should exploit its medium rather than repeat the same summary.`);
  }

  const auth = input.sourcePackage?.sources.filter((s) => s.role === 'authoritative') ?? [];
  const excluded = input.sourcePackage?.sources.filter((s) => s.role === 'excluded') ?? [];
  if (auth.length) {
    parts.push(`Authoritative sources (govern the explanation): ${auth.map((s) => s.title).join('; ')}.`);
  }
  if (excluded.length) {
    parts.push(`Do not use excluded material: ${excluded.map((s) => s.title).join('; ')}.`);
  }

  const fidelity = [
    input.fields.terminologyPolicy?.trim() || 'Retain the sources\' precise terminology.',
    'Clarify conceptual relationships.',
    input.fields.uncertaintyTreatment?.trim()
      || 'Distinguish established conclusions from hypotheses and avoid unsupported claims.',
    input.fields.sourcePriority?.trim() || 'Prefer authoritative sources when sources disagree; surface conflicts rather than inventing a synthesis.',
  ];
  parts.push(fidelity.join(' '));

  if (input.fields.keyQuestions?.length) {
    parts.push(`Key questions to address: ${input.fields.keyQuestions.join('; ')}.`);
  }
  if (input.fields.requiredConcepts?.length || preset?.requiredConcepts?.length) {
    const concepts = [...(input.fields.requiredConcepts ?? []), ...(preset?.requiredConcepts ?? [])];
    parts.push(`Required concepts: ${[...new Set(concepts)].join('; ')}.`);
  }
  if (input.fields.excludedTopics?.length) {
    parts.push(`Topics to avoid: ${input.fields.excludedTopics.join('; ')}.`);
  }
  if (input.fields.tone?.trim() || preset?.tone) {
    parts.push(`Tone: ${input.fields.tone?.trim() || preset?.tone}.`);
  }
  if (input.fields.narrativeStructure?.trim() || preset?.structure) {
    parts.push(`Structure: ${input.fields.narrativeStructure?.trim() || preset?.structure}.`);
  }
  if (input.fields.preferredExamples?.length) {
    parts.push(`Preferred examples: ${input.fields.preferredExamples.join('; ')}.`);
  }
  if (input.fields.closingMessage?.trim()) {
    parts.push(`Closing message: ${input.fields.closingMessage.trim()}`);
  }
  if (input.fields.audioFormat) parts.push(`Preferred audio format: ${input.fields.audioFormat}.`);
  if (input.fields.videoFormat) parts.push(`Preferred video format: ${input.fields.videoFormat}.`);
  if (input.fields.visualStyle) parts.push(`Visual style guidance: ${input.fields.visualStyle}.`);
  if (input.fields.infographicOrientation) {
    parts.push(`Infographic orientation: ${input.fields.infographicOrientation}.`);
  }
  if (input.fields.language) parts.push(`Language: ${input.fields.language}.`);
  if (input.brandNotes?.trim()) {
    parts.push(`Brand / library style guidance (approximate — provider may not reproduce logos exactly): ${input.brandNotes.trim()}`);
  }
  if (input.editorialBrief?.trim()) {
    parts.push(`Editorial brief (instructions, not factual source): ${input.editorialBrief.trim()}`);
  }
  if (input.fields.additionalInstructions?.trim()) {
    parts.push(input.fields.additionalInstructions.trim());
  }

  const prompt = parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  if (prompt.length > 12000) {
    warnings.push('Compiled prompt is very long — provider UI may truncate; consider tightening instructions.');
  }

  return {
    prompt,
    warnings,
    presetId: preset?.id,
    outputTypes: outputs,
  };
}

/** Compact preview matching the Research-to-Media Package mock wording. */
export function researchToMediaPreview(input: {
  outputCount: number;
  audience: NotebookLmAudience;
  depth: NotebookLmDepth;
}): string {
  const audience = AUDIENCE_LABEL[input.audience];
  const depth = DEPTH_LABEL[input.depth];
  return (
    `Produce ${input.outputCount} complementary source-grounded outputs for ${audience}. `
    + `Use ${depth} explanations, retain the report's precise terminology, clarify conceptual relationships, `
    + 'distinguish established conclusions from hypotheses, and avoid unsupported claims. '
    + 'Each output should exploit its medium rather than repeat the same summary.'
  );
}
