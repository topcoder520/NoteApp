import { htmlToPlainText } from '../content/plainText.js';
import { formatCreateTime, getDateParts } from '../date.js';
import { nextId } from '../db/ids.js';
import { DomainError, ErrorCodes } from '../domain/errors.js';

function toInt(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export class KnowledgeBaseService {
  constructor({ db, knowledgeBases, categories, lock }) {
    this.db = db;
    this.knowledgeBases = knowledgeBases;
    this.categories = categories;
    this.lock = lock;
  }

  async listKnowledgeBases(options = {}) {
    return this.knowledgeBases.list(options);
  }

  async listAllKnowledgeBases() {
    return this.knowledgeBases.listAll();
  }

  async getKnowledgeBase(id) {
    return this.knowledgeBases.getById(id);
  }

  async createKnowledgeBase(input = {}) {
    const title = String(input.title ?? '').trim();
    if (!title) {
      throw new DomainError(ErrorCodes.VALIDATION_ERROR, '请输入知识库标题');
    }

    const rawCategories = Array.isArray(input.categories) ? input.categories : [];
    const categories = rawCategories.map((category) => {
      const name = String(category?.name ?? '').trim();
      if (!name) {
        throw new DomainError(ErrorCodes.VALIDATION_ERROR, '分类名称不能为空');
      }
      return {
        name,
        description: String(category?.description ?? ''),
      };
    });

    const timestamp = toInt(input.timestamp, Date.now());
    const dateParts = getDateParts(timestamp);
    const createTime = input.createTime ?? formatCreateTime(timestamp);
    const content = String(input.content ?? '');
    const plainText =
      input.plainText !== undefined ? String(input.plainText ?? '') : htmlToPlainText(content);
    const year = toInt(input.year, dateParts.year);
    const month = toInt(input.month, dateParts.month);
    const day = toInt(input.day, dateParts.day);

    return this.lock.run(async () => {
      const knowledgeBaseId = await nextId(this.db, 'note');
      const firstCategoryId = categories.length
        ? await nextId(this.db, 'note_category')
        : null;
      const categoryRows = categories.map((category, index) => ({
        id: firstCategoryId + index,
        name: category.name,
        description: category.description,
        timestamp: timestamp + index,
        createTime,
      }));

      await this.knowledgeBases.createWithCategories(
        {
          id: knowledgeBaseId,
          title,
          content,
          plainText,
          createTime,
          year,
          month,
          day,
          sort: 1,
          timestamp,
        },
        categoryRows,
      );

      return {
        id: knowledgeBaseId,
        categoryIds: categoryRows.map((category) => category.id),
      };
    });
  }

  async updateKnowledgeBase(id, input = {}) {
    return this.lock.run(async () => {
      const existing = await this.knowledgeBases.getById(id);
      if (!existing) {
        throw new DomainError(ErrorCodes.KNOWLEDGE_BASE_NOT_FOUND, '知识库不存在或已删除');
      }

      const title =
        input.title !== undefined ? String(input.title ?? '').trim() : existing.title;
      if (!title) {
        throw new DomainError(ErrorCodes.VALIDATION_ERROR, '请输入知识库标题');
      }
      const content =
        input.content !== undefined ? String(input.content ?? '') : existing.content;
      const plainText =
        input.plainText !== undefined
          ? String(input.plainText ?? '')
          : input.content !== undefined
            ? htmlToPlainText(content)
            : existing.plainText ?? htmlToPlainText(existing.content);
      const timestamp = toInt(input.timestamp, Date.now());

      const result = await this.knowledgeBases.updateFields(id, {
        title,
        content,
        plainText,
        timestamp,
      });
      if (result.rowsAffected === 0) {
        throw new DomainError(ErrorCodes.KNOWLEDGE_BASE_NOT_FOUND, '知识库不存在或已删除');
      }
      return result;
    });
  }

  async setFavorite(id, favorite, timestamp = Date.now()) {
    return this.lock.run(async () => {
      const existing = await this.knowledgeBases.getById(id);
      if (!existing) {
        throw new DomainError(ErrorCodes.KNOWLEDGE_BASE_NOT_FOUND, '知识库不存在或已删除');
      }
      return this.knowledgeBases.setSort(id, favorite ? toInt(timestamp, Date.now()) : 1);
    });
  }

  async deleteKnowledgeBase(id, timestamp = Date.now()) {
    return this.lock.run(async () => {
      const existing = await this.knowledgeBases.getById(id);
      if (!existing) {
        throw new DomainError(ErrorCodes.KNOWLEDGE_BASE_NOT_FOUND, '知识库不存在或已删除');
      }
      const noteCount = await this.knowledgeBases.countNotesForDeletion(id);
      if (noteCount > 0) {
        throw new DomainError(
          ErrorCodes.KNOWLEDGE_BASE_NOT_EMPTY,
          '知识库内还有笔记，不能删除',
        );
      }
      await this.knowledgeBases.softDeleteWithCategories(id, timestamp);
      return { rowsAffected: 1 };
    });
  }
}
