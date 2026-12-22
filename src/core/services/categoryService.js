import { formatCreateTime } from '../date.js';
import { DomainError, ErrorCodes } from '../domain/errors.js';

function toInt(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export class CategoryService {
  constructor({ categories, knowledgeBases, lock }) {
    this.categories = categories;
    this.knowledgeBases = knowledgeBases;
    this.lock = lock;
  }

  async listByKnowledgeBase(knowledgeBaseId) {
    return this.categories.listByKnowledgeBase(knowledgeBaseId);
  }

  async getCategory(id) {
    return this.categories.getById(id);
  }

  async createCategory(knowledgeBaseId, input = {}) {
    const name = String(input.name ?? '').trim();
    if (!name) {
      throw new DomainError(ErrorCodes.VALIDATION_ERROR, '请输入分类名称');
    }
    const timestamp = toInt(input.timestamp, Date.now());

    return this.lock.run(async () => {
      const knowledgeBase = await this.knowledgeBases.getById(knowledgeBaseId);
      if (!knowledgeBase) {
        throw new DomainError(ErrorCodes.KNOWLEDGE_BASE_NOT_FOUND, '知识库不存在或已删除');
      }
      return this.categories.create({
        knowledgeBaseId: toInt(knowledgeBaseId),
        name,
        description: String(input.description ?? ''),
        timestamp,
        createTime: input.createTime ?? formatCreateTime(timestamp),
      });
    });
  }

  async updateCategory(id, input = {}) {
    return this.lock.run(async () => {
      const existing = await this.categories.getById(id);
      if (!existing) {
        throw new DomainError(ErrorCodes.CATEGORY_NOT_FOUND, '分类不存在或已删除');
      }
      const name =
        input.name !== undefined ? String(input.name ?? '').trim() : existing.name;
      if (!name) {
        throw new DomainError(ErrorCodes.VALIDATION_ERROR, '请输入分类名称');
      }
      const description =
        input.description !== undefined
          ? String(input.description ?? '')
          : existing.description;
      const result = await this.categories.updateFields(id, { name, description });
      if (result.rowsAffected === 0) {
        throw new DomainError(ErrorCodes.CATEGORY_NOT_FOUND, '分类不存在或已删除');
      }
      return result;
    });
  }

  async deleteCategory(id, timestamp = Date.now()) {
    return this.lock.run(async () => {
      const existing = await this.categories.getById(id);
      if (!existing) {
        throw new DomainError(ErrorCodes.CATEGORY_NOT_FOUND, '分类不存在或已删除');
      }
      const noteCount = await this.categories.countNotes(id);
      if (noteCount > 0) {
        throw new DomainError(ErrorCodes.CATEGORY_NOT_EMPTY, '分类内还有笔记，不能删除');
      }
      await this.categories.softDelete(id, timestamp);
      return { rowsAffected: 1 };
    });
  }
}
