<template>
  <!-- 路由出口 -->
  <!-- 路由匹配到的组件将渲染在这里 -->
  <router-view v-slot="{ Component }">
    <keep-alive>
      <component :is="Component" />
    </keep-alive>
  </router-view>
  <router-view name="NewNote">
  </router-view>
  <van-tabbar route v-show="showTabBar">
    <van-tabbar-item icon="notes-o" to="/">笔记</van-tabbar-item>
    <van-tabbar-item icon="apps-o" to="/Category">归类</van-tabbar-item>
    <van-tabbar-item icon="calendar-o" to="/Calendar">日历</van-tabbar-item>
    <van-tabbar-item icon="setting-o" to="/Setting">设置</van-tabbar-item>
  </van-tabbar>
  <div v-if="startupChecking" class="app-lock-screen app-lock-boot">
    加载中…
  </div>
  <div v-else-if="appLocked" class="app-lock-screen" role="dialog" aria-modal="true"
    aria-label="应用已锁定">
    <div class="app-lock-card">
      <van-icon name="lock" size="34" />
      <h2 class="app-lock-title">应用已锁定</h2>
      <p class="app-lock-message">
        {{ lockBusy ? '正在验证身份…' : (lockError || '请验证身份后继续使用') }}
      </p>
      <div class="app-lock-actions">
        <van-button type="primary" block :loading="lockBusy" :disabled="lockBusy"
          @click="retryUnlock">验证身份</van-button>
        <van-button block plain class="app-lock-exit" @click="exitApp">退出应用</van-button>
      </div>
    </div>
  </div>
</template>
<script>
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router';
import { FingerprintVerification } from '@/plugin/fingerprint';
import { getAppContext } from '@/app/context.js';
import { scheduleLegacyContentMigrationIfNeeded } from '@/app/legacyContentMigrationScheduler.js';
import { scheduleLegacyPlaceholderRepairIfNeeded } from '@/app/legacyPlaceholderRepairScheduler.js';
import { APP_LOCK_GRACE_MS, appLockErrorMessage, isRelockRequired } from '@/app/appLockPolicy.js';

export default {
  setup() {
    const router = useRouter();
    const route = useRoute();
    const platform = getAppContext().platform;
    const active = ref(0);
    const appLocked = ref(false);
    const lockBusy = ref(false);
    const lockError = ref('');
    const startupChecking = ref(platform.kind === 'cordova');
    const showTabBar = computed(() => (
      !route.meta.hideTabBar && !appLocked.value && !startupChecking.value
    ));
    let started = false;
    let authInFlight = false;
    let backgroundedAt = 0;

    const readLockEnabled = async () => {
      if (platform.kind !== 'cordova') return false;
      return Boolean(
        await getAppContext().services.settings.getBoolean('openFingerprint', false),
      );
    };

    const scheduleBackupCheck = () => {
      import('@/app/backupScheduler.js')
        .then(({ scheduleAutoBackupIfNeeded }) => scheduleAutoBackupIfNeeded())
        .catch((error) => {
          console.warn('Unable to schedule automatic backup', error);
        });
    };

    const restoreCalendarAlarms = () => {
      import('@/plugin/calendarAlarm.js')
        .then(({ calendarAlarmSupported, restoreCalendarAlarms: restore }) => {
          if (calendarAlarmSupported()) return restore();
        })
        .catch((error) => {
          console.warn('Unable to restore calendar alarms', error);
        });
    };

    const startApp = async () => {
      if (started) return;
      started = true;
      try {
        await router.replace({ path: '/' });
        scheduleLegacyContentMigrationIfNeeded().catch((error) => {
          console.warn('Unable to inspect legacy content migration state', error);
        });
        scheduleLegacyPlaceholderRepairIfNeeded().catch((error) => {
          console.warn('Unable to inspect legacy placeholder resources', error);
        });
        scheduleBackupCheck();
        restoreCalendarAlarms();
        import('@/app/resourceGcScheduler.js')
          .then(({ scheduleResourceGcIfNeeded }) => scheduleResourceGcIfNeeded())
          .catch((error) => {
            console.warn('Unable to schedule resource GC', error);
          });
      } catch (error) {
        console.error('启动路由失败', error);
      }
    };

    const unlock = async () => {
      if (authInFlight) return;
      authInFlight = true;
      lockBusy.value = true;
      lockError.value = '';
      try {
        await FingerprintVerification();
        appLocked.value = false;
        backgroundedAt = 0;
        if (!started) await startApp();
        restoreCalendarAlarms();
      } catch (error) {
        console.warn('FingerprintVerification failed', error);
        lockError.value = appLockErrorMessage(error);
      } finally {
        authInFlight = false;
        lockBusy.value = false;
      }
    };

    const onPause = () => {
      backgroundedAt = Date.now();
    };

    const onResume = async () => {
      const since = backgroundedAt;
      backgroundedAt = 0;
      if (authInFlight || appLocked.value || !since) return;
      if (isRelockRequired({
        backgroundedAt: since,
        resumedAt: Date.now(),
        graceMs: APP_LOCK_GRACE_MS,
      })) {
        let relock;
        try {
          relock = await readLockEnabled();
        } catch (error) {
          console.warn('Unable to read app lock setting on resume', error);
          return;
        }
        if (relock) {
          appLocked.value = true;
          await unlock();
        }
      }
      if (started && !appLocked.value) {
        scheduleBackupCheck();
        restoreCalendarAlarms();
      }
    };

    // 数据库已在 bootstrapApp() 中完成打开和迁移，这里只处理启动门禁与首屏路由。
    onMounted(async () => {
      if (platform.kind === 'cordova') {
        document.addEventListener('pause', onPause);
        document.addEventListener('resume', onResume);
      }
      let enabled = false;
      try {
        enabled = await readLockEnabled();
      } catch (error) {
        console.warn('Unable to read app lock setting at startup', error);
      }
      startupChecking.value = false;
      if (enabled) {
        appLocked.value = true;
        await unlock();
        return;
      }
      await startApp();
    });

    onUnmounted(() => {
      if (platform.kind === 'cordova') {
        document.removeEventListener('pause', onPause);
        document.removeEventListener('resume', onResume);
      }
    });

    return {
      active,
      appLocked,
      lockBusy,
      lockError,
      startupChecking,
      showTabBar,
      retryUnlock: unlock,
      exitApp: () => {
        navigator.app?.exitApp?.();
      },
    };
  },
}
</script>

<style lang="less">
:root {
  /* === 色彩体系：极简原木治愈风 === */

  /* 背景色 */
  --bg-page: #F9F6F0;
  --bg-card: #FFFDF9;
  --bg-input: #FFFDF9;

  /* 文字色 */
  --text-primary: #4A4036;
  --text-secondary: #9B8E7E;
  --text-muted: #BFB5A5;

  /* 强调色 — 低饱和豆沙绿 */
  --accent: #8B9E8B;
  --accent-dark: #6B7E6B;
  --accent-light: #F0EDE5;
  --accent-light2: #F5F2EC;

  /* 状态色 */
  --success: #7FA98B;
  --danger: #C4927A;
  --warning: #D4A08A;

  /* 边框色 */
  --border: #EBE5DA;
  --border-light: #F0ECE4;
  --border-input: #D4CFC6;

  /* 阴影 — 暖色基调 */
  --shadow-color-base: 74, 64, 54;
  --shadow-accent: 139, 158, 139;

  /* 圆角 */
  --radius-card: 16px;
  --radius-input: 10px;
  --radius-btn: 8px;
  --radius-tag: 6px;

  /* Vant 组件变量覆盖 */
  --van-nav-bar-background: #FFFDF9;
  --van-nav-bar-title-text-color: #4A4036;
  --van-tabbar-background: #FFFDF9;
  --van-tabbar-item-text-color: #9B8E7E;
  --van-tabbar-item-active-color: #8B9E8B;
  --van-primary-color: #8B9E8B;
  --van-danger-color: #C4927A;
  --van-success-color: #7FA98B;
  --van-switch-on-background: #8B9E8B;
  --van-cell-text-color: #4A4036;
  --van-cell-text-color-secondary: #9B8E7E;
  --van-text-color: #4A4036;
  --van-text-color-secondary: #9B8E7E;
  --van-background: #F9F6F0;
  --van-background-2: #FFFDF9;
}

#app {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', 'Helvetica Neue', Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-align: center;
  color: var(--text-primary);
  background-color: var(--bg-page);
}

/* === Tabbar === */
.van-tabbar {
  background-color: var(--bg-card) !important;
  box-shadow: 0 -2px 16px rgba(var(--shadow-color-base), 0.04);
  border-top: 1px solid var(--border);
}

.van-tabbar-item {
  transition: color 0.25s ease;
}

.van-tabbar-item--active {
  font-weight: 600;
}

/* === NavBar === */
.van-nav-bar {
  background-color: var(--bg-card) !important;
  box-shadow: 0 1px 8px rgba(var(--shadow-color-base), 0.03);
}

.van-nav-bar__title {
  font-weight: 600;
  color: var(--text-primary);
}

/* === Button overrides === */
.van-button--primary {
  --van-button-primary-background: var(--accent);
  --van-button-primary-border-color: var(--accent);
}

.van-button--success {
  --van-button-success-background: var(--success);
  --van-button-success-border-color: var(--success);
}

.van-button--danger {
  --van-button-danger-background: var(--danger);
  --van-button-danger-border-color: var(--danger);
}

/* === Switch === */
.van-switch--on {
  background-color: var(--accent);
}

/* === Cell === */
.van-cell {
  color: var(--text-primary);
}

.van-cell__value {
  color: var(--text-secondary);
}

/* === Dialog / Popup === */
.van-dialog {
  border-radius: var(--radius-card);
}

.van-popup--round {
  border-radius: var(--radius-card) var(--radius-card) 0 0;
}

/* === App lock === */
.app-lock-screen {
  position: fixed;
  inset: 0;
  z-index: 10000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--bg-page);
}

.app-lock-boot {
  color: var(--text-muted);
  font-size: 14px;
}

.app-lock-card {
  width: 100%;
  max-width: 320px;
  padding: 28px 22px 22px;
  border-radius: var(--radius-card);
  background: var(--bg-card);
  text-align: center;
  box-shadow: 0 12px 36px rgba(var(--shadow-color-base), 0.12);
}

.app-lock-title {
  margin: 12px 0 8px;
  color: var(--text-primary);
  font-size: 18px;
  font-weight: 600;
}

.app-lock-message {
  min-height: 42px;
  margin: 0 0 18px;
  color: var(--text-secondary);
  font-size: 13px;
  line-height: 1.6;
}

.app-lock-actions {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
</style>
