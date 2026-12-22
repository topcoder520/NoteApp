import { WriteQueue } from '../db/writeQueue.js';
import { NoteRepository } from '../repositories/noteRepository.js';
import { KnowledgeBaseRepository } from '../repositories/knowledgeBaseRepository.js';
import { CategoryRepository } from '../repositories/categoryRepository.js';
import { SettingsRepository } from '../repositories/settingsRepository.js';
import { ResourceRepository } from '../repositories/resourceRepository.js';
import { NoteService } from '../services/noteService.js';
import { KnowledgeBaseService } from '../services/knowledgeBaseService.js';
import { CategoryService } from '../services/categoryService.js';
import { SettingsService } from '../services/settingsService.js';
import { ResourceService } from '../services/resourceService.js';

/**
 * Compose repositories and services around one database adapter.
 * Writes share a single queue so read-then-batch operations cannot race with
 * another UI action.
 */
export function createDataLayer(db, { resourceStore = null } = {}) {
  const lock = new WriteQueue();

  const repositories = {
    notes: new NoteRepository(db),
    knowledgeBases: new KnowledgeBaseRepository(db),
    categories: new CategoryRepository(db),
    settings: new SettingsRepository(db),
    resources: new ResourceRepository(db),
  };

  const services = {
    notes: new NoteService({
      notes: repositories.notes,
      knowledgeBases: repositories.knowledgeBases,
      categories: repositories.categories,
      lock,
    }),
    knowledgeBases: new KnowledgeBaseService({
      db,
      knowledgeBases: repositories.knowledgeBases,
      categories: repositories.categories,
      lock,
    }),
    categories: new CategoryService({
      categories: repositories.categories,
      knowledgeBases: repositories.knowledgeBases,
      lock,
    }),
    settings: new SettingsService({
      settings: repositories.settings,
      lock,
    }),
    resources: new ResourceService({
      resources: repositories.resources,
      lock,
      storage: resourceStore,
    }),
  };

  return { db, lock, repositories, services };
}
