<template>
    <van-nav-bar :title="PageTitle" left-text="返回" left-arrow @click-left="onClickLeft" @click-right="onClickRight">
        <template #right>
            <van-icon name="ellipsis" size="25" />
        </template>
    </van-nav-bar>
    <div class="content" ref="root">
        <!-- <input type="text" class="title" readonly placeholder="标题" v-model="title" /> -->
        <!-- <van-cell class="date-info" v-model:title="createTime">
            <template #right-icon>
                <label class="category-name">{{ categoryName }}</label>
            </template>
        </van-cell> -->
        <button type="button" class="leftMenu"
            :aria-label="showRightMenu ? '关闭分类目录' : '打开分类目录'" @click="openMenu">
            <van-icon :name="showRightMenu ? 'cross' : 'bars'" size="18" />
            <span class="leftMenu-label">{{ showRightMenu ? '关闭' : '目录' }}</span>
        </button>
        <div class="note-content" :class="{ 'note-content-scroll': contentVersion > 0 }" ref="noteContent"
            @scroll.passive="onNoteScroll">
            <div v-if="contentVersion === null" class="note-loading">加载中…</div>
            <div v-else-if="contentVersion === 0" class="note-loading">
                {{ conversionFailed ? '旧笔记转换失败，请返回重试' : '正在转换旧笔记…' }}
            </div>
            <NoteReader v-else id="richTextID" :content="content" @change="onReaderContentChange"
                @open-note="goDetailFromReader" @open-external="openExternalLink" @open-image="openReaderImage"
                @open-attachment="openReaderAttachment" />
        </div>
    </div>
    <button v-if="showBackToTop" type="button" class="back-to-top" title="回到首行"
        aria-label="回到首行" @click="scrollToFirstLine">
        <span class="back-to-top-icon" aria-hidden="true">↑</span>
        <span class="back-to-top-label" aria-hidden="true">首行</span>
    </button>
    <van-action-sheet v-model:show="showSheet" @select="selectSheet" :actions="actionsSheet" cancel-text="取消"
        close-on-click-action @cancel="onCancel" />
    <van-action-sheet v-model:show="showScreenshotSheet" @select="onSelectScreenshot"
        :actions="screenshotActions" cancel-text="取消" close-on-click-action />
    <van-action-sheet v-model:show="showAttachmentSheet" @select="onSelectAttachmentAction"
        :actions="attachmentActions" :description="attachmentTitle" cancel-text="取消"
        close-on-click-action />
    <van-action-sheet v-model:show="showImageSheet" @select="onSelectImageAction"
        :actions="imageActions" description="图片操作" cancel-text="取消"
        close-on-click-action />
    <van-popup v-model:show="showRightMenu" position="right" :style="{ width: '80%', height: '100%' }">
        <p class="menutitle">{{ categoryName }}</p>
        <div class="menubox" ref="menuRef">
            <van-swipe-cell v-for="(item, index) in listMenu" :key="item.Id">
                <van-row @click="openOtherNoteDetail(item.Id)" :class="['vrow', item.select == 1 ? 'cur' : '']">
                    <p style="text-align:left;font-size: 14px;">{{ item.name }}</p>
                </van-row>
                <template #right>
                    <van-button v-show="index == 0 ? false : true" square type="default" text="上移"
                        @click="upmove(0, index)" />
                    <van-button v-show="index == item.len ? false : true" square type="default" text="下移"
                        @click="upmove(1, index)" />
                </template>
            </van-swipe-cell>
        </div>
        <van-button type="default" @click="addNote" style="width: 80%;margin: 20px auto 0px;" block>添加笔记</van-button>
    </van-popup>
    <div v-if="screenshotProgress.visible" class="screenshot-progress" role="status" aria-live="polite">
        <div class="screenshot-progress-card">
            <div class="screenshot-progress-title">{{ screenshotProgress.message }}</div>
            <div class="screenshot-progress-track" role="progressbar"
                :aria-valuenow="screenshotProgress.percent" aria-valuemin="0" aria-valuemax="100">
                <div class="screenshot-progress-bar" :style="{ width: `${screenshotProgress.percent}%` }"></div>
            </div>
            <div class="screenshot-progress-percent">{{ screenshotProgress.percent }}%</div>
        </div>
    </div>
</template>
<script>
import { useWindowSize } from '@vant/use';
import { Toast } from '@/util/toast';
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { getNowDateString } from '@/util/date';
import { showConfirmDialog, closeToast, showLoadingToast, showImagePreview } from 'vant';
import { getAppContext, getServices } from '@/app/context.js';
import { describeLongScreenshotProgress } from '@/app/longScreenshotProgress.js';
import { markNoteListDirty } from '@/app/listRefreshState.js';
import {
    loadReadingProgress,
    resolveReadingTop,
    saveReadingProgress,
} from '@/app/readingProgress.js';

import { copyText } from '@/plugin/clipboard';
import {
    readerAttachmentActions,
    resolveAttachmentName,
    safeAttachmentName,
} from '@/app/readerAttachmentActions.js';
import { readerImageActions } from '@/app/readerImageActions.js';

import NoteReader from '@/components/NoteReader.vue';

import { fileOpener, fileSharer, saveFileToDownloads } from '@/plugin/file'

export default {
    name: 'ViewNoteView',
    components: {
        NoteReader,
    },
    setup() {
        const services = getServices();
        const route = useRoute();
        const router = useRouter();

        const onClickLeft = () => {
            history.back();
        };
        const onClickRight = () => {
            showSheet.value = true;
        };

        const { height } = useWindowSize();
        const root = ref();
        const noteContent = ref(null);
        const vheight = ref(height.value - 92 + 'px');


        //内容
        const Id = ref(route.query.Id ?? 0);
        const title = ref('');
        const categoryName = ref('未分类');
        const content = ref('');
        const contentVersion = ref(null);
        const conversionFailed = ref(false);
        const createTime = ref(getNowDateString());
        const PageTitle = ref('详情');
        const ParentId = ref(0);
        const note_category_Id = ref(0);

        const State = ref(0);

        const BACK_TO_TOP_THRESHOLD = 240;
        const showBackToTop = ref(false);
        let readingProgressReady = false;
        let readingProgressTimer = null;
        let readingProgressWrite = Promise.resolve();
        let noteLoadToken = 0;

        const clearReadingProgressTimer = () => {
            if (readingProgressTimer) {
                clearTimeout(readingProgressTimer);
                readingProgressTimer = null;
            }
        };

        const captureReadingProgress = (noteId) => {
            const el = noteContent.value;
            if (!el || !noteId) return null;
            const maxScrollTop = Math.max(0, el.scrollHeight - el.clientHeight);
            const scrollTop = Math.max(0, Math.min(el.scrollTop, maxScrollTop));
            return {
                scrollTop: Math.round(scrollTop),
                scrollRatio: maxScrollTop > 0 ? scrollTop / maxScrollTop : 0,
                updatedAt: Date.now(),
            };
        };

        const queueReadingProgressSave = () => {
            if (!readingProgressReady || !Id.value) return;
            const progress = captureReadingProgress(Id.value);
            if (!progress) return;
            const noteId = Id.value;
            readingProgressWrite = readingProgressWrite
                .catch(() => {})
                .then(() => saveReadingProgress(services.settings, noteId, progress))
                .catch((error) => {
                    console.warn('Unable to save reading progress', error);
                });
            return readingProgressWrite;
        };

        const flushReadingProgress = () => {
            clearReadingProgressTimer();
            return queueReadingProgressSave();
        };

        const onNoteScroll = () => {
            const el = noteContent.value;
            if (!el) return;
            showBackToTop.value = el.scrollTop > BACK_TO_TOP_THRESHOLD;
            if (!readingProgressReady) return;
            clearReadingProgressTimer();
            readingProgressTimer = setTimeout(() => {
                readingProgressTimer = null;
                queueReadingProgressSave();
            }, 300);
        };

        const scrollToFirstLine = () => {
            const el = noteContent.value;
            if (!el) return;
            el.scrollTop = 0;
            showBackToTop.value = false;
            flushReadingProgress();
        };

        const applyReadingProgress = (progress) => {
            const el = noteContent.value;
            if (!el) {
                showBackToTop.value = false;
                return;
            }
            const maxScrollTop = Math.max(0, el.scrollHeight - el.clientHeight);
            const top = resolveReadingTop(progress, maxScrollTop);
            el.scrollTop = top;
            showBackToTop.value = top > BACK_TO_TOP_THRESHOLD;
        };

        const applyNoteData = (data) => {
            title.value = data.title;
            PageTitle.value = data.title;
            categoryName.value = data.categoryPath;
            content.value = data.content;
            contentVersion.value = Number(data.contentVersion ?? 0);
            conversionFailed.value = false;
            createTime.value = data.createTime;
            ParentId.value = data.parentId;
            note_category_Id.value = data.categoryId;
            State.value = data.state;
            showRightMenu.value = false;
        };

        const getNoteById = (cId) => {
            const loadToken = ++noteLoadToken;
            readingProgressReady = false;
            clearReadingProgressTimer();
            showBackToTop.value = false;
            const savedProgressPromise = loadReadingProgress(services.settings, cId);
            showLoadingToast('加载中...');
            contentVersion.value = null;
            conversionFailed.value = false;
            if (noteContent.value) noteContent.value.scrollTop = 0;
            services.notes.getNote(cId).then(async (resolve) => {
                let data = resolve;
                if (Number(data.type ?? 0) === 0 && Number(data.contentVersion ?? 0) === 0) {
                    showLoadingToast('正在转换旧笔记...');
                    try {
                        const { migrateLegacyNoteOnDemand } = await import('@/app/legacyContentMigration.js');
                        await migrateLegacyNoteOnDemand(cId);
                        data = await services.notes.getNote(cId);
                        if (Number(data.contentVersion ?? 0) === 0) {
                            throw new Error('旧笔记转换未完成');
                        }
                    } catch (error) {
                        if (loadToken !== noteLoadToken) return;
                        conversionFailed.value = true;
                        contentVersion.value = 0;
                        closeToast();
                        Toast.fail(`旧笔记转换失败：${error?.message || error}`);
                        return;
                    }
                }
                if (loadToken !== noteLoadToken) return;
                applyNoteData(data);
                closeToast();
                await nextTick();
                const savedProgress = await savedProgressPromise;
                if (loadToken !== noteLoadToken || String(Id.value) !== String(cId)) return;
                applyReadingProgress(savedProgress);
                readingProgressReady = true;
            }).catch((reject) => {
                if (loadToken !== noteLoadToken) return;
                console.log('查询笔记失败：' + reject);
                Toast.fail('查询笔记失败：' + reject);
            });

        };
        if (Id.value) {
            getNoteById(Id.value);
        }
        watch(() => [route.query.Id, route.query.date], ([noteId]) => {
            if (!noteId) return;
            flushReadingProgress();
            readingProgressReady = false;
            clearReadingProgressTimer();
            Id.value = noteId;
            getNoteById(noteId);
        });
        onBeforeUnmount(() => {
            flushReadingProgress();
            readingProgressReady = false;
            clearReadingProgressTimer();
            noteLoadToken += 1;
        });


        const goDetail = (obj)=>{
            if(obj.typ == 'appUrl'){
                var noteId = obj.param.noteId;
                console.log('goDetail ',noteId);
                router.push({
                    path: '/ViewNote',
                    query: { 
                        Id: noteId,
                        date: new Date().getTime()
                    },
                });
            }
        };

        const onReaderContentChange = async (html) => {
            content.value = html;
            try {
                const services = getServices();
                await services.notes.updateContent(Id.value, {
                    content: html,
                    contentVersion: 1,
                });
                await services.resources.syncNoteReferencesFromHtml(Id.value, html);
                markNoteListDirty();
            } catch (error) {
                Toast.fail('保存失败：' + (error?.message || error));
            }
        };

        const goDetailFromReader = (noteId) => {
            goDetail({ typ: 'appUrl', param: { noteId } });
        };

        const openExternalLink = (href) => {
            if (!/^(?:https?:|mailto:|tel:)/i.test(href)) return;
            if (getAppContext().platform.kind === 'cordova') {
                window.open(href, '_system');
            } else {
                window.open(href, '_blank', 'noopener,noreferrer');
            }
        };

        const showImageSheet = ref(false);
        const imageActions = ref([]);
        let pendingImage = null;

        const openImageActions = (resourceId, alt = '') => {
            if (getAppContext().platform.kind !== 'cordova') return;
            pendingImage = { resourceId, alt };
            imageActions.value = readerImageActions(true);
            showImageSheet.value = true;
        };

        const previewReaderImage = (resourceId) => {
            const images = Array.from(
                document.querySelectorAll('.note-reader img[data-resource-id][src]'),
            );
            const previewItems = images.map((image) => ({
                src: image.getAttribute('src'),
                resourceId: image.getAttribute('data-resource-id'),
                alt: image.getAttribute('alt') || '',
            }));
            if (previewItems.length === 0) return;
            const foundIndex = images.findIndex(
                (image) => image.getAttribute('data-resource-id') === String(resourceId),
            );
            const selectedIndex = foundIndex < 0 ? 0 : foundIndex;
            showImagePreview({
                images: previewItems.map((item) => item.src),
                startPosition: selectedIndex,
                onLongPress: (event) => {
                    const index = Number.isInteger(event?.index) ? event.index : selectedIndex;
                    const item = previewItems[index] || previewItems[selectedIndex];
                    if (item) openImageActions(item.resourceId, item.alt);
                },
            });
        };

        const openReaderImage = ({ resourceId }) => {
            previewReaderImage(resourceId);
        };

        const onSelectImageAction = async (action) => {
            showImageSheet.value = false;
            const pending = pendingImage;
            if (!pending) return;
            try {
                const resource = await getServices().resources.getResource(pending.resourceId);
                if (!resource) throw new Error('图片不存在');
                const path = `${window.cordova.file.dataDirectory}resources/${resource.relPath}`;
                const mime = resource.mime || 'image/jpeg';
                const name = safeAttachmentName(resolveAttachmentName({
                    fileName: pending.alt,
                    originalName: resource.originalName,
                    relPath: resource.relPath,
                }));
                if (action?.name === '分享图片') {
                    showLoadingToast('正在准备图片…');
                    try {
                        await fileSharer(path, mime, name);
                    } finally {
                        closeToast();
                    }
                } else if (action?.name === '保存到下载') {
                    showLoadingToast('正在保存图片…');
                    try {
                        const result = await saveFileToDownloads(path, name, mime);
                        closeToast();
                        if (result?.cancelled) {
                            Toast('已取消');
                        } else if (result?.via === 'mediaStore') {
                            Toast.success(
                                `图片已保存到 ${result.relativePath || 'Download/NoteApp'}/${result.name || name}`,
                            );
                        } else {
                            Toast.success('图片已保存');
                        }
                    } catch (error) {
                        closeToast();
                        throw error;
                    }
                }
            } catch (error) {
                Toast.fail(`图片操作失败：${error?.message || error}`);
            }
        };

        const showAttachmentSheet = ref(false);
        const attachmentActions = ref([]);
        const attachmentTitle = ref('附件');
        let pendingAttachment = null;

        const openReaderAttachment = async ({ resourceId, mime, fileName }) => {
            try {
                const resource = await getServices().resources.getResource(resourceId);
                if (!resource) throw new Error('附件不存在');
                if (getAppContext().platform.kind !== 'cordova') {
                    const url = await getServices().resources.createObjectUrl(resourceId);
                    window.open(url, '_blank', 'noopener');
                    return;
                }
                pendingAttachment = { resourceId, mime, fileName };
                attachmentTitle.value = resolveAttachmentName({
                    fileName,
                    originalName: resource.originalName,
                    relPath: resource.relPath,
                });
                attachmentActions.value = readerAttachmentActions(true);
                showAttachmentSheet.value = true;
            } catch (error) {
                Toast.fail(`打开附件失败：${error?.message || error}`);
            }
        };

        const onSelectAttachmentAction = async (action) => {
            showAttachmentSheet.value = false;
            const pending = pendingAttachment;
            if (!pending) return;
            try {
                const resource = await getServices().resources.getResource(pending.resourceId);
                if (!resource) throw new Error('附件不存在');
                const path = `${window.cordova.file.dataDirectory}resources/${resource.relPath}`;
                const mime = resource.mime || pending.mime || '';
                const name = safeAttachmentName(resolveAttachmentName({
                    fileName: pending.fileName,
                    originalName: resource.originalName,
                    relPath: resource.relPath,
                }));
                if (action?.name === '打开') {
                    showLoadingToast('正在准备附件…');
                    try {
                        await fileOpener(path, mime, name);
                    } finally {
                        closeToast();
                    }
                } else if (action?.name === '分享') {
                    showLoadingToast('正在准备附件…');
                    try {
                        await fileSharer(path, mime, name);
                    } finally {
                        closeToast();
                    }
                } else if (action?.name === '保存到下载') {
                    showLoadingToast('正在保存附件…');
                    try {
                        const result = await saveFileToDownloads(path, name, mime);
                        closeToast();
                        if (result?.cancelled) {
                            Toast('已取消');
                        } else if (result?.via === 'mediaStore') {
                            Toast.success(
                                `已保存到 ${result.relativePath || 'Download/NoteApp'}/${result.name || name}`,
                            );
                        } else {
                            Toast.success('附件已保存');
                        }
                    } catch (error) {
                        closeToast();
                        throw error;
                    }
                }
            } catch (error) {
                Toast.fail(`附件操作失败：${error?.message || error}`);
            }
        };

        //
        const showSheet = ref(false);
        const actionsSheet = [
            { name: '编辑笔记', },
            { name: '复制笔记', },
            { name: '复制链接', },
            { name: '导出内容', },
            { name: '删除笔记', color: 'red', },
        ];
        const showScreenshotSheet = ref(false);
        const screenshotActions = [
            { name: '保存为长图' },
            { name: '导出 PDF' },
            { name: '导出文本' },
            { name: '导出 HTML' },
        ];
        const screenshotProgress = ref({ visible: false, message: '', percent: 0 });
        const updateScreenshotProgress = (progress) => {
            screenshotProgress.value = {
                visible: true,
                ...describeLongScreenshotProgress(progress),
            };
        };
        const onCancel = () =>{
        };
        const selectSheet = (action, index) => {
            console.log(action, index);
            if (index == 0) {
                router.push({
                    path: '/AddNote',
                    query: { Id: Id.value }
                });
            } else if (index == 1) {
                //复制笔记
                router.push({
                    path: '/AddNote',
                    query: { cpId: Id.value, State: State.value },
                    replace: true,
                });
            } else if (index == 2) {
                //链接
                var linkUrl = 'appnote:Id='+Id.value;
                //复制到剪贴板
                copyText(linkUrl).then(() => {
                    Toast.success('复制成功');
                }).catch((err) => {
                    Toast.fail('复制失败!'+err);
                });
            } else if (index == 3) {
                showScreenshotSheet.value = true;
            }
            else if (index == 4) {
                showConfirmDialog({
                    title: '确认删除该笔记？',
                }).then(() => {
                    console.log('shanchu biji ');
                    services.notes.deleteNote(Id.value).then((resolve, reject) => {
                        if (resolve.rowsAffected > 0) {
                            Toast.fail('删除成功');
            markNoteListDirty();
                            setTimeout(function () {
                                history.back();
                            }, 400)
                        } else {
                            Toast.fail('移出失败：' + reject);
                        }
                    }).catch((reject) => {
                        console.log(reject);
                    });
                }).catch(() => {
                    // on cancel
                });
            }
        }

        const exportCurrentNoteText = async () => {
            try {
                const { exportNoteText } = await import('@/app/noteTextExport.js');
                await exportNoteText({ html: content.value, title: PageTitle.value });
                Toast.success('文本已导出');
            } catch (error) {
                console.error('导出文本失败', error);
                Toast.fail(`导出文本失败：${error?.message || error}`);
            }
        };

        const exportCurrentNoteHtml = async () => {
            try {
                const { exportNoteHtml } = await import('@/app/noteHtmlExport.js');
                await exportNoteHtml({
                    html: content.value,
                    title: PageTitle.value,
                    createTime: createTime.value,
                    resources: services.resources,
                });
                Toast.success('HTML 已导出');
            } catch (error) {
                console.error('导出 HTML 失败', error);
                Toast.fail(`导出 HTML 失败：${error?.message || error}`);
            }
        };

        const onSelectScreenshot = async (_action, index) => {
            if (index === 2) {
                await exportCurrentNoteText();
                return;
            }
            if (index === 3) {
                await exportCurrentNoteHtml();
                return;
            }
            const format = index === 1 ? 'pdf' : 'image';
            const el = document.getElementById('richTextID');
            if (!el) {
                Toast.fail('当前笔记内容尚未加载完成');
                return;
            }
            screenshotProgress.value = { visible: true, message: '准备生成…', percent: 0 };
            try {
                const { exportLongScreenshot } = await import('@/plugin/longScreenshot.js');
                const result = await exportLongScreenshot(el, {
                    format,
                    title: PageTitle.value,
                    onProgress: updateScreenshotProgress,
                });
                if (result.cancelled) return;
                if (result.fallback) {
                    Toast.success('已导出到所选文件');
                } else {
                    Toast.success(format === 'pdf' ? 'PDF 已保存到下载目录' : '长截图已保存到相册');
                }
            } catch (error) {
                if (
                    error?.code === 'SCREENSHOT_TOO_LONG'
                    || error?.code === 'SCREENSHOT_IMAGE_TOO_LONG'
                ) {
                    screenshotProgress.value = {
                        ...screenshotProgress.value,
                        visible: false,
                    };
                    try {
                        await showConfirmDialog({
                            title: '内容过长',
                            message: `${error.message}\n\n是否改为导出文本？`,
                            confirmButtonText: '导出文本',
                            cancelButtonText: '取消',
                        });
                        await exportCurrentNoteText();
                    } catch {
                        // 用户取消导出文本
                    }
                } else {
                    console.error('导出长截图失败', error);
                    Toast.fail(`导出失败：${error?.message || error}`);
                }
            } finally {
                screenshotProgress.value = { ...screenshotProgress.value, visible: false };
            }
        };
        //目录
        const showRightMenu = ref(false);
        const openMenu = () => {
            if (showRightMenu.value) {
                showRightMenu.value = false;
                return;
            }
            showRightMenu.value = true;
            if (note_category_Id.value > 0) {
                onLoadMenuData(note_category_Id.value);
            }
        };
        const listMenu = ref([]);
        const menuRef = ref(null);
        const onLoadMenuData = (CyId) => {
            listMenu.value.length = 0;
            //showLoadingToast('加载中...');
            services.notes.listNotes({
                status: 'all',
                categoryId: Number(CyId),
                sort: 'manual',
                all: true,
            }).then((listData) => {
                console.log('getNoteList=>' + JSON.stringify(listData));
                let len = listData.length - 1;
                let selectheight = 0;
                for (let i = 0; i < listData.length; i++) {
                    var select = 0;
                    if (listData[i].id == Id.value) {
                        select = 1;
                        selectheight = i + 1;
                    }
                    listMenu.value.push({ Id: listData[i].id, name: listData[i].title, timestamp: listData[i].timestamp, select: select, len: len });
                }
                setTimeout(() => {
                    var rowHeight = document.querySelector('.vrow').clientHeight + 1;
                    selectheight = selectheight * rowHeight;
                    console.log('vrow height', rowHeight);
                    var menuClientHeight = menuRef.value.clientHeight;
                    console.log('selectheight', selectheight, 'menuClientHeight', menuClientHeight)
                    menuRef.value.scrollTop = (selectheight - menuClientHeight) + menuClientHeight / 2;
                }, 100);
                //closeToast();
            });
        }
        //flag 0上移 1下移
        const upmove = (flag, index) => {
            var item1Id;
            var item1Timestamp;
            var item2Id;
            var item2Timestamp;
            if (flag == 0) {
                item1Id = listMenu.value[index].Id;
                item1Timestamp = listMenu.value[index - 1].timestamp;
                item2Id = listMenu.value[index - 1].Id;
                item2Timestamp = listMenu.value[index].timestamp;
            } else {
                item1Id = listMenu.value[index].Id;
                item1Timestamp = listMenu.value[index + 1].timestamp;
                item2Id = listMenu.value[index + 1].Id;
                item2Timestamp = listMenu.value[index].timestamp;
            }
            services.notes.setTimestamp(item1Id, item1Timestamp).then((resolve) => {
                if (resolve.rowsAffected > 0) {
                    services.notes.setTimestamp(item2Id, item2Timestamp).then((resolve2) => {
                        if (resolve2.rowsAffected > 0) {
                            onLoadMenuData(note_category_Id.value);
                        }
                    }).catch((reject) => {
                        Toast.fail('保存失败：' + reject);
                    });
                }
            }).catch((reject) => {
                Toast.fail('保存失败：' + reject);
            });
        }
        //文章详情
        const openOtherNoteDetail = (cId) => {
            router.push({
                path: '/ViewNote',
                query: { Id: cId },
                replace: true
            });
        }
        //添加新文章
        const addNote = () => {
            router.push({
                path: '/AddNote',
                query: { Id: 0, aId: Id.value, State: 0 },
                replace: true
            });
        };

        return {
            onClickLeft,
            onClickRight,
            PageTitle,
            title,
            categoryName,
            content,
            contentVersion,
            conversionFailed,
            createTime,
            root,
            vheight,
            Id,

            showSheet,
            actionsSheet,
            onCancel,
            showScreenshotSheet,
            screenshotActions,
            screenshotProgress,
            onSelectScreenshot,
            showAttachmentSheet,
            attachmentActions,
            attachmentTitle,
            onSelectAttachmentAction,
            showImageSheet,
            imageActions,
            onSelectImageAction,
            selectSheet,
            noteContent,
            showBackToTop,
            onNoteScroll,
            scrollToFirstLine,

            openMenu,
            showRightMenu,
            listMenu,
            upmove,
            openOtherNoteDetail,
            addNote,
            menuRef,

            goDetail,
            goDetailFromReader,
            onReaderContentChange,
            openExternalLink,
            openReaderImage,
            openReaderAttachment,
        };
    }
}
</script>
<style lang="less">
.content {
    padding: 0 20px;
    background-color: var(--bg-card);
    min-height: 100vh;

    .title {
        width: 100%;
        font-size: 20px;
        line-height: 20px;
        border: none;
    }

    .title::placeholder {
        font-size: x-large;
        font-weight: 600;
        color: var(--text-secondary);
    }

    .date-info {
        text-align: left;
        padding-left: 0px !important;
        padding-right: 0px !important;

        .category-name,
        .arrow-down {
            color: var(--accent);
        }
    }

    .note-content {
        width: 100%;
        border: none;
        height: v-bind("vheight");
        word-wrap: break-word;
        padding-top: 12px;
    }

    .note-content-scroll {
        overflow-y: auto;
        -webkit-overflow-scrolling: touch;
    }

    .note-loading {
        padding: 48px 0;
        color: var(--text-muted);
        font-size: 13px;
        text-align: center;
    }

    .leftMenu {
        position: fixed;
        right: 18px;
        bottom: calc(96px + env(safe-area-inset-bottom, 0px));
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 2px;
        width: 52px;
        height: 52px;
        padding: 0;
        border: 1px solid var(--border);
        border-radius: 16px;
        background: rgba(255, 253, 249, 0.96);
        color: var(--accent-dark);
        font-family: inherit;
        box-shadow: 0 4px 16px rgba(var(--shadow-color-base), 0.16);
        z-index: 2100;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition: transform 0.15s ease, background-color 0.15s ease;

        &:active {
            transform: scale(0.96);
            background: var(--accent-light);
        }

        &:focus-visible {
            outline: 2px solid var(--accent);
            outline-offset: 2px;
        }
    }

    .leftMenu-label {
        font-size: 10px;
        line-height: 1.1;
        letter-spacing: 0.04em;
    }
}

.back-to-top {
    position: fixed;
    right: 18px;
    bottom: calc(24px + env(safe-area-inset-bottom, 0px));
    z-index: 2100;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    width: 52px;
    height: 52px;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: 50%;
    background: rgba(255, 253, 249, 0.96);
    color: var(--accent-dark);
    box-shadow: 0 4px 16px rgba(var(--shadow-color-base), 0.16);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: transform 0.15s ease, background-color 0.15s ease;

    &:active {
        transform: scale(0.96);
        background: var(--accent-light);
    }

    &:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
    }
}

.back-to-top-icon {
    font-size: 19px;
    font-weight: 600;
    line-height: 1;
}

.back-to-top-label {
    font-size: 10px;
    line-height: 1.1;
    letter-spacing: 0.04em;
}

.menutitle {
    margin: 0px;
    padding: 16px;
    width: 100%;
    background: var(--bg-page);
    font-size: 16px;
    font-weight: 600;
    color: var(--text-primary);
    border-bottom: 1px solid var(--border);
}

.menubox {
    overflow: auto;
    height: 80%;
    background-color: var(--bg-card);
}

.vrow {
    border-bottom: 1px solid var(--border-light);
    padding: 14px 16px;
    transition: background-color 0.15s ease;

    &:active {
        background-color: var(--bg-page);
    }
}

.cur {
    background: var(--accent-light);
    border-left: 3px solid var(--accent);
}

.vrow p {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    margin: 0px;
    color: var(--text-primary);
}

.screenshot-progress {
    position: fixed;
    inset: 0;
    z-index: 2000000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    background: rgba(0, 0, 0, 0.35);
}

.screenshot-progress-card {
    width: min(320px, 100%);
    padding: 20px 22px;
    border-radius: var(--radius-card);
    background: var(--bg-card);
    box-shadow: 0 12px 32px rgba(var(--shadow-color-base), 0.18);
}

.screenshot-progress-title {
    color: var(--text-primary);
    font-size: 14px;
    line-height: 1.5;
    text-align: center;
}

.screenshot-progress-track {
    height: 6px;
    margin-top: 14px;
    overflow: hidden;
    border-radius: 999px;
    background: var(--accent-light);
}

.screenshot-progress-bar {
    height: 100%;
    border-radius: 999px;
    background: var(--accent);
    transition: width 0.2s ease;
}

.screenshot-progress-percent {
    margin-top: 8px;
    color: var(--text-secondary);
    font-size: 12px;
    text-align: right;
}
</style>
