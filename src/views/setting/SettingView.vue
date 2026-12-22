<template>
    <van-nav-bar title="设置" />
    <div class="setting">
        <section class="setting-section" aria-labelledby="setting-security-title">
            <h2 id="setting-security-title" class="setting-section-title">安全</h2>
            <van-cell-group inset>
                <van-cell title="开启指纹验证" label="开启后阻止截屏和最近任务预览" size="large">
                    <template #right-icon>
                        <van-switch v-model="switchChecked" @update:model-value="onUpdateValue" />
                    </template>
                </van-cell>
            </van-cell-group>
        </section>
        <section v-if="backupAvailable" class="setting-section"
            aria-labelledby="setting-auto-backup-title">
            <h2 id="setting-auto-backup-title" class="setting-section-title">自动备份</h2>
            <van-cell-group inset>
                <van-cell title="自动备份" :label="autoBackupUsageLabel" :value="autoBackupSummary"
                    is-link @click="openAutoBackupList" />
                <van-cell title="自动备份保留份数" :value="`${autoBackupRetention} 份`" is-link
                    @click="openAutoBackupPolicy('retention')" />
                <van-cell title="自动备份空间上限" :value="formatAutoBackupLimit(autoBackupMaxBytes)"
                    label="超出后自动清理最旧的自动备份" is-link
                    @click="openAutoBackupPolicy('maxBytes')" />
            </van-cell-group>
        </section>
        <section v-if="backupAvailable" class="setting-section"
            aria-labelledby="setting-backup-restore-title">
            <h2 id="setting-backup-restore-title" class="setting-section-title">备份与恢复</h2>
            <van-cell-group inset>
                <van-cell title="立即备份" label="导出 ZIP 备份文件" is-link @click="onManualBackup" />
                <van-cell title="从文件恢复" label="选择 ZIP 备份文件" is-link @click="onRestoreFromFile" />
                <van-cell title="从旧版备份恢复" label="选择旧版应用 ZIP，保留当前设置" is-link
                    @click="restoreFromLegacyFileWithConfirm" />
                <van-cell title="从旧版文件夹恢复" label="自动识别旧版应用数据目录，保留当前设置" is-link
                    @click="restoreFromLegacyFolderWithConfirm" />
            </van-cell-group>
        </section>
        <section class="setting-section" aria-labelledby="setting-note-manage-title">
            <h2 id="setting-note-manage-title" class="setting-section-title">笔记管理</h2>
            <van-cell-group inset>
                <van-cell title="已完成" label="查看已完成笔记并恢复到待完成" is-link
                    @click="openArchive('completed')" />
                <van-cell title="回收站" label="恢复或永久删除已删除笔记" is-link
                    @click="openArchive('trash')" />
            </van-cell-group>
        </section>
        <section v-if="remoteRetryAvailable" class="setting-section"
            aria-labelledby="setting-data-maintenance-title">
            <h2 id="setting-data-maintenance-title" class="setting-section-title">数据维护</h2>
            <van-cell-group inset>
                <van-cell title="重试旧网页图片" label="联网补全旧笔记中的远程图片（仅 HTTPS）" is-link
                    @click="retryLegacyRemoteImages" />
            </van-cell-group>
        </section>
    </div>
    <van-action-sheet v-model:show="showAutoBackupSheet" :actions="autoBackupActions"
        cancel-text="取消" close-on-click-action @select="onSelectAutoBackup" />
    <van-action-sheet v-model:show="showAutoBackupPolicySheet" :actions="autoBackupPolicyActions"
        cancel-text="取消" close-on-click-action @select="onSelectAutoBackupPolicy" />
    <div v-if="operation.visible" class="operation-mask">
        <div class="operation-panel" role="dialog" aria-modal="true" :aria-label="operation.title">
            <div class="operation-title">{{ operation.title }}</div>
            <div class="operation-message">{{ operation.message }}</div>
            <div class="operation-progress"
                :class="{ 'operation-progress--indeterminate': operation.indeterminate }">
                <div class="operation-progress__bar"
                    :style="operation.indeterminate ? undefined : { width: `${operation.percent}%` }"></div>
            </div>
            <div class="operation-footer">
                <span v-if="!operation.indeterminate && operation.percent > 0"
                    class="operation-percent">{{ operation.percent }}%</span>
                <van-button v-if="operation.cancelable" size="small" plain type="primary"
                    @click="cancelActiveOperation">取消</van-button>
            </div>
        </div>
    </div>
</template>
<script>

import { computed, onActivated, onBeforeUnmount, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { closeToast, showConfirmDialog, showLoadingToast } from 'vant';
import { getAppContext, getServices } from '@/app/context.js';
import {
    AUTO_BACKUP_MAX_BYTES,
    AUTO_BACKUP_RETENTION,
    AUTO_BACKUP_RETENTION_OPTIONS,
    AUTO_BACKUP_SIZE_OPTIONS,
    normalizeAutoBackupMaxBytes,
    normalizeAutoBackupRetention,
} from '@/core/backup/backupNaming.js';
import { cancelNativeOperation, getNativeOperationProgress } from '@/app/operationProgress.js';
import { BiometricAvailable } from '@/plugin/fingerprint';
import { SetSecureDisplay } from '@/plugin/secureDisplay.js';
import { Toast } from '@/util/toast';

export default {
    name: 'SettingView',
    setup() {

        const router = useRouter();
        const switchChecked = ref(false)
        const autoBackups = ref([])
        const autoBackupActions = ref([])
        const showAutoBackupSheet = ref(false)
        const autoBackupRetention = ref(AUTO_BACKUP_RETENTION)
        const autoBackupMaxBytes = ref(AUTO_BACKUP_MAX_BYTES)
        const autoBackupPolicyActions = ref([])
        const showAutoBackupPolicySheet = ref(false)
        const autoBackupPolicyKind = ref('retention')
        const autoBackupPolicyBusy = ref(false)
        const backupBusy = ref(false)
        const remoteRetryBusy = ref(false)
        const backupAvailable = Boolean(getAppContext().platform?.backupFiles)
        const remoteRetryAvailable = getAppContext().platform?.kind === 'cordova'
        const operation = reactive({
            visible: false,
            title: '',
            message: '',
            percent: 0,
            indeterminate: true,
            cancelable: false,
            cancelling: false,
        });
        let operationTimer = null;
        let operationPolling = false;
        let operationCancelRequested = false;

        const refreshOperationProgress = async () => {
            if (!operation.visible || operationPolling) return;
            operationPolling = true;
            try {
                const progress = await getNativeOperationProgress();
                if (!operation.visible) return;
                if (progress?.active) {
                    operation.message = operation.cancelling
                        ? '正在取消…'
                        : (progress.label || '正在处理…');
                    operation.indeterminate = !(progress.total > 0);
                    operation.percent = progress.total > 0
                        ? Math.max(0, Math.min(100, Math.floor(
                            (progress.completed / progress.total) * 100,
                        )))
                        : 0;
                    operation.cancelable = Boolean(progress.cancelable)
                        && !operation.cancelling;
                } else {
                    if (!operation.cancelling) operation.message = '正在处理…';
                    operation.indeterminate = true;
                    operation.percent = 0;
                    operation.cancelable = false;
                }
            } finally {
                operationPolling = false;
            }
        };

        const beginOperation = (title) => {
            operation.visible = true;
            operation.title = title;
            operation.message = '正在处理…';
            operation.percent = 0;
            operation.indeterminate = true;
            operation.cancelable = false;
            operation.cancelling = false;
            operationCancelRequested = false;
            if (operationTimer) clearInterval(operationTimer);
            operationTimer = setInterval(refreshOperationProgress, 250);
            refreshOperationProgress();
        };

        const finishOperation = () => {
            operation.visible = false;
            operation.cancelable = false;
            operation.cancelling = false;
            if (operationTimer) {
                clearInterval(operationTimer);
                operationTimer = null;
            }
        };

        const cancelActiveOperation = async () => {
            if (!operation.cancelable || operation.cancelling) return;
            operation.cancelling = true;
            operationCancelRequested = true;
            operation.cancelable = false;
            operation.message = '正在取消…';
            await cancelNativeOperation().catch(() => {});
        };

        onBeforeUnmount(() => {
            if (operationTimer) clearInterval(operationTimer);
        });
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
        const formatSize = (bytes) => {
            const value = Number(bytes) || 0;
            if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(1)} GB`;
            if (value >= 1024 ** 2) return `${Math.max(1, Math.round(value / 1024 ** 2))} MB`;
            if (value >= 1024) return `${Math.ceil(value / 1024)} KB`;
            return `${value} B`;
        };
        const formatAutoBackupLimit = (bytes) => (
            Number(bytes) > 0 ? `${Math.round(Number(bytes) / 1024 ** 3)} GB` : '不限'
        );
        const autoBackupUsageLabel = computed(() => {
            if (!autoBackups.value.length) return '';
            const total = autoBackups.value.reduce(
                (sum, item) => sum + (Number(item.size) || 0),
                0,
            );
            return `当前占用 ${formatSize(total)} · ${autoBackups.value.length} 份`;
        });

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
                message: newValue
                    ? '是否开启指纹验证？开启后将阻止截屏和最近任务预览。'
                    : '是否关闭指纹验证？',
            }).then(async () => {
                try {
                    await getServices().settings.setBoolean('openFingerprint', newValue);
                    try {
                        await SetSecureDisplay(newValue);
                    } catch (error) {
                        await getServices().settings
                            .setBoolean('openFingerprint', !newValue)
                            .catch(() => {});
                        throw error;
                    }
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
            loadBackupPolicy();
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

        const loadBackupPolicy = async () => {
            if (!backupAvailable) return;
            try {
                const settings = getServices().settings;
                autoBackupRetention.value = normalizeAutoBackupRetention(
                    await settings.get('autoBackupRetention', AUTO_BACKUP_RETENTION),
                );
                autoBackupMaxBytes.value = normalizeAutoBackupMaxBytes(
                    await settings.get('autoBackupMaxBytes', AUTO_BACKUP_MAX_BYTES),
                );
            } catch (error) {
                console.warn('读取自动备份策略失败', error);
            }
        };

        const openAutoBackupPolicy = (kind) => {
            autoBackupPolicyKind.value = kind;
            autoBackupPolicyActions.value = kind === 'retention'
                ? AUTO_BACKUP_RETENTION_OPTIONS.map((value) => ({ name: `${value} 份` }))
                : AUTO_BACKUP_SIZE_OPTIONS.map((value) => ({
                    name: value > 0 ? formatAutoBackupLimit(value) : '不限',
                }));
            showAutoBackupPolicySheet.value = true;
        };

        const onSelectAutoBackupPolicy = async (_action, index) => {
            if (autoBackupPolicyBusy.value) return;
            const kind = autoBackupPolicyKind.value;
            const value = kind === 'retention'
                ? AUTO_BACKUP_RETENTION_OPTIONS[index]
                : AUTO_BACKUP_SIZE_OPTIONS[index];
            if (value == null) return;
            autoBackupPolicyBusy.value = true;
            try {
                const settings = getServices().settings;
                await settings.set(
                    kind === 'retention' ? 'autoBackupRetention' : 'autoBackupMaxBytes',
                    String(value),
                );
                if (kind === 'retention') autoBackupRetention.value = value;
                else autoBackupMaxBytes.value = value;
                const { pruneAutoBackups } = await import('@/app/backupManager.js');
                const result = await pruneAutoBackups();
                await loadAutoBackups();
                if (result.pruned > 0) {
                    Toast.success(`已清理 ${result.pruned} 份较旧的自动备份`);
                } else {
                    Toast.success('自动备份策略已保存');
                }
            } catch (error) {
                Toast.fail(`保存自动备份策略失败：${error?.message || error}`);
                await loadBackupPolicy();
            } finally {
                autoBackupPolicyBusy.value = false;
            }
        };

        const openAutoBackupList = async () => {
            await loadAutoBackups();
            if (!autoBackups.value.length) {
                Toast('暂无自动备份');
                return;
            }
            autoBackupActions.value = autoBackups.value.map((item) => ({
                name: `${formatTimestamp(item.createdAt)} · ${formatSize(item.size)}`,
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
            beginOperation('正在恢复备份');
            try {
                const { restoreManualBackup } = await import('@/app/backupManager.js');
                const result = await restoreManualBackup();
                if (result.cancelled) return;
                reloadAfterRestore();
            } catch (error) {
                if (operationCancelRequested) {
                    Toast('已取消');
                } else {
                    Toast.fail(`恢复失败：${error?.message || error}`);
                }
            } finally {
                finishOperation();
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
            beginOperation(source === 'folder' ? '正在导入旧版文件夹' : '正在导入旧版备份');
            try {
                const module = await import('@/app/legacyBackupImport.js');
                const result = source === 'folder'
                    ? await module.restoreLegacyFolder()
                    : await module.restoreLegacyBackup();
                if (result.cancelled) return;
                Toast.success(`已导入 ${result.noteCount} 条笔记，正在转换旧内容…`);
                setTimeout(() => window.location.reload(), 600);
            } catch (error) {
                if (operationCancelRequested) {
                    Toast('已取消');
                } else {
                    Toast.fail(`导入${sourceLabel}失败：${error?.message || error}`);
                }
            } finally {
                finishOperation();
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
            beginOperation('正在恢复自动备份');
            try {
                const { restoreAutoBackup } = await import('@/app/backupManager.js');
                await restoreAutoBackup(item.name);
                reloadAfterRestore();
            } catch (error) {
                if (operationCancelRequested) {
                    Toast('已取消');
                } else {
                    Toast.fail(`恢复失败：${error?.message || error}`);
                }
            } finally {
                finishOperation();
                backupBusy.value = false;
            }
        };

        const onManualBackup = async () => {
            if (backupBusy.value) return;
            backupBusy.value = true;
            beginOperation('正在生成备份');
            try {
                const { exportManualBackup } = await import('@/app/backupManager.js');
                const result = await exportManualBackup();
                if (result.cleanupFailed) {
                    Toast.fail('备份已取消，但未完成的备份文件可能未删除，请检查保存位置');
                } else if (!result.cancelled) {
                    Toast.success('备份文件已保存');
                }
            } catch (error) {
                if (operationCancelRequested) {
                    Toast('已取消');
                } else {
                    Toast.fail(`备份失败：${error?.message || error}`);
                }
            } finally {
                finishOperation();
                backupBusy.value = false;
            }
        };

        return {
            switchChecked,
            onUpdateValue,
            backupAvailable,
            autoBackupSummary,
            autoBackupUsageLabel,
            autoBackupRetention,
            autoBackupMaxBytes,
            formatAutoBackupLimit,
            autoBackupActions,
            showAutoBackupSheet,
            autoBackupPolicyActions,
            showAutoBackupPolicySheet,
            openAutoBackupPolicy,
            onSelectAutoBackupPolicy,
            openAutoBackupList,
            onRestoreFromFile,
            restoreFromLegacyFileWithConfirm,
            restoreFromLegacyFolderWithConfirm,
            onSelectAutoBackup,
            onManualBackup,
            openArchive,
            remoteRetryAvailable,
            retryLegacyRemoteImages,
            operation,
            cancelActiveOperation,
        };
    }
}
</script>
<style lang="less">
.setting {
    min-height: 100vh;
    background-color: var(--bg-page);
    text-align: left;
    padding: 16px 0 88px;
}

.setting-section + .setting-section {
    margin-top: 22px;
}

.setting-section-title {
    margin: 0 32px 8px;
    color: var(--text-secondary);
    font-size: 13px;
    font-weight: 600;
    line-height: 1.4;
    letter-spacing: 0.02em;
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

.operation-mask {
    position: fixed;
    inset: 0;
    z-index: 5000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    background: rgba(0, 0, 0, 0.45);
}

.operation-panel {
    width: min(88vw, 360px);
    padding: 20px;
    border-radius: 16px;
    background: var(--bg-card, #fffdf9);
    color: var(--text-primary, #4a4036);
    text-align: center;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.22);
}

.operation-title {
    font-size: 17px;
    font-weight: 600;
}

.operation-message {
    margin-top: 8px;
    min-height: 20px;
    font-size: 13px;
    color: var(--text-secondary, #9b8e7e);
}

.operation-progress {
    position: relative;
    height: 6px;
    margin-top: 16px;
    overflow: hidden;
    border-radius: 999px;
    background: var(--border-light, #f0ece4);
}

.operation-progress__bar {
    height: 100%;
    border-radius: inherit;
    background: var(--accent-dark, #6b7e6b);
    transition: width 0.2s ease;
}

.operation-progress--indeterminate .operation-progress__bar {
    width: 35%;
    animation: operation-indeterminate 1.1s ease-in-out infinite;
}

.operation-footer {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    min-height: 28px;
    margin-top: 12px;
}

.operation-percent {
    font-size: 12px;
    color: var(--text-secondary, #9b8e7e);
}

@keyframes operation-indeterminate {
    from {
        transform: translateX(-130%);
    }

    to {
        transform: translateX(320%);
    }
}
</style>
