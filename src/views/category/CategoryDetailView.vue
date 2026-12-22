<template>
  <van-nav-bar class="list-title" title="知识库详情" left-text="返回" left-arrow @click-left="onClickLeft">
    <template #right>
      <div class="icon-box" @click="onSearch"><van-icon name="search" size="22" /></div>
      <div class="icon-box" @click="onAddNote"><van-icon name="plus" size="22" /></div>
      <div class="icon-box" @click="onShowActionsheet"><van-icon name="ellipsis" size="25" /></div>
    </template>
  </van-nav-bar>
  <div class="list-box-detail">
    <div class="cydes">
      <h2>{{ menuTitle }}</h2>
      <p>{{ menuContent }}</p>
    </div>
    <div class="cybody">
      <a-tree :tree-data="treeData" :default-expandAll=true @expand="expandNode" @select="selectNode"
        v-model:expandedKeys="expandedKeys">
        <template #switcherIcon="{ switcherCls }"><down-outlined :class="switcherCls" /></template>
      </a-tree>
    </div>
  </div>
  <van-action-sheet v-model:show="showSheet" @select="selectSheet" :actions="actionsSheet" cancel-text="取消"
    close-on-click-action @cancel="onCancel" />

  <van-action-sheet v-model:show="showAddSheet" @select="selectAddSheet" :actions="actionsAdd" cancel-text="取消"
    @cancel="onAddCancel" close-on-click-action />
</template>
<script>
import { ref } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { Toast } from '@/util/toast';
import { pasteText, clearText } from '@/plugin/clipboard';
import { getServices } from '@/app/context.js';
import {
  loadExpandedCategoryKeys,
  setCategoryExpanded,
} from '@/app/categoryTreeState.js';

import { DownOutlined } from '@ant-design/icons-vue';
import { Tree } from 'ant-design-vue';
import 'ant-design-vue/dist/reset.css';

export default {
  name: 'CategoryDetailView',
  props: {
  },
  components: {
    'a-tree': Tree,
    DownOutlined,
  },
    setup() {

    const router = useRouter();
    const route = useRoute();
    const services = getServices();

    const CyId = ref(!route.query.CyId ? 0 : Number(route.query.CyId));
    console.log(CyId.value)
    const expandedKeys = ref([]);
    const expandedKeysReady = loadExpandedCategoryKeys(services.settings)
      .then((keys) => {
        expandedKeys.value = keys;
      })
      .catch((error) => {
        console.warn('无法加载知识库目录展开状态', error);
      });
    const getNoteListByParentId = async (PId) => {
      try {
        const [categories, notes] = await Promise.all([
          services.categories.listByKnowledgeBase(PId),
          services.notes.listNotes({
            status: 'all',
            knowledgeBaseId: Number(PId),
            sort: 'category',
            all: true,
          }),
        ]);
        // Wait for the persisted tree state before rendering categories; a
        // first render with an empty expandedKeys can emit collapse events
        // and overwrite the saved selection.
        await expandedKeysReady;
        const sortlistData = categories.map((category) => ({
          key: 'cy_' + category.id,
          title: category.name,
          selectable: true,
          class: 'cyLParentNote',
          timestamp: category.timestamp,
          children: [],
        }));
        for (const note of notes) {
          if (note.categoryId == 0) {
            insertDataSortTimestamp({
              title: note.title,
              key: note.id,
              class: 'cyLleafNote',
              timestamp: note.timestamp,
            }, sortlistData);
            continue;
          }
          const categoryItem = sortlistData.find(
            (item) => item.key === 'cy_' + note.categoryId,
          );
          if (categoryItem?.children) {
            categoryItem.children.push({
              title: note.title,
              key: note.id,
              class: 'cyLleafNote',
            });
          }
        }
        treeData.value = sortlistData;
      } catch (error) {
        console.log('getNoteListByParentId failed: ' + error);
      }
    };
    getNoteListByParentId(CyId.value);

    const insertDataSortTimestamp = (item, arr) => {
      if (!item || !arr) {
        return;
      }
      if (arr.length == 0) {
        arr.push(item);
        return;
      }
      for (let i = arr.length - 1; i >= 0; i--) {
        const el = arr[i];
        if (item.timestamp > el.timestamp) {
          arr.splice(i + 1, 0, item);
          break;
        }
        if (i == 0) {
          arr.splice(i, 0, item);
        }
      }
    };

    const menuTitle = ref('');
    const menuContent = ref('');
    const getNoteById = async (CId) => {
      try {
        const data = await services.knowledgeBases.getKnowledgeBase(CId);
        if (!data) return;
        menuTitle.value = data.title;
        menuContent.value = data.content;
      } catch (error) {
        console.log('查询知识库失败：' + error);
      }
    };
    getNoteById(CyId.value);

    const onClickLeft = () => {
      history.back();
    };
    const treeData = ref([]);
    const NCId = ref(-1);
    const selectNoteTitle = ref('');

    const selectNode = (keys, e) => {
      console.log(keys, e);
      if (keys.length > 0) {
        let keystr = e.node.key + '';
        if (keystr.indexOf('cy_') != -1) {
          //点击分类
          NCId.value = Number(keystr.substring(keystr.indexOf('cy_') + 3));
          selectNoteTitle.value = e.node.title;
          pasteText().then((res) => {
            const data = res;
            //appnote:Id
            if (data.startsWith('appnote:Id')) {
              showAddSheet.value = true;
            }
          });
        } else {
          //点击文章
          NCId.value = -1;
          selectNoteTitle.value = '';
          router.push({
            path: '/ViewNote',
            query: { Id: keystr }
          });
        }
      } else {
        NCId.value = -1;
        selectNoteTitle.value = '';
      }
    };

    const showAddSheet = ref(false);
    const actionsAdd = [
      { name: '笔记移动到此分类', },
    ];
    const onAddCancel = () => {
      clearText().catch((err) =>{
        console.log('clear fails: ',err);
      });
    };
    const selectAddSheet = (action, index) => {
      if (index == 0) {
        pasteText().then((res) => {
          var noteId = res.replace('appnote:Id=', '');
          services.notes.moveNote(noteId, {
            parentId: CyId.value,
            categoryId: NCId.value,
          }).then((resolve) => {
            if (resolve.rowsAffected > 0) {
              getNoteById(CyId.value);
              getNoteListByParentId(CyId.value);
              clearText().catch((err) => {
                console.log('clear fails: ', err);
              });
              Toast('笔记已移动到 ' + selectNoteTitle.value);
            }
          }).catch(() => {
            // Toast.fail('保存失败：' + reject);
          });
        });
      }
    };

    const expandNode = (key, e) => {
      console.log(key, e);
      //NCId.value = -1;
      setCategoryExpanded(services.settings, e.node.key, e.expanded)
        .catch((error) => {
          console.warn('无法保存知识库目录展开状态', error);
        });
    };

    const onSearch = () => {
      router.push({
        path: '/Search',
        query: { CyId: CyId.value, CaId: NCId.value, kw: '', lz: 1 },
      });
    };
    const onAddNote = () => {
      router.push({
        path: '/AddNote',
        query: { Id: 0, CyId: CyId.value, NCId: NCId.value, State: 0 },
      });
    };

    const showSheet = ref(false);
    const onShowActionsheet = () => {
      showSheet.value = true;
    };
    const actionsSheet = [
      { name: '编辑', },
      { name: '刷新', },
    ];
    const onCancel = () => console.log('取消');
    const selectSheet = (action, index) => {
      console.log(action, index);
      if (index == 0) {
        router.push({
          path: '/AddCategory',
          query: { Id: CyId.value, back: 1 }
        });
      } else if (index == 1) {
        getNoteById(CyId.value);
        getNoteListByParentId(CyId.value);
        Toast('已刷新');
      }
    }

    return {
      treeData,
      selectNode,
      expandNode,
      expandedKeys,

      onClickLeft,
      onSearch,
      onAddNote,

      menuTitle,
      menuContent,

      showSheet,
      selectSheet,
      actionsSheet,
      onCancel,
      onShowActionsheet,

      showAddSheet,
      actionsAdd,
      onAddCancel,
      selectAddSheet,
    };
  },
}
</script>

<style lang="less">
.list-title {
  position: fixed;
  width: 100%;
  top: 0px;
  z-index: 1000;
}

.cybody {
  padding: 8px 12px;
  width: 100%;
  overflow: hidden;
  background-color: var(--bg-card);
}

.list-box-detail {
  margin-top: 46px;
  background-color: var(--bg-page);
  min-height: 100vh;

  .cydes {
    padding: 28px 24px 32px;
    background: linear-gradient(135deg, var(--accent-light) 0%, var(--accent-light2) 50%, var(--bg-card) 100%);
    border-bottom: 1px solid var(--border);

    h2 {
      word-wrap: break-word;
      word-break: break-all;
      white-space: pre-wrap;
      font-size: 20px;
      color: var(--text-primary);
      margin: 0 0 8px;
    }

    p {
      word-wrap: break-word;
      word-break: break-all;
      white-space: pre-wrap;
      color: var(--text-secondary);
      font-size: 14px;
      margin: 0;
    }
  }
}

.ant-tree {
  margin-bottom: 12px;
  background: transparent;
}

.cyLParentNote {
  margin-top: 8px;
  font-weight: 600;
  color: var(--text-primary);
}

.cyLParentNote span.ant-tree-node-selected {
  background-color: var(--accent-light) !important;
  color: var(--accent);
}

.cyLleafNote {
  width: 86%;
  border-bottom: 1px solid var(--border-light);
  padding: 10px 1px 10px !important;
  margin-left: 24px;
  transition: background-color 0.15s ease;

  &:hover {
    background-color: var(--bg-page);
  }
}

.cyLleafNote .ant-tree-switcher {
  width: 0px;
}

.cyLleafNote .ant-tree-node-content-wrapper {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin: 0px;
  color: var(--text-primary);
}

.cyLleafNote .ant-tree-node-selected {
  color: var(--accent);
}

.cyLleafNote .ant-tree-switcher .anticon,
.cyLleafNote .ant-tree-indent {
  display: none;
}

.icon-box {
  display: inline-block;
  padding-left: 18px;
  color: var(--text-primary);
}
</style>
