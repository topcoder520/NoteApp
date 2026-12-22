<template>
  <van-nav-bar class="list-title" title="待完成列表" v-show="showNavbar">
    <template #right>
      <router-link v-if="showSwitchBtn" to="/Search?lz=1"> <van-icon name="search" size="22" /></router-link>
    </template>
  </van-nav-bar>
  <div class="list-box">
    <van-pull-refresh v-model="Refresh" @refresh="onRefresh">
      <van-list  v-model:loading="loading" :finished="finished" finished-text="没有更多了" @load="onLoad">
        <van-swipe-cell v-for="item in list" :key="item.Id" :before-close="beforeClose">
          <template #left v-if="showSwitchBtn">
            <van-button square type="primary" style="height: 100% !important" :text="item.Sort > 1 ? '取消置顶' : '置顶'"
              @click="topItem(item.Id, item.Sort)" />
          </template>
          <van-row @click="onNoteDetail(item.Id)">
            <van-col span="24">
              <p class="van-multi-ellipsis--l3">{{ item.Title }}</p>
              <p>
                <span v-show="item.State == 1" class="status"></span>
                <span v-show="item.State == 0" class="status-over"></span>
                <span style="margin-right:8px;">
                  <!-- {{ item.Category.split('/')[0] }} -->
                </span>{{ item.CreateTime }}<span
                  class="top-tag" v-show="item.Sort > 1">置顶</span>
              </p>
            </van-col>
          </van-row>
          <template #right>
            <van-button v-show="item.State == 1" square style="height: 100% !important" text="已完成"
              @click="preDelItem(item.Id)" type="danger" class="delete-button" />
            <van-button v-show="!showSwitchBtn && item.State == 0" square type="success" style="height: 100% !important"
              :text="'待完成'" @click="setNotState(item.Id, item.Sort)" />
          </template>
        </van-swipe-cell>
      </van-list>
    </van-pull-refresh>
    <div class="add-box" v-show="showNavbar">
      <span class="border" @click="addNote">
        <van-icon name="plus" />
      </span>
    </div>
  </div>
</template>
<script>
import { onActivated, ref, watch } from 'vue';
import { showConfirmDialog } from 'vant';
import { Toast } from '@/util/toast';
import { useRouter } from 'vue-router';
import { useWindowSize } from '@vant/use';
import { getServices } from '@/app/context.js';
import { consumeNoteListDirty } from '@/app/listRefreshState.js';

export default {
  name: 'NotesView',
  props: {
    Date: {
      type: Object,
      default: () => ({ Year: 0, Month: 0, Day: 0 })
    },
    IsAll: Boolean,
    ShowNavBar: {
      type: Boolean,
      default: () => true
    }, //是否展示
    Lazyload: {
      type: Boolean,
      default: () => false
    },
    QueryItem: {
      type: Object,
      default: () => ({ ParentId: 0, note_category_Id: -1,Keywords:''})
    },
  },
  emits: {
    'openNotedetail': null,
  },
  setup(props, context) {

    const router = useRouter();
    const services = getServices();
    const Refresh = ref(false);
    const list = ref([]);
    const loading = ref(false);
    const finished = ref(false);
    var initPageIndex = 0;

    const onRefresh = () => {
      if (!Lazyload.value) {
        setTimeout(() => {
          Toast('刷新成功');
          initPageIndex = 1;
          list.value = [];
          console.log('getNoteListByPage5');
          getNoteListByPage(initPageIndex, 20);
          Refresh.value = false;
        }, 1000);
      }
    };

    const Lazyload = ref(props.Lazyload);
    const onLoad = () => {
      // 异步更新数据
      if (!Lazyload.value) {
        initPageIndex = initPageIndex + 1;
        console.log('getNoteListByPage6');
        getNoteListByPage(initPageIndex, 20);
      }else{
        // 加载状态结束
        loading.value = false;
      }
    };

    let willDelItemId = 0;
    //删除
    const preDelItem = (Id) => {
      willDelItemId = Id;
      console.log(willDelItemId);
      showConfirmDialog({
        title: '该任务已完成？',
        className:'task-finish-dialog',
        overlayClass:'task-finish-overlay',
      }).then(() => {
        services.notes.setCompleted(willDelItemId, true).then((resolve) => {
          if (resolve.rowsAffected > 0) {
            for (let index = 0; index < list.value.length; index++) {
              const item = list.value[index];
              if (item.Id == willDelItemId) {
                if (props.IsAll) {
                  item.State = 0;
                } else {
                  list.value.splice(index, 1);
                }
                break;
              }
            }
            //showNotify({ type: 'success', message: '已移出', position: 'bottom' });
          } else {
            Toast.fail('移出失败');
          }
        }).catch((error) => {
          Toast.fail('移出失败：' + (error?.message || error));
        });
      }).catch(() => {
        // on cancel
      });
    };

    const topItem = (Id, Sort) => {
      if (Sort > 1) {
        //取消置顶
        services.notes.setPinned(Id, false, 1).then((resolve) => {
          if (resolve.rowsAffected > 0) {
            initPageIndex = 1;
            list.value = [];
            console.log('getNoteListByPage7');
            getNoteListByPage(initPageIndex, 20);
            setTimeout(function () {
              Toast('已取消置顶');
            }, 300);
          }
        }).catch((reject) => {
          Toast.fail('取消置顶失败：' + reject);
        });
      } else {
        //置顶
        services.notes.setPinned(Id, true, Date.now()).then((resolve) => {
          if (resolve.rowsAffected > 0) {
            initPageIndex = 1;
            list.value = [];
            console.log('getNoteListByPage1');
            getNoteListByPage(initPageIndex, 20);
            setTimeout(function () {
              Toast('已置顶');
            }, 300);
          }
        }).catch((reject) => {
          Toast.fail('置顶失败：' + reject);
        });
      }
    };

    const setNotState = (Id) => {
      showConfirmDialog({
        title: '设置任务状态未完成？',
        className:'task-finish-dialog',
        overlayClass:'task-finish-overlay',
      }).then(() => {
        services.notes.setCompleted(Id, false).then((resolve) => {
          if (resolve.rowsAffected > 0) {
            for (let index = 0; index < list.value.length; index++) {
              const item = list.value[index];
              if (item.Id == Id) {
                item.State = 1;
                break;
              }
            }
            setTimeout(function () {
              Toast('已进入待完成列表');
            }, 300);
          }
        }).catch((reject) => {
          Toast.fail('设置失败：' + reject);
        });
      }).catch(() => {
        // on cancel
      });;
    }

    // position 为关闭时点击的位置
    const beforeClose = ({ position }) => {
      switch (position) {
        case 'left':
          return new Promise(() => {
            console.log('click left');
          });
        case 'cell':
        case 'outside':
          return true;
        case 'right':
          return new Promise(() => {

          });
      }
    };

    onActivated(() => {
      Lazyload.value = false;

      if (consumeNoteListDirty()) {
        list.value = [];
        initPageIndex = 1;
        console.log('getNoteListByPage2');
        getNoteListByPage(initPageIndex, 20);
      }
    });

    //监听传入的日期是否变化
    watch(() => props.Date, (newVal, oldVal) => {
      console.log(JSON.stringify(newVal), JSON.stringify(oldVal));
      list.value = [];
      initPageIndex = 1;
      console.log('getNoteListByPage3');
      Lazyload.value = false;
      getNoteListByPage(initPageIndex, 20);
    }, { deep: true });
    //
    watch(() => props.QueryItem, (newVal, oldVal) => {
      console.log(JSON.stringify(newVal), JSON.stringify(oldVal));
      list.value = [];
      initPageIndex = 1;
      console.log('getNoteListByPage3');
      Lazyload.value = false;
      getNoteListByPage(initPageIndex, 20);
    }, { deep: true });

    const getNoteListByPage = (pageIndex, pageSize) => {
      finished.value = false;
      let Keywords = props.QueryItem.Keywords;
      console.log(pageIndex + ', ' + pageSize + ', ' + props.Date.Year + ', ' + props.Date.Month + ', ' + props.Date.Day + ', ' + Keywords);
      services.notes.listNotes({
        status: props.IsAll ? 'all' : 'active',
        knowledgeBaseId: Number(props.QueryItem.ParentId) > 0 ? Number(props.QueryItem.ParentId) : null,
        categoryId: Number(props.QueryItem.note_category_Id) >= 0 ? Number(props.QueryItem.note_category_Id) : null,
        date: {
          year: Number(props.Date.Year),
          month: Number(props.Date.Month),
          day: Number(props.Date.Day),
        },
        keyword: Keywords,
        sort: props.IsAll ? 'recent' : 'default',
        page: pageIndex,
        pageSize,
      }).then((listData) => {
        console.log('getNoteListByPage=>' + JSON.stringify(listData));
        for (let i = 0; i < listData.length; i++) {
          const note = listData[i];
          list.value.push({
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
          });
        }
        // 加载状态结束
        loading.value = false;

        // 数据全部加载完成
        if (listData.length == 0) {
          finished.value = true;
        }
      }).catch((error) => {
        loading.value = false;
        Toast.fail('加载笔记失败：' + (error?.message || error));
      });
    };

    //查看详情
    const onNoteDetail = (Id) => {
      console.log(Id);
      context.emit('openNotedetail', { Id: Id });
      router.push({
        path: '/ViewNote',
        query: { Id: Id }
      });
    };

    //是否展示navbar
    const showNavbar = ref(props.ShowNavBar);

    const { height } = useWindowSize();
    const vheight = ref((props.IsAll?(height.value - 46 - 100):(height.value - 46)) + 'px');

    const marginbottom = ref('0px');
    if(!props.IsAll){
      marginbottom.value = '80px';
    }

    //添加笔记
    const addNote = () => {
      router.push({
        path: '/AddNote',
      })
    }

    return {
      Refresh,
      onRefresh,
      list,
      onLoad,
      loading,
      finished,
      onNoteDetail,
      preDelItem,
      beforeClose,
      vheight,
      marginbottom,
      showNavbar,
      showSwitchBtn: !props.IsAll,
      addNote,
      setNotState,
      topItem,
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

.list-box {
  margin-top: 46px;
  background-color: var(--bg-page);
}

.list-box .add-box {
  display: inline-block;
  width: 56px;
  height: 56px;
  position: fixed;
  border-radius: 50%;
  bottom: 70px;
  right: 20px;
  z-index: 1000;
}

.list-box .add-box .border {
  display: inline-block;
  width: 56px;
  height: 56px;
  background: var(--accent);
  border-radius: 50%;
  box-shadow: 0 4px 16px rgba(var(--shadow-accent), 0.35);
  transition: all 0.2s ease;
}

.list-box .add-box .border:active {
  transform: scale(0.9);
  box-shadow: 0 2px 8px rgba(var(--shadow-accent), 0.25);
}

.list-box .add-box .border .van-icon {
  line-height: 56px;
  font-size: 24px;
  color: #fff;
}

.van-pull-refresh {
  background-color: var(--bg-page);

  .van-list {
    margin-bottom: v-bind("marginbottom");
    min-height: v-bind("vheight");
    padding-top: 4px;
  }

  .van-row {
    margin: 8px 16px;
    background-color: var(--bg-card);
    border-radius: var(--radius-card);
    box-shadow: 0 2px 16px rgba(var(--shadow-color-base), 0.05);
    transition: transform 0.15s ease;
    overflow: hidden;

    &:active {
      transform: scale(0.98);
    }

    .van-col {
      padding: 14px 16px;

      p {
        margin: 4px 0;
        text-align: left;
      }

      p:first-child {
        font-size: 16px;
        font-weight: 500;
        color: var(--text-primary);
        line-height: 1.5;
      }

      p:last-child {
        font-size: 12px;
        color: var(--text-muted);
        display: flex;
        align-items: center;
      }
    }
  }

  .top-tag {
    font-size: 11px;
    display: inline-block;
    padding: 2px 6px;
    background: linear-gradient(135deg, var(--accent), var(--accent-dark));
    color: #fff;
    border-radius: var(--radius-tag);
    margin-left: 8px;
    font-weight: 500;
  }
}

// Swipe cell action buttons
.van-swipe-cell__left .van-button,
.van-swipe-cell__right .van-button {
  border-radius: 0;
}

.status {
  display: inline-block;
  width: 8px;
  height: 8px;
  background-color: var(--success);
  border-radius: 50%;
  margin-right: 6px;
  box-shadow: 0 0 4px rgba(var(--success), 0.3);
}

.status-over {
  display: inline-block;
  width: 8px;
  height: 8px;
  background-color: var(--danger);
  border-radius: 50%;
  margin-right: 6px;
  box-shadow: 0 0 4px rgba(var(--danger), 0.3);
}
</style>
