import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '@/views/HomeView.vue'
import HomeViewLayout from '@/views/HomeViewLayout.vue'
import { markRaw, type Component } from 'vue'
import {
  AimOutlined,
  AppstoreOutlined,
  BarChartOutlined,
  BellOutlined,
  CalendarOutlined,
  CrownOutlined,
  DashboardOutlined,
  FileSearchOutlined,
  FireOutlined,
  HomeOutlined,
  LineChartOutlined,
  SettingOutlined,
  SkinOutlined,
  StarOutlined,
  TrophyOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons-vue'
import { useAuthStore } from '@/stores/authStore'

declare module 'vue-router' {
  interface RouteMeta {
    menuLabel?: string
    menuIcon?: Component
    requiresAuth?: boolean
    // Only for accounts that have this feature switched on (server/features.ts); hidden from the menu otherwise.
    // Children inherit it through route.matched.
    feature?: string
  }
}

// Last BiS Tracker page opened (written by BisTrackerView); /bisTracker goes back to it
export const BIS_PAGE_KEY = 'bis-tracker-page'
const BIS_PAGES = ['bisDashboard', 'bisGear', 'bisRelics', 'bisUltimates']

function lastBisPage() {
  try {
    const saved = localStorage.getItem(BIS_PAGE_KEY)
    if (saved && BIS_PAGES.includes(saved)) return saved
  } catch {
    // Storage unavailable: use the default
  }
  return 'bisGear'
}

// Last Hunt Tracker page opened (written by HuntTrackerView); /hunts goes back to it
export const HUNT_PAGE_KEY = 'hunt-tracker-page'
const HUNT_PAGES = ['huntsDashboard', 'huntsA', 'huntsS', 'huntsAll']

function lastHuntPage() {
  try {
    const saved = localStorage.getItem(HUNT_PAGE_KEY)
    if (saved && HUNT_PAGES.includes(saved)) return saved
  } catch {
    // Storage unavailable: use the default
  }
  return 'huntsAll'
}

// One page for the three lists and the fights opened from them: going from one to another keeps what's on it
const CompareView = () => import('@/views/fflogsComparison/CompareView.vue')
const COMPARE_TABS: Record<string, string> = { mine: 'compareLogs', progress: 'compareProgress' }

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      component: HomeViewLayout,
      children: [
        { path: '', name: 'home', component: HomeView, meta: { menuLabel: 'Home', menuIcon: markRaw(HomeOutlined) } },
        {
          path: 'compare',
          name: 'compare',
          meta: { menuLabel: 'Logs Comparison', menuIcon: markRaw(BarChartOutlined) },
          // Links from before the pages had their own paths: the report and fight are in the query, and the page in its tab
          redirect: ({ query: { tab, ...query } }) => ({ name: COMPARE_TABS[String(tab)] ?? 'compareReport', query }),
          children: [
            {
              path: 'report',
              name: 'compareReport',
              component: CompareView,
              meta: { menuLabel: 'Paste a report', menuIcon: markRaw(FileSearchOutlined) },
            },
            {
              path: 'logs',
              name: 'compareLogs',
              component: CompareView,
              meta: { menuLabel: 'My logs', menuIcon: markRaw(UnorderedListOutlined) },
            },
            {
              path: 'progress',
              name: 'compareProgress',
              component: CompareView,
              meta: { menuLabel: 'My progress', menuIcon: markRaw(LineChartOutlined) },
            },
          ],
        },
        {
          // A submenu in the side menu: its children are the pages
          path: 'bisTracker',
          name: 'bisTracker',
          component: () => import('@/views/bis-tracker/BisTrackerView.vue'),
          meta: { menuLabel: 'BiS Tracker', menuIcon: markRaw(SkinOutlined), requiresAuth: true },
          redirect: () => ({ name: lastBisPage() }),
          children: [
            {
              path: 'dashboard',
              name: 'bisDashboard',
              component: () => import('@/views/bis-tracker/dashboard/BisDashboard.vue'),
              meta: { menuLabel: 'Dashboard', menuIcon: markRaw(DashboardOutlined), requiresAuth: true },
            },
            {
              path: 'gear',
              name: 'bisGear',
              component: () => import('@/views/bis-tracker/GearSetsView.vue'),
              meta: { menuLabel: 'Gear sets', menuIcon: markRaw(AppstoreOutlined), requiresAuth: true },
            },
            {
              path: 'relics',
              name: 'bisRelics',
              component: () => import('@/views/bis-tracker/RelicWeaponsView.vue'),
              meta: { menuLabel: 'Relic Weapons', menuIcon: markRaw(TrophyOutlined), requiresAuth: true },
            },
            {
              path: 'ultimates',
              name: 'bisUltimates',
              component: () => import('@/views/bis-tracker/UltimateWeaponsView.vue'),
              meta: { menuLabel: 'Ultimate Weapons', menuIcon: markRaw(CrownOutlined), requiresAuth: true },
            },
          ],
        },
        {
          path: 'hunts',
          name: 'hunts',
          component: () => import('@/views/hunts/HuntTrackerView.vue'),
          meta: { menuLabel: 'Hunt Tracker', menuIcon: markRaw(FireOutlined), requiresAuth: true, feature: 'hunts' },
          redirect: () => ({ name: lastHuntPage() }),
          children: [
            {
              path: 'dashboard',
              name: 'huntsDashboard',
              component: () => import('@/views/hunts/dashboard/HuntDashboard.vue'),
              meta: { menuLabel: 'Train dashboard', menuIcon: markRaw(DashboardOutlined), requiresAuth: true },
            },
            {
              path: 'a-rank',
              name: 'huntsA',
              component: () => import('@/views/hunts/HuntsView.vue'),
              props: { rank: 'A' },
              meta: { menuLabel: 'EU A-Rank', menuIcon: markRaw(AimOutlined), requiresAuth: true },
            },
            {
              path: 's-rank',
              name: 'huntsS',
              component: () => import('@/views/hunts/HuntsView.vue'),
              props: { rank: 'S' },
              meta: { menuLabel: 'EU S-Rank', menuIcon: markRaw(StarOutlined), requiresAuth: true },
            },
            {
              path: 'all',
              name: 'huntsAll',
              component: () => import('@/views/hunts/HuntsView.vue'),
              meta: { menuLabel: 'All notifications', menuIcon: markRaw(BellOutlined), requiresAuth: true },
            },
          ],
        },
        {
          path: 'weekly',
          name: 'weekly',
          component: () => import('@/views/weekly/WeeklyView.vue'),
          meta: { menuLabel: 'Weekly', menuIcon: markRaw(CalendarOutlined), requiresAuth: true },
        },
        {
          path: 'settings',
          name: 'settings',
          component: () => import('@/views/SettingsView.vue'),
          meta: { menuLabel: 'Settings', menuIcon: markRaw(SettingOutlined), requiresAuth: true },
        },
        {
          path: 'login',
          name: 'login',
          component: () => import('@/views/LoginView.vue'),
        },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: { name: 'home' } },
  ],
})

router.beforeEach(async (to) => {
  if (!to.meta.requiresAuth) return
  const auth = useAuthStore()
  await auth.ensureLoaded()
  if (!auth.user) return { name: 'login', query: { redirect: to.fullPath } }
  if (to.matched.some((r) => r.meta.feature && !auth.hasFeature(r.meta.feature))) return { name: 'home' }
})

export default router
