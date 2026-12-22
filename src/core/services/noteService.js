import { deriveTitle, hasMeaningfulContent, htmlToPlainText } from '../content/plainText.js';
import { formatCreateTime, getDateParts, shiftMonth } from '../date.js';
import { DomainError, ErrorCodes } from '../domain/errors.js';

function toInt(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export class NoteService {
  constructor({ notes, knowledgeBases, categories, lock }) {
    this.notes = notes;
    this.knowledgeBases = knowledgeBases;
    this.categories = categories;
    this.lock = lock;
  }

  async _resolveLocation(parentId = 0, categoryId = 0) {
    let resolvedParentId = toInt(parentId);
    const resolvedCategoryId = toInt(categoryId);

    if (resolvedCategoryId > 0) {
      const category = await this.categories.getById(resolvedCategoryId);
      if (!category) {
        throw new DomainError(ErrorCodes.CATEGORY_NOT_FOUND, '分类不存在或已删除');
      }
      if (resolvedParentId > 0 && resolvedParentId !== category.knowledgeBaseId) {
        throw new DomainError(
          ErrorCodes.CATEGORY_NOT_IN_KNOWLEDGE_BASE,
          '分类不属于指定的知识库',
        );
      }
      if (category.knowledgeBaseId <= 0) {
        throw new DomainError(ErrorCodes.INVALID_NOTE_LOCATION, '分类未关联知识库');
      }
      resolvedParentId = category.knowledgeBaseId;
    }

    if (resolvedParentId > 0) {
      const knowledgeBase = await this.knowledgeBases.getById(resolvedParentId);
      if (!knowledgeBase) {
        throw new DomainError(ErrorCodes.KNOWLEDGE_BASE_NOT_FOUND, '知识库不存在或已删除');
      }
    } else if (resolvedCategoryId > 0) {
      throw new DomainError(ErrorCodes.INVALID_NOTE_LOCATION, '笔记位置无效');
    }

    return { parentId: resolvedParentId, categoryId: resolvedCategoryId };
  }

  async listNotes(options = {}) {
    return this.notes.list(options);
  }

  async listDeletedNotes({ limit = 500 } = {}) {
    const rows = await this.notes.listDeleted({ limit });
    return rows.map((row) => ({
      id: Number(row.Id),
      title: row.Title ?? '',
      createTime: row.CreateTime ?? '',
      deletedAt: Number(row.DeletedAt || 0),
      state: Number(row.State ?? 1),
    }));
  }

  async getNote(id) {
    return this.notes.getById(id);
  }

  async listNotesNearMonths({ year, month }) {
    const months = [
      shiftMonth(year, month, -1),
      { year: Number(year), month: Number(month) },
      shiftMonth(year, month, 1),
    ];
    return this.notes.listNearMonths(months);
  }

  async countChildNotes(parentId) {
    return this.notes.countByParent(parentId);
  }

  async createNote(input = {}) {
    const timestamp = toInt(input.timestamp, Date.now());
    const content = String(input.content ?? '');
    const plainText =
      input.plainText !== undefined ? String(input.plainText ?? '') : htmlToPlainText(content);
    let title = String(input.title ?? '').trim();
    if (!title) title = deriveTitle(plainText);
    if (!title && !plainText && !hasMeaningfulContent(content)) {
      throw new DomainError(ErrorCodes.VALIDATION_ERROR, '请输入内容');
    }

    const dateParts = getDateParts(timestamp);
    const year = toInt(input.year, dateParts.year);
    const month = toInt(input.month, dateParts.month);
    const day = toInt(input.day, dateParts.day);
    const createTime = input.createTime ?? formatCreateTime(timestamp);

    return this.lock.run(async () => {
      const location = await this._resolveLocation(input.parentId, input.categoryId);
      const id = await this.notes.create({
        parentId: location.parentId,
        categoryId: location.categoryId,
        title,
        content,
        plainText,
        contentVersion: toInt(input.contentVersion, 0),
        createTime,
        state: 1,
        year,
        month,
        day,
        sort: 1,
        timestamp,
      });
      return id;
    });
  }

  async updateNote(id, input = {}) {
    return this.lock.run(async () => {
      const existing = await this.notes.getRaw(id);
      if (!existing || Number(existing.DeletedAt || 0) !== 0) {
        throw new DomainError(ErrorCodes.NOT_FOUND, '笔记不存在或已删除');
      }

      const parentId =
        input.parentId !== undefined ? toInt(input.parentId) : toInt(existing.ParentId);
      const categoryId =
        input.categoryId !== undefined
          ? toInt(input.categoryId)
          : toInt(existing.note_category_Id);
      const location = await this._resolveLocation(parentId, categoryId);

      const content =
        input.content !== undefined ? String(input.content ?? '') : String(existing.Content ?? '');
      let plainText;
      if (input.plainText !== undefined) {
        plainText = String(input.plainText ?? '');
      } else if (input.content !== undefined) {
        plainText = htmlToPlainText(content);
      } else {
        plainText = existing.PlainText ?? htmlToPlainText(existing.Content ?? '');
      }
      let title =
        input.title !== undefined ? String(input.title ?? '').trim() : String(existing.Title ?? '');
      if (!title) title = deriveTitle(plainText);
      if (!title && !plainText && !hasMeaningfulContent(content)) {
        throw new DomainError(ErrorCodes.VALIDATION_ERROR, '请输入内容');
      }

      const timestamp = toInt(input.timestamp, Date.now());
      const result = await this.notes.updateFields(id, {
        title,
        content,
        plainText,
        contentVersion: toInt(input.contentVersion, existing.ContentVersion ?? 0),
        parentId: location.parentId,
        categoryId: location.categoryId,
        timestamp,
      });
      if (result.rowsAffected === 0) {
        throw new DomainError(ErrorCodes.NOT_FOUND, '笔记不存在或已删除');
      }
      return result;
    });
  }

  /**
   * Content/task-state updates (for example from the read-only reader) must not
   * require the note's category/knowledge base to still exist. They also leave
   * the user-visible title untouched.
   */
  async updateContent(id, input = {}) {
    return this.lock.run(async () => {
      const existing = await this.notes.getRaw(id);
      if (!existing || Number(existing.DeletedAt || 0) !== 0) {
        throw new DomainError(ErrorCodes.NOT_FOUND, '笔记不存在或已删除');
      }
      const content =
        input.content !== undefined
          ? String(input.content ?? '')
          : String(existing.Content ?? '');
      const plainText =
        input.plainText !== undefined
          ? String(input.plainText ?? '')
          : input.content !== undefined
            ? htmlToPlainText(content)
            : existing.PlainText ?? htmlToPlainText(existing.Content ?? '');
      const result = await this.notes.updateFields(id, {
        content,
        plainText,
        contentVersion: toInt(input.contentVersion, existing.ContentVersion ?? 0),
        timestamp: toInt(input.timestamp, Date.now()),
      });
      if (result.rowsAffected === 0) {
        throw new DomainError(ErrorCodes.NOT_FOUND, '笔记不存在或已删除');
      }
      return result;
    });
  }

  async setCompleted(id, completed) {
    return this.lock.run(async () => {
      const existing = await this.notes.getRaw(id);
      if (!existing || Number(existing.DeletedAt || 0) !== 0) {
        throw new DomainError(ErrorCodes.NOT_FOUND, '笔记不存在或已删除');
      }
      // State=1 is "active / not completed"; completion is independent from
      // deletion, which is represented by DeletedAt.
      const result = await this.notes.setState(id, completed ? 0 : 1);
      if (result.rowsAffected === 0) {
        throw new DomainError(ErrorCodes.NOT_FOUND, '笔记不存在或已删除');
      }
      return result;
    });
  }

  async setPinned(id, pinned, timestamp = Date.now()) {
    return this.lock.run(async () => {
      const existing = await this.notes.getRaw(id);
      if (!existing || Number(existing.DeletedAt || 0) !== 0) {
        throw new DomainError(ErrorCodes.NOT_FOUND, '笔记不存在或已删除');
      }
      const sort = pinned ? toInt(timestamp, Date.now()) : 1;
      const result = await this.notes.setSort(id, sort);
      if (result.rowsAffected === 0) {
        throw new DomainError(ErrorCodes.NOT_FOUND, '笔记不存在或已删除');
      }
      return result;
    });
  }

  async moveNote(id, { parentId = 0, categoryId = 0 } = {}) {
    return this.lock.run(async () => {
      const existing = await this.notes.getRaw(id);
      if (!existing || Number(existing.DeletedAt || 0) !== 0) {
        throw new DomainError(ErrorCodes.NOT_FOUND, '笔记不存在或已删除');
      }
      const location = await this._resolveLocation(parentId, categoryId);
      const result = await this.notes.move(id, location.parentId, location.categoryId);
      if (result.rowsAffected === 0) {
        throw new DomainError(ErrorCodes.NOT_FOUND, '笔记不存在或已删除');
      }
      return result;
    });
  }

  async setTimestamp(id, timestamp) {
    return this.lock.run(async () => {
      const existing = await this.notes.getRaw(id);
      if (!existing || Number(existing.DeletedAt || 0) !== 0) {
        throw new DomainError(ErrorCodes.NOT_FOUND, '笔记不存在或已删除');
      }
      const result = await this.notes.updateFields(id, {
        timestamp: toInt(timestamp, Date.now()),
      });
      if (result.rowsAffected === 0) {
        throw new DomainError(ErrorCodes.NOT_FOUND, '笔记不存在或已删除');
      }
      return result;
    });
  }

  async deleteNote(id, timestamp = Date.now()) {
    return this.lock.run(async () => {
      const existing = await this.notes.getRaw(id);
      if (!existing || Number(existing.DeletedAt || 0) !== 0) {
        throw new DomainError(ErrorCodes.NOT_FOUND, '笔记不存在或已删除');
      }
      const result = await this.notes.softDelete(id, timestamp);
      if (result.rowsAffected === 0) {
        throw new DomainError(ErrorCodes.NOT_FOUND, '笔记不存在或已删除');
      }
      return result;
    });
  }

  async restoreNote(id) {
    return this.lock.run(async () => {
      const existing = await this.notes.getRaw(id);
      if (!existing || Number(existing.DeletedAt || 0) === 0) {
        throw new DomainError(ErrorCodes.NOT_FOUND, '回收站中没有该笔记');
      }
      let location = { parentId: 0, categoryId: 0 };
      try {
        location = await this._resolveLocation(
          existing.ParentId,
          existing.note_category_Id,
        );
      } catch (error) {
        if (!(error instanceof DomainError)) throw error;
      }
      const result = await this.notes.restore(id, location.parentId, location.categoryId);
      if (result.rowsAffected === 0) {
        throw new DomainError(ErrorCodes.NOT_FOUND, '回收站中没有该笔记');
      }
      return {
        ...result,
        parentId: location.parentId,
        categoryId: location.categoryId,
      };
    });
  }

  async permanentlyDeleteNote(id) {
    return this.lock.run(async () => {
      const existing = await this.notes.getRaw(id);
      if (!existing || Number(existing.DeletedAt || 0) === 0) {
        throw new DomainError(ErrorCodes.NOT_FOUND, '回收站中没有该笔记');
      }
      const result = await this.notes.permanentlyDelete(id);
      if (result.rowsAffected === 0) {
        throw new DomainError(ErrorCodes.NOT_FOUND, '回收站中没有该笔记');
      }
      return result;
    });
  }
}
