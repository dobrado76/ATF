import { describe, expect, it } from 'vitest';
import { ancestorFolders, collapseDirect, directChildFolderPaths, expandDirect, retargetPath, withAncestors } from './wikiFolders';

const tree = [
  {
    kind: 'folder',
    path: 'Tools',
    children: [
      {
        kind: 'folder',
        path: 'Tools/Build',
        children: [{ kind: 'folder', path: 'Tools/Build/Nested', children: [] }],
      },
      { kind: 'folder', path: 'Tools/Communication', children: [] },
      { kind: 'file', path: 'Tools/Tools-survey.md' },
    ],
  },
];

describe('wiki folder state', () => {
  it('starts a page with only its ancestor folders open', () => {
    expect(ancestorFolders('Tools/Build/VS-Code.md')).toEqual(['Tools', 'Tools/Build']);
    expect(withAncestors('Tools/Build/VS-Code.md', ['Tools'])).toEqual(['Tools', 'Tools/Build']);
    const current = ['Tools', 'Tools/Build'];
    expect(withAncestors('Tools/Build/VS-Code.md', current)).toBe(current);
  });

  it('expands and collapses only the direct child folders', () => {
    expect(directChildFolderPaths(tree, 'Tools')).toEqual(['Tools/Build', 'Tools/Communication']);
    expect(expandDirect('Tools', ['Tools/Build', 'Tools/Communication'], [])).toEqual([
      'Tools',
      'Tools/Build',
      'Tools/Communication',
    ]);
    expect(collapseDirect('Tools', ['Tools/Build', 'Tools/Communication'], ['Tools', 'Tools/Build', 'Tools/Build/Nested'])).toEqual([
      'Tools',
      'Tools/Build/Nested',
    ]);
  });

  it('keeps open folders when a folder is renamed', () => {
    expect(retargetPath('Tools/Build/Nested', 'Tools/Build', 'Tools/Editors')).toBe('Tools/Editors/Nested');
    expect(retargetPath('Other', 'Tools/Build', 'Tools/Editors')).toBe('Other');
  });
});
