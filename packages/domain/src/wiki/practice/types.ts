export type SeedPage = {
  relative: string;
  title: string;
  description: string;
  body: string;
};

function yamlString(value: string): string {
  return JSON.stringify(value);
}

export function renderSeedPage(item: SeedPage): string {
  return `---
title: ${yamlString(item.title)}
description: ${yamlString(item.description)}
scope: organization
status: approved
type: reference
authority: advisory
---

${item.body.trim()}
`;
}
