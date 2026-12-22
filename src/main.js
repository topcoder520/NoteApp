import { createApp } from 'vue';
import App from './App.vue';
import router from './router';
import store from './store';
import {
  Tabbar,
  TabbarItem,
  Col,
  Row,
  PullRefresh,
  List,
  Cell,
  CellGroup,
  NavBar,
  Icon,
  Calendar,
  SwipeCell,
  Button,
  Dialog,
  Popup,
  Switch,
  Search,
  DropdownMenu,
  DropdownItem,
  ActionSheet,
} from 'vant';
import 'vant/lib/index.css';
import './styles/note-content.less';
import { bootstrapApp } from '@/app/bootstrap.js';

function registerComponents(app) {
  for (const component of [
    Tabbar,
    TabbarItem,
    Col,
    Row,
    PullRefresh,
    List,
    CellGroup,
    Cell,
    NavBar,
    Icon,
    Calendar,
    SwipeCell,
    Button,
    Popup,
    Switch,
    Search,
    DropdownMenu,
    DropdownItem,
    Dialog,
    ActionSheet,
  ]) {
    app.use(component);
  }
}

function renderBootError(error) {
  const container = document.getElementById('app');
  if (!container) return;
  const panel = document.createElement('div');
  panel.className = 'boot-error';
  panel.textContent = `NoteApp 启动失败\n\n${error?.message || String(error)}\n\n请保留数据并联系开发者排查，应用没有删除任何笔记。`;
  container.replaceChildren(panel);
}

async function start() {
  try {
    await bootstrapApp();
    const app = createApp(App);
    registerComponents(app);
    app.use(store);
    app.use(router);
    app.mount('#app');
  } catch (error) {
    console.error('NoteApp bootstrap failed', error);
    renderBootError(error);
  }
}

start();
