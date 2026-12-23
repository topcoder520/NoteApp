<template>
    <van-nav-bar title="日历闹钟" left-text="返回" left-arrow @click-left="onClickLeft" />
    <div class="calendar-alarm-page">
        <div class="alarm-hint">
            <van-icon name="bell" size="20" />
            <p>
                开启“同步到系统日历”后，即使从最近任务划掉 NoteApp，也会由系统日历提醒。
                未同步的闹钟请按 Home 或返回键离开，不要强行停止应用；有闹钟时会出现“日历闹钟”常驻通知。
            </p>
        </div>
        <div v-if="!supported" class="alarm-unsupported">当前环境不支持日历闹钟。</div>
        <template v-else>
            <div v-if="statusWarning" class="alarm-warning">{{ statusWarning }}</div>
            <section class="alarm-card" aria-labelledby="alarm-form-title">
                <h2 id="alarm-form-title" class="alarm-card-title">新建闹钟</h2>
                <label class="alarm-field">
                    <span class="alarm-label">提醒内容</span>
                    <input v-model="content" class="alarm-input" type="text" maxlength="60"
                        placeholder="日历提醒" />
                </label>
                <div class="alarm-date-time">
                    <label class="alarm-field">
                        <span class="alarm-label">日期</span>
                        <input v-model="date" class="alarm-input" type="date" :min="today" />
                    </label>
                    <label class="alarm-field">
                        <span class="alarm-label">时间</span>
                        <input v-model="time" class="alarm-input" type="time" />
                    </label>
                </div>
                <div class="alarm-sync-row">
                    <div class="alarm-sync-copy">
                        <span class="alarm-sync-title">同步到系统日历</span>
                        <span class="alarm-sync-desc">划掉 NoteApp 后仍由系统日历提醒</span>
                    </div>
                    <van-switch v-model="syncCalendar" :loading="calendarLoading" size="22px"
                        @update:model-value="onSyncToggle" />
                </div>
                <p v-if="calendarMessage" class="alarm-calendar-message">{{ calendarMessage }}</p>
                <label v-if="syncCalendar && calendars.length" class="alarm-field">
                    <span class="alarm-label">写入日历</span>
                    <select v-model="calendarId" class="alarm-input">
                        <option v-for="calendar in calendars" :key="calendar.id" :value="calendar.id">
                            {{ calendar.displayName }}
                        </option>
                    </select>
                </label>
                <p v-if="syncCalendar && calendars.length" class="alarm-calendar-tip">
                    需要允许系统日历的通知权限。
                    <button type="button" class="alarm-calendar-settings" @click="openCalendarSettings">
                        打开日历通知设置
                    </button>
                </p>
                <van-button type="primary" round block :loading="saving" @click="createAlarm">
                    设置闹钟
                </van-button>
            </section>

            <section class="alarm-list-section" aria-labelledby="alarm-list-title">
                <div class="alarm-list-heading">
                    <h2 id="alarm-list-title">已设置的闹钟</h2>
                    <span>{{ alarms.length }}</span>
                </div>
                <div v-if="alarms.length === 0" class="alarm-empty">还没有设置闹钟</div>
                <div v-else class="alarm-list">
                    <article v-for="alarm in alarms" :key="alarm.id" class="alarm-item">
                        <div class="alarm-time">
                            <strong>{{ formatAlarmTime(alarm.triggerAt) }}</strong>
                            <span>{{ formatAlarmDate(alarm.triggerAt) }}</span>
                        </div>
                        <div class="alarm-body">
                            <p>{{ alarm.content }}</p>
                            <span>{{ alarm.calendarEventId > 0 ? '系统日历提醒' : '到点通知' }}</span>
                        </div>
                        <button type="button" class="alarm-cancel" @click="removeAlarm(alarm)">
                            取消
                        </button>
                    </article>
                </div>
            </section>
        </template>
    </div>
</template>

<script setup>
import { computed, onActivated, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { showConfirmDialog } from 'vant';
import { Toast } from '@/util/toast';
import {
    calendarAlarmSupported,
    cancelCalendarAlarm,
    getCalendarAlarmStatus,
    getCalendarReminderCalendars,
    listCalendarAlarms,
    openCalendarNotificationSettings as openCalendarNotificationSettingsNative,
    setCalendarAlarm,
} from '@/plugin/calendarAlarm.js';
import {
    formatAlarmDate,
    formatAlarmTime,
    nextAlarmDefaults,
    toDateInputValue,
    validateCalendarAlarm,
} from '@/app/calendarAlarm.js';

const route = useRoute();
const router = useRouter();
const supported = calendarAlarmSupported();
const defaults = nextAlarmDefaults();
const today = toDateInputValue();
const date = ref(defaults.date);
const time = ref(defaults.time);
const content = ref('');
const alarms = ref([]);
const status = ref({ notificationsGranted: true, exactAlarmAllowed: true });
const saving = ref(false);
const syncCalendar = ref(true);
const calendars = ref([]);
const calendarId = ref(null);
const calendarLoading = ref(false);
const calendarMessage = ref('');

const queryDate = String(route.query.date || '');
if (/^\d{4}-\d{2}-\d{2}$/.test(queryDate) && queryDate >= today) {
    date.value = queryDate;
}

const statusWarning = computed(() => {
    if (status.value?.notificationsGranted === false) {
        return '系统通知权限未开启：请到系统设置中允许 NoteApp 通知，否则到点不会弹出提醒。';
    }
    if (status.value?.exactAlarmAllowed === false) {
        return '系统未允许精确闹钟，提醒时间可能略有延迟。';
    }
    return '';
});

function onClickLeft() {
    router.back();
}

async function loadAlarms() {
    if (!supported) return;
    try {
        const list = await listCalendarAlarms();
        const now = Date.now();
        alarms.value = (Array.isArray(list) ? list : [])
            .map((alarm) => ({
                ...alarm,
                triggerAt: Number(alarm.triggerAt),
                calendarEventId: Number(alarm.calendarEventId || 0),
            }))
            .filter((alarm) => Number.isFinite(alarm.triggerAt) && alarm.triggerAt > now)
            .sort((left, right) => left.triggerAt - right.triggerAt);
    } catch (error) {
        console.warn('读取日历闹钟失败', error);
        Toast.fail(`读取闹钟失败：${error?.message || error}`);
    }
}

async function loadStatus() {
    if (!supported) return;
    try {
        status.value = await getCalendarAlarmStatus();
    } catch (error) {
        console.warn('读取日历闹钟状态失败', error);
    }
}

async function loadCalendarChoices({ quiet = false } = {}) {
    if (!supported || calendarLoading.value) return;
    calendarLoading.value = true;
    try {
        const list = await getCalendarReminderCalendars();
        calendars.value = (Array.isArray(list) ? list : [])
            .map((calendar) => ({ ...calendar, id: Number(calendar.id) }))
            .filter((calendar) => Number.isFinite(calendar.id));
        if (!calendars.value.length) {
            calendarId.value = null;
            syncCalendar.value = false;
            calendarMessage.value = '没有找到可写入的系统日历，仍可使用 NoteApp 提醒。';
            return;
        }
        if (!calendars.value.some((calendar) => calendar.id === Number(calendarId.value))) {
            calendarId.value = calendars.value[0].id;
        }
        calendarMessage.value = '';
    } catch (error) {
        calendars.value = [];
        calendarId.value = null;
        syncCalendar.value = false;
        const denied = String(error?.message || '').includes('CALENDAR_PERMISSION');
        calendarMessage.value = denied
            ? '未授权日历权限，当前仅使用 NoteApp 提醒。重新开启开关可再次请求授权。'
            : '读取系统日历失败，当前仅使用 NoteApp 提醒。';
        if (!quiet) Toast.fail(calendarMessage.value);
        console.warn('读取系统日历失败', error);
    } finally {
        calendarLoading.value = false;
    }
}

function onSyncToggle(enabled) {
    if (enabled && calendars.value.length === 0) void loadCalendarChoices();
}

async function openCalendarSettings() {
    try {
        await openCalendarNotificationSettingsNative();
    } catch (error) {
        Toast.fail(`无法打开日历通知设置：${error?.message || error}`);
    }
}

let refreshTimer = null;

function refreshAlarmPage() {
    if (!supported || document.visibilityState === 'hidden') return;
    void loadAlarms();
    void loadStatus();
}

function onVisibilityChange() {
    if (document.visibilityState === 'visible') refreshAlarmPage();
}

onMounted(async () => {
    if (!supported) return;
    document.addEventListener('resume', refreshAlarmPage);
    document.addEventListener('visibilitychange', onVisibilityChange);
    refreshTimer = setInterval(() => {
        if (document.visibilityState === 'visible') void loadAlarms();
    }, 30000);
    if (syncCalendar.value) void loadCalendarChoices({ quiet: true });
    await Promise.all([loadAlarms(), loadStatus()]);
});

onActivated(() => {
    refreshAlarmPage();
});

onBeforeUnmount(() => {
    if (refreshTimer) clearInterval(refreshTimer);
    refreshTimer = null;
    document.removeEventListener('resume', refreshAlarmPage);
    document.removeEventListener('visibilitychange', onVisibilityChange);
});

async function createAlarm() {
    if (!supported || saving.value) return;
    const validated = validateCalendarAlarm({
        date: date.value,
        time: time.value,
        content: content.value,
    });
    if (!validated.ok) {
        Toast.fail(validated.error);
        return;
    }
    if (syncCalendar.value && !calendarId.value) {
        Toast.fail(calendarLoading.value
            ? '正在读取系统日历，请稍后再试'
            : '系统日历不可用，请关闭“同步到系统日历”后重试');
        return;
    }
    saving.value = true;
    try {
        const options = {
            content: validated.content,
            triggerAt: validated.triggerAt,
        };
        if (syncCalendar.value) options.calendarId = Number(calendarId.value);
        const result = await setCalendarAlarm(options);
        if (result?.calendarEventId > 0) {
            Toast.success('闹钟已设置，并写入系统日历');
        } else {
            Toast.success(result?.exact === false ? '闹钟已设置（系统可能延迟提醒）' : '闹钟已设置');
        }
        content.value = '';
        const next = nextAlarmDefaults();
        date.value = next.date;
        time.value = next.time;
        await loadAlarms();
        await loadStatus();
    } catch (error) {
        if (String(error?.message || '').includes('CALENDAR_PERMISSION')) {
            syncCalendar.value = false;
            calendarMessage.value = '日历权限不可用，未设置闹钟。请重新开启同步并授权。';
            Toast.fail('日历权限不可用，未设置闹钟');
        } else {
            Toast.fail(`设置失败：${error?.message || error}`);
        }
    } finally {
        saving.value = false;
    }
}

async function removeAlarm(alarm) {
    const calendarNote = alarm.calendarEventId > 0
        ? '\n取消后会同时删除系统日历中的提醒。'
        : '';
    try {
        await showConfirmDialog({
            title: '取消这个闹钟？',
            message: `${formatAlarmDate(alarm.triggerAt)} ${formatAlarmTime(alarm.triggerAt)}\n${alarm.content}${calendarNote}`,
            confirmButtonText: '取消闹钟',
            cancelButtonText: '保留',
        });
    } catch {
        return;
    }
    try {
        const result = await cancelCalendarAlarm(alarm.id);
        if (result?.cancelled) {
            if (result.calendarDeleted === false) {
                Toast.fail('NoteApp 闹钟已取消，但系统日历提醒未能删除，请到日历中手动删除');
            } else {
                Toast.success('闹钟已取消');
            }
        } else {
            Toast('闹钟已不存在');
        }
        await loadAlarms();
    } catch (error) {
        Toast.fail(`取消失败：${error?.message || error}`);
    }
}
</script>

<style lang="less">
.calendar-alarm-page {
    min-height: calc(100vh - 46px);
    box-sizing: border-box;
    padding: 16px 16px 32px;
    background: var(--bg-page);
    text-align: left;
}

.alarm-hint {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    margin-bottom: 14px;
    padding: 12px 14px;
    border-radius: var(--radius-input, 12px);
    background: var(--accent-light);
    color: var(--accent-dark);
    font-size: 12px;
    line-height: 1.55;

    p {
        margin: 0;
    }
}

.alarm-unsupported,
.alarm-empty {
    padding: 24px 0;
    color: var(--text-muted);
    font-size: 13px;
    text-align: center;
}

.alarm-warning {
    margin-bottom: 14px;
    padding: 10px 12px;
    border: 1px solid var(--danger);
    border-radius: var(--radius-input, 12px);
    color: var(--danger);
    font-size: 12px;
    line-height: 1.55;
}

.alarm-card {
    padding: 16px;
    border: 1px solid var(--border-light);
    border-radius: 16px;
    background: var(--bg-card);
    box-shadow: 0 2px 12px rgba(var(--shadow-color-base), 0.04);
}

.alarm-card-title,
.alarm-list-heading h2 {
    margin: 0;
    color: var(--text-primary);
    font-size: 15px;
    font-weight: 600;
}

.alarm-card-title {
    margin-bottom: 12px;
}

.alarm-field {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
    margin-bottom: 12px;
}

.alarm-label {
    color: var(--text-secondary);
    font-size: 12px;
}

.alarm-input {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    height: 42px;
    padding: 0 11px;
    border: 1px solid var(--border-input);
    border-radius: var(--radius-input, 10px);
    outline: none;
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 14px;
    color-scheme: light;

    &:focus {
        border-color: var(--accent);
    }
}

.alarm-date-time {
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
    gap: 10px;
}

.alarm-sync-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;
    padding: 10px 12px;
    border-radius: var(--radius-input, 12px);
    background: var(--accent-light);
}

.alarm-sync-copy {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
}

.alarm-sync-title {
    color: var(--text-primary);
    font-size: 13px;
    font-weight: 500;
}

.alarm-sync-desc {
    color: var(--text-secondary);
    font-size: 11px;
    line-height: 1.4;
}

.alarm-calendar-message {
    margin: -4px 0 12px;
    color: var(--text-secondary);
    font-size: 11px;
    line-height: 1.5;
}

.alarm-calendar-tip {
    margin: -4px 0 12px;
    color: var(--text-secondary);
    font-size: 11px;
    line-height: 1.6;
}

.alarm-calendar-settings {
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--accent-dark);
    font-size: 11px;
    text-decoration: underline;
    cursor: pointer;
}

.alarm-list-section {
    margin-top: 22px;
}

.alarm-list-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 0 4px 8px;

    span {
        color: var(--text-muted);
        font-size: 12px;
    }
}

.alarm-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.alarm-item {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 14px;
    border: 1px solid var(--border-light);
    border-radius: var(--radius-input, 12px);
    background: var(--bg-card);
}

.alarm-time {
    display: flex;
    flex: 0 0 auto;
    flex-direction: column;
    align-items: flex-start;
    min-width: 78px;

    strong {
        color: var(--accent-dark);
        font-size: 22px;
        font-weight: 600;
        line-height: 1.2;
        font-variant-numeric: tabular-nums;
    }

    span {
        margin-top: 3px;
        color: var(--text-muted);
        font-size: 10px;
        white-space: nowrap;
    }
}

.alarm-body {
    flex: 1 1 auto;
    min-width: 0;

    p {
        margin: 0;
        overflow: hidden;
        color: var(--text-primary);
        font-size: 14px;
        line-height: 1.45;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    span {
        display: block;
        margin-top: 3px;
        color: var(--text-muted);
        font-size: 11px;
    }
}

.alarm-cancel {
    flex: 0 0 auto;
    min-width: 42px;
    height: 32px;
    padding: 0 8px;
    border: 1px solid var(--border-input);
    border-radius: 16px;
    background: transparent;
    color: var(--text-secondary);
    font-size: 12px;
    cursor: pointer;

    &:active {
        background: var(--accent-light);
        color: var(--accent-dark);
    }
}
</style>
