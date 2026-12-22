// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildNoteLocationOptions } from '../../src/app/noteLocationOptions.js';

describe('note location options', () => {
  it('lists unclassified, knowledge bases, and their categories in order', () => {
    const knowledgeBases = [
      { id: 1, title: '工作' },
      { id: 2, title: '生活' },
    ];
    const categories = new Map([
      [1, [{ id: 10, name: '项目' }, { id: 11, name: '会议' }]],
      [2, []],
    ]);
    const options = buildNoteLocationOptions({
      knowledgeBases,
      categoriesByKnowledgeBase: categories,
      currentParentId: 1,
      currentCategoryId: 11,
    });

    expect(options.map((option) => option.name)).toEqual([
      '未分类',
      '工作/未分类',
      '工作/项目',
      '工作/会议',
      '生活/未分类',
    ]);
    expect(options.filter((option) => option.subname === '当前')).toEqual([
      expect.objectContaining({
        name: '工作/会议',
        parentId: 1,
        categoryId: 11,
      }),
    ]);
  });

  it('treats the global unclassified option as current when no location is set', () => {
    const options = buildNoteLocationOptions({
      knowledgeBases: [{ id: 1, title: '工作' }],
    });
    expect(options[0]).toMatchObject({
      name: '未分类',
      parentId: 0,
      categoryId: 0,
      subname: '当前',
    });
    expect(options).toHaveLength(2);
  });
});
