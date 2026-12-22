/**
 * Builds flat, user-readable choices for the note location picker. A note may
 * live outside every knowledge base, inside a knowledge base without a
 * category, or inside one of its categories.
 */
export function buildNoteLocationOptions({
  knowledgeBases = [],
  categoriesByKnowledgeBase = new Map(),
  currentParentId = 0,
  currentCategoryId = 0,
} = {}) {
  const options = [{
    name: '未分类',
    path: '未分类',
    parentId: 0,
    categoryId: 0,
  }];

  for (const knowledgeBase of knowledgeBases) {
    const parentId = Number(knowledgeBase?.id || 0);
    if (parentId <= 0) continue;
    const title = String(knowledgeBase?.title || '').trim() || '未命名知识库';
    options.push({
      name: `${title}/未分类`,
      path: `${title}/未分类`,
      parentId,
      categoryId: 0,
    });
    const categories = categoriesByKnowledgeBase.get(parentId) || [];
    for (const category of categories) {
      const categoryId = Number(category?.id || 0);
      if (categoryId <= 0) continue;
      const name = String(category?.name || '').trim() || '未命名分类';
      options.push({
        name: `${title}/${name}`,
        path: `${title}/${name}`,
        parentId,
        categoryId,
      });
    }
  }

  const current = options.find((option) => (
    option.parentId === Number(currentParentId || 0)
    && option.categoryId === Number(currentCategoryId || 0)
  ));
  if (current) current.subname = '当前';
  return options;
}
