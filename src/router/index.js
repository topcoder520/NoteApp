import { createRouter, createWebHashHistory } from 'vue-router'
import NotesView from '../views/notes/NotesView.vue'
import CalendarView from '../views/calendar/CalendarView.vue'
import SettingView from '../views/setting/SettingView.vue'
import SearchView from '../views/search/SearchView.vue'
import CategoryView from '../views/category/CategoryView.vue'
import AddCategoryView from '../views/category/AddCategoryView.vue'

const AddNoteView = () => import('../views/notes/AddNoteView.vue')
const ViewNoteView = () => import('../views/notes/ViewNoteView.vue')
const NoteArchiveView = () => import('../views/notes/NoteArchiveView.vue')
const CategoryDetailView = () => import('../views/category/CategoryDetailView.vue')
const CalendarAlarmView = () => import('../views/calendar/CalendarAlarmView.vue')

const routes = [
  {
    path: '/',
    name: 'NotesView',
    component: NotesView
  },
  {
    path: '/AddNote',
    name: 'AddNoteView',
    meta: { hideTabBar: true },
    components: {
      NewNote:AddNoteView
    }
  },
  {
    path: '/ViewNote',
    name: 'ViewNoteView',
    meta: { hideTabBar: true },
    components: {
      NewNote:ViewNoteView
    }
  },
  {
    path: '/Category',
    name: 'CategoryView',
    component: CategoryView
  },
  {
    path: '/AddCategory',
    name: 'AddCategory',
    meta: { hideTabBar: true },
    components: {
      NewNote:AddCategoryView
    }
  },
  {
    path: '/CategoryDetail',
    name: 'CategoryDetailView',
    meta: { hideTabBar: true },
    components:{
      NewNote:CategoryDetailView
    } 
  },
  {
    path: '/Archive',
    name: 'NoteArchiveView',
    meta: { hideTabBar: true },
    components: {
      NewNote: NoteArchiveView
    }
  },
  {
    path: '/Calendar',
    name: 'CalendarView',
    component: CalendarView
  },
  {
    path: '/CalendarAlarm',
    name: 'CalendarAlarmView',
    meta: { hideTabBar: true },
    components: {
      NewNote: CalendarAlarmView
    }
  },
  {
    path: '/Search',
    name: 'SearchView',
    meta: { hideTabBar: true },
    components: {
      NewNote:SearchView
    }
  },
  {
    path: '/Setting',
    name: 'SettingView',
    component: SettingView
  },
]

const router = createRouter({
    // Hash routing keeps a WebView refresh on secure origin (https://localhost)
    // working: Android's asset loader only serves real files, not SPA paths.
    history: createWebHashHistory(import.meta.env.BASE_URL === './' ? '/' : import.meta.env.BASE_URL),
  routes
})

export default router
