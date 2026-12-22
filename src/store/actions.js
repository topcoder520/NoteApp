/**
 * Transitional Vuex facade.
 *
 * New pages should call services via src/app/context.js directly. The action
 * names and PascalCase payloads here keep the current v1 views working while
 * they are migrated page by page; this file is removed once that is done.
 */
import { getServices } from '@/app/context.js';
import { DomainError, ErrorCodes } from '@/core/domain/errors.js';

function mapNote(note, { includeContent = false, totalNotes } = {}) {
  if (!note) return {};
  const mapped = {
    Id: note.id,
    ParentId: note.parentId,
    SType: note.type,
    Title: note.title,
    Category: note.categoryPath,
    note_category_Id: note.categoryId,
    CreateTime: note.createTime,
    State: note.state,
    Year: note.year,
    Month: note.month,
    Day: note.day,
    Sort: note.sort,
    Timestamp: note.timestamp,
    ContentVersion: note.contentVersion,
  };
  if (includeContent && note.content !== undefined) {
    mapped.Content = note.content;
  }
  if (totalNotes !== undefined) {
    mapped.totalNotes = totalNotes;
  }
  return mapped;
}

function mapKnowledgeBase(kb) {
  if (!kb) return {};
  return {
    Id: kb.id,
    ParentId: 0,
    SType: 1,
    Title: kb.title,
    Category: '',
    note_category_Id: 0,
    Content: kb.content,
    CreateTime: kb.createTime,
    State: kb.state,
    Year: kb.year,
    Month: kb.month,
    Day: kb.day,
    Sort: kb.sort,
    Timestamp: kb.timestamp,
    totalNotes: kb.totalNotes,
    TotalNoteNum: kb.totalNotes,
  };
}

function mapCategory(category) {
  if (!category) return {};
  return {
    Id: category.id,
    CName: category.name,
    Timestamp: category.timestamp,
    note_Id: category.knowledgeBaseId,
    Des: category.description,
    CreateTime: category.createTime,
    State: category.state,
    TotalNoteNum: category.totalNotes ?? 0,
    Title: category.knowledgeBaseTitle,
  };
}

export async function getNoteById(_context, id) {
  const services = getServices();
  const note = await services.notes.getNote(id);
  if (note) {
    const totalNotes = await services.notes.countChildNotes(id);
    return mapNote(note, { includeContent: true, totalNotes });
  }
  const kb = await services.knowledgeBases.getKnowledgeBase(id);
  return kb ? mapKnowledgeBase(kb) : {};
}

export async function getNoteListByPage(_context, payload = {}) {
  const services = getServices();
  const {
    pageIndex = 1,
    pageSize = 20,
    Year = 0,
    Month = 0,
    Day = 0,
    State = 0,
    Sort = 0,
    kw = '',
    ParentId = 0,
    note_category_Id = -1,
  } = payload;

  const rows = await services.notes.listNotes({
    status: Number(State) > 0 ? 'active' : 'all',
    knowledgeBaseId: Number(ParentId) > 0 ? Number(ParentId) : null,
    categoryId: Number(note_category_Id) >= 0 ? Number(note_category_Id) : null,
    date: {
      year: Number(Year),
      month: Number(Month),
      day: Number(Day),
    },
    keyword: kw,
    sort: Number(Sort) > 0 ? 'recent' : 'default',
    page: pageIndex,
    pageSize,
  });
  return rows.map((note) => mapNote(note));
}

export async function getCyNoteListByPage(_context, payload = {}) {
  const services = getServices();
  const { pageIndex = 1, pageSize = 20 } = payload;
  const rows = await services.knowledgeBases.listKnowledgeBases({
    page: pageIndex,
    pageSize,
  });
  return rows.map(mapKnowledgeBase);
}

export async function getCyNoteList(_context) {
  const services = getServices();
  const rows = await services.knowledgeBases.listAllKnowledgeBases();
  return rows.map(mapKnowledgeBase);
}

export async function getCategoryList(_context, { CyNoteId } = {}) {
  const services = getServices();
  const rows = await services.categories.listByKnowledgeBase(CyNoteId);
  return rows.map(mapCategory);
}

export async function getNoteList(_context, { note_category_Id } = {}) {
  const services = getServices();
  const rows = await services.notes.listNotes({
    status: 'all',
    categoryId: Number(note_category_Id),
    sort: 'manual',
    all: true,
  });
  return rows.map((note) => mapNote(note, { includeContent: true }));
}

export async function getNoteListByParentId(_context, { ParentId } = {}) {
  const services = getServices();
  const rows = await services.notes.listNotes({
    status: 'all',
    knowledgeBaseId: Number(ParentId),
    sort: 'category',
    all: true,
  });
  return rows.map((note) => mapNote(note));
}

export async function getNoteListNearMonth(_context, { Year, Month } = {}) {
  const services = getServices();
  const rows = await services.notes.listNotesNearMonths({ year: Year, month: Month });
  return rows.map((note) => mapNote(note));
}

export async function addNote(_context, payload = {}) {
  const services = getServices();
  const id = await services.notes.createNote({
    title: payload.Title,
    content: payload.Content,
    parentId: payload.ParentId,
    categoryId: payload.note_category_Id,
    createTime: payload.CreateTime,
    year: payload.Year,
    month: payload.Month,
    day: payload.Day,
    timestamp: payload.timestamp,
  });
  return { rowsAffected: 1, insertId: id };
}

export async function addCyNote(_context, payload = {}) {
  const services = getServices();
  const result = await services.knowledgeBases.createKnowledgeBase({
    title: payload.Title,
    content: payload.Content,
    categories: [],
    createTime: payload.CreateTime,
    year: payload.Year,
    month: payload.Month,
    day: payload.Day,
    timestamp: payload.timestamp,
  });
  return { rowsAffected: 1, insertId: result.id };
}

export async function addCategory(_context, payload = {}) {
  const services = getServices();
  const id = await services.categories.createCategory(payload.note_Id, {
    name: payload.CName,
    description: payload.Des,
  });
  return { rowsAffected: 1, insertId: id };
}

export async function updateKnowledgeBase(_context, payload = {}) {
  const services = getServices();
  return services.knowledgeBases.updateKnowledgeBase(payload.Id, {
    title: payload.Title,
    content: payload.Content,
  });
}

export async function updateCategory(_context, payload = {}) {
  const services = getServices();
  return services.categories.updateCategory(payload.Id, {
    name: payload.CName,
    description: payload.Des,
  });
}

export async function updateNoteTimestamp(_context, { Id, timestamp } = {}) {
  const services = getServices();
  return services.notes.setTimestamp(Id, timestamp);
}

export async function updateNoteSort(_context, { Id, Sort } = {}) {
  const services = getServices();
  const note = await services.notes.getNote(Id);
  if (note) {
    return services.notes.setPinned(Id, Number(Sort) > 1, Sort);
  }
  const knowledgeBase = await services.knowledgeBases.getKnowledgeBase(Id);
  if (knowledgeBase) {
    return services.knowledgeBases.setFavorite(Id, Number(Sort) > 1, Sort);
  }
  throw new DomainError(ErrorCodes.NOT_FOUND, '笔记不存在或已删除');
}

export async function updateNoteCategory(_context, payload = {}) {
  const services = getServices();
  return services.notes.moveNote(payload.Id, {
    parentId: payload.ParentId,
    categoryId: payload.note_category_Id,
  });
}

export async function updateNoteCompletion(_context, { Id, completed } = {}) {
  const services = getServices();
  return services.notes.setCompleted(Id, completed);
}

export async function delNote(_context, { Id, real } = {}) {
  const services = getServices();

  const note = await services.notes.getNote(Id);
  if (note) {
    if (Number(real) === 0) {
      return services.notes.setCompleted(Id, true);
    }
    return services.notes.deleteNote(Id);
  }

  const knowledgeBase = await services.knowledgeBases.getKnowledgeBase(Id);
  if (knowledgeBase) {
    return services.knowledgeBases.deleteKnowledgeBase(Id);
  }

  throw new DomainError(ErrorCodes.NOT_FOUND, '笔记不存在或已删除');
}

export async function delCategory(_context, { Id } = {}) {
  const services = getServices();
  return services.categories.deleteCategory(Id);
}
