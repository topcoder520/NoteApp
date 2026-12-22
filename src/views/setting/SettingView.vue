<template>
    <van-nav-bar title="设置" />
    <div class="setting">
        <van-cell-group inset>
            <van-cell title="开启指纹验证" size="large">
                <template #right-icon>
                    <van-switch v-model="switchChecked" @update:model-value="onUpdateValue" />
                </template>
            </van-cell>
        </van-cell-group>
        <van-cell-group v-if="backupAvailable" inset class="backup-group">
            <van-cell title="自动备份" :value="autoBackupSummary" is-link @click="openAutoBackupList" />
            <van-cell title="立即备份" label="导出 ZIP 备份文件" is-link @click="onManualBackup" />
            <van-cell title="从文件恢复" label="选择 ZIP 备份文件" is-link @click="onRestoreFromFile" />
            <van-cell title="从旧版备份恢复" label="选择旧版应用 ZIP，保留当前设置" is-link
                @click="restoreFromLegacyFileWithConfirm" />
            <van-cell title="从旧版文件夹恢复" label="自动识别旧版应用数据目录，保留当前设置" is-link
                @click="restoreFromLegacyFolderWithConfirm" />
        </van-cell-group>
        <van-cell-group v-if="remoteRetryAvailable" inset class="repair-group">
            <van-cell title="重试旧网页图片" label="联网补全旧笔记中的远程图片（仅 HTTPS）" is-link
                @click="retryLegacyRemoteImages" />
        </van-cell-group>
        <van-cell-group inset class="manage-group">
            <van-cell title="已完成" label="查看已完成笔记并恢复到待完成" is-link
                @click="openArchive('completed')" />
            <van-cell title="回收站" label="恢复或永久删除已删除笔记" is-link
                @click="openArchive('trash')" />
        </van-cell-group>
    </div>
    <van-action-sheet v-model:show="showAutoBackupSheet" :actions="autoBackupActions"
        cancel-text="取消" close-on-click-action @select="onSelectAutoBackup" />
</template>
<script>

import { computed, onActivated, ref } from 'vue';
import { useRouter } from 'vue-router';
import { closeToast, showConfirmDialog, showLoadingToast } from 'vant';
import { getAppContext, getServices } from '@/app/context.js';
import { BiometricAvailable } from '@/plugin/fingerprint';
import { Toast } from '@/util/toast';

export default {
    name: 'SettingView',
    setup() {

        const router = useRouter();
        const switchChecked = ref(false)
        const autoBackups = ref([])
        const autoBackupActions = ref([])
        const showAutoBackupSheet = ref(false)
        const backupBusy = ref(false)
        const remoteRetryBusy = ref(false)
        const backupAvailable = Boolean(getAppContext().platform?.backupFiles)
        const remoteRetryAvailable = getAppContext().platform?.kind === 'cordova'
        const openArchive = (tab) => {
            router.push({ path: '/Archive', query: { tab } });
        };
        const formatTimestamp = (timestamp) => {
            const date = new Date(timestamp);
            const pad = (value) => String(value).padStart(2, '0');
            return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} `
                + `${pad(date.getHours())}:${pad(date.getMinutes())}`;
        };
        const autoBackupSummary = computed(() => {
            const latest = autoBackups.value[0];
            return latest ? formatTimestamp(latest.createdAt) : '暂无';
        })

        const onUpdateValue = async (newValue) => {
            console.log('newValue',newValue);
            if (newValue) {
                try {
                    const availability = await BiometricAvailable({ allowDeviceCredential: true });
                    if (!availability?.available) {
                        switchChecked.value = false;
                        Toast.fail('当前设备没有可用的生物识别或锁屏验证');
                        return;
                    }
                } catch (error) {
                    switchChecked.value = false;
                    Toast.fail(`无法检查生物识别：${error?.msg || error?.message || error}`);
                    return;
                }
            }
            showConfirmDialog({
                title: '提醒',
                message: newValue?'是否开启指纹验证？':'是否关闭指纹验证？',
            }).then(async () => {
                try {
                    await getServices().settings.setBoolean('openFingerprint', newValue);
                    switchChecked.value = newValue;
                } catch (error) {
                    switchChecked.value = !newValue;
                    Toast.fail(`保存设置失败：${error?.message || error}`);
                }
            }).catch(()=>{
                switchChecked.value = !newValue;
            });
        };

        onActivated(()=>{
            getFingerprintSetting();
            loadAutoBackups();
        });

        const getFingerprintSetting = async ()=>{
            try {
                switchChecked.value = await getServices().settings.getBoolean('openFingerprint', false);
            } catch (error) {
                Toast.fail(`读取设置失败：${error?.message || error}`);
            }
        }

        const loadAutoBackups = async () => {
            if (!backupAvailable) return;
            try {
                const { listAutoBackups } = await import('@/app/backupManager.js');
                autoBackups.value = await listAutoBackups();
            } catch (error) {
                console.warn('读取自动备份列表失败', error);
                autoBackups.value = [];
            }
        };

        const openAutoBackupList = async () => {
            await loadAutoBackups();
            if (!autoBackups.value.length) {
                Toast('暂无自动备份');
                return;
            }
            autoBackupActions.value = autoBackups.value.map((item) => ({
                name: formatTimestamp(item.createdAt),
            }));
            showAutoBackupSheet.value = true;
        };

        const confirmRestore = async (message) => {
            try {
                await showConfirmDialog({
                    title: '确认恢复',
                    message,
                });
                return true;
            } catch {
                return false;
            }
        };

        const confirmRemoteRetry = async () => {
            try {
                await showConfirmDialog({
                    title: '重试旧网页图片',
                    message: '将联网下载旧笔记中的远程图片，仅使用 HTTPS，可能消耗网络流量。是否继续？',
                });
                return true;
            } catch {
                return false;
            }
        };

        const retryLegacyRemoteImages = async () => {
            if (remoteRetryBusy.value) return;
            const confirmed = await confirmRemoteRetry();
            if (!confirmed) return;
            remoteRetryBusy.value = true;
            showLoadingToast({ message: '正在重试旧网页图片…', forbidClick: false, duration: 0 });
            try {
                const { retryLegacyRemoteImages: runRemoteRetry } = await import('@/app/legacyRemoteImageRepair.js');
                const result = await runRemoteRetry();
                closeToast();
                if (result.imported > 0) {
                    Toast.success(`已补全 ${result.imported} 张旧图片`);
                } else if (result.failed > 0) {
                    Toast(`没有补全图片，${result.failed} 张失败`);
                } else {
                    Toast('没有可补全的旧网页图片');
                }
            } catch (error) {
                closeToast();
                Toast.fail(`重试失败：${error?.message || error}`);
            } finally {
                remoteRetryBusy.value = false;
            }
        };

        const reloadAfterRestore = () => {
            Toast.success('恢复完成，正在重新加载…');
            setTimeout(() => window.location.reload(), 600);
        };

        const restoreFromFileWithConfirm = async () => {
            const confirmed = await confirmRestore('恢复备份会替换当前全部笔记、附件和设置，是否继续？');
            if (!confirmed || backupBusy.value) return;
            backupBusy.value = true;
            showLoadingToast({ message: '正在恢复备份…', forbidClick: true, duration: 0 });
            try {
                const { restoreManualBackup } = await import('@/app/backupManager.js');
                const result = await restoreManualBackup();
                closeToast();
                if (result.cancelled) return;
                reloadAfterRestore();
            } catch (error) {
                closeToast();
                Toast.fail(`恢复失败：${error?.message || error}`);
            } finally {
                backupBusy.value = false;
            }
        };

        const onRestoreFromFile = () => {
            restoreFromFileWithConfirm();
        };

        const restoreLegacyWithConfirm = async (source) => {
            const sourceLabel = source === 'folder' ? '旧版文件夹' : '旧版备份';
            const confirmed = await confirmRestore(
                `导入${sourceLabel}会替换当前全部笔记和附件，但会保留应用设置。旧笔记会在重新加载后转换，是否继续？`,
            );
            if (!confirmed || backupBusy.value) return;
            backupBusy.value = true;
            showLoadingToast({
                message: source === 'folder' ? '正在读取旧版文件夹…' : '正在读取旧版备份…',
                forbidClick: true,
                duration: 0,
            });
            try {
                const module = await import('@/app/legacyBackupImport.js');
                const result = source === 'folder'
                    ? await module.restoreLegacyFolder()
                    : await module.restoreLegacyBackup();
                closeToast();
                if (result.cancelled) return;
                Toast.success(`已导入 ${result.noteCount} 条笔记，正在转换旧内容…`);
                setTimeout(() => window.location.reload(), 600);
            } catch (error) {
                closeToast();
                Toast.fail(`导入${sourceLabel}失败：${error?.message || error}`);
            } finally {
                backupBusy.value = false;
            }
        };

        const restoreFromLegacyFileWithConfirm = () => restoreLegacyWithConfirm('zip');
        const restoreFromLegacyFolderWithConfirm = () => restoreLegacyWithConfirm('folder');

        const onSelectAutoBackup = async (_action, index) => {
            const item = autoBackups.value[index];
            if (!item) return;
            const confirmed = await confirmRestore('恢复自动备份会替换当前全部笔记、附件和设置，是否继续？');
            if (!confirmed || backupBusy.value) return;
            backupBusy.value = true;
            showLoadingToast({ message: '正在恢复备份…', forbidClick: true, duration: 0 });
            try {
                const { restoreAutoBackup } = await import('@/app/backupManager.js');
                await restoreAutoBackup(item.name);
                closeToast();
                reloadAfterRestore();
            } catch (error) {
                closeToast();
                Toast.fail(`恢复失败：${error?.message || error}`);
            } finally {
                backupBusy.value = false;
            }
        };

        const onManualBackup = async () => {
            if (backupBusy.value) return;
            backupBusy.value = true;
            showLoadingToast({ message: '正在生成备份…', forbidClick: true, duration: 0 });
            try {
                const { exportManualBackup } = await import('@/app/backupManager.js');
                const result = await exportManualBackup();
                closeToast();
                if (!result.cancelled) Toast.success('备份文件已保存');
            } catch (error) {
                closeToast();
                Toast.fail(`备份失败：${error?.message || error}`);
            } finally {
                backupBusy.value = false;
            }
        };

        return {
            switchChecked,
            onUpdateValue,
            backupAvailable,
            autoBackupSummary,
            autoBackupActions,
            showAutoBackupSheet,
            openAutoBackupList,
            onRestoreFromFile,
            restoreFromLegacyFileWithConfirm,
            restoreFromLegacyFolderWithConfirm,
            onSelectAutoBackup,
            onManualBackup,
            openArchive,
            remoteRetryAvailable,
            retryLegacyRemoteImages,
        };
    }
}
</script>
<style lang="less">
.setting {
    min-height: 100vh;
    background-color: var(--bg-page);
    text-align: left;
    padding: 16px 0;
}

.backup-group {
    margin-top: 16px;
}

.manage-group {
    margin-top: 16px;
}

.repair-group {
    margin-top: 16px;
}

.van-cell-group--inset {
    margin: 0 16px;
    border-radius: var(--radius-card);
    overflow: hidden;
}

.van-cell--large {
    padding: 16px;
}

.van-switch {
    transition: all 0.2s ease;
}
</style>
