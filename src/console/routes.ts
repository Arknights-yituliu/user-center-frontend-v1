import type { RouteRecordRaw } from 'vue-router'

const gamePage = () => import('./pages/GameDataPage.vue')
const accountPage = () => import('./pages/AccountPage.vue')
const authPage = () => import('./pages/AuthPage.vue')
const resourcesPage = () => import('./pages/ResourcesPage.vue')

export const consoleRoute: RouteRecordRaw = {
  path: '/console',
  component: () => import('./ConsoleLayout.vue'),
  meta: { console: true },
  children: [
    {
      path: '',
      name: 'CONSOLE_HOME',
      component: () => import('./pages/OverviewPage.vue'),
      meta: { title: '总览' },
    },
    {
      path: 'home',
      component: accountPage,
      props: { section: 'profile' },
      meta: { title: '账号管理' },
    },
    {
      path: 'user/email',
      component: accountPage,
      props: { section: 'email' },
      meta: { title: '邮箱设置', requiresAuth: true },
    },
    {
      path: 'user/retrieve',
      component: authPage,
      props: { mode: 'reset' },
      meta: { title: '重置密码', authFlow: true },
    },
    {
      path: 'user/oauth-grants',
      component: () => import('./pages/GrantsPage.vue'),
      meta: { title: '授权应用', requiresAuth: true },
    },
    {
      path: 'gamedata/arknights',
      component: gamePage,
      props: { game: 'arknights' },
      meta: { title: '明日方舟' },
    },
    {
      path: 'gamedata/endfield',
      component: gamePage,
      props: { game: 'endfield' },
      meta: { title: '明日方舟：终末地' },
    },
    {
      path: 'gamedata-import',
      component: () => import('./pages/ImportPage.vue'),
      meta: { title: '数据导入', requiresAuth: true },
    },
    {
      path: 'developer',
      component: () => import('./pages/DeveloperPage.vue'),
      meta: { title: '开发者中心', requiresAuth: true },
    },
    {
      path: 'projects',
      component: () => import('./pages/ProjectsPage.vue'),
      meta: { title: '工具列表' },
    },
    {
      path: 'read-token-test',
      component: () => import('./pages/TokenTestPage.vue'),
      meta: { title: '读取令牌测试' },
    },
    {
      path: 'user-guide',
      component: resourcesPage,
      props: { section: 'guide' },
      meta: { title: '用户指南' },
    },
    {
      path: 'about',
      component: resourcesPage,
      props: { section: 'about' },
      meta: { title: '关于酸橙云' },
    },
    {
      path: 'login',
      name: 'CONSOLE_LOGIN',
      component: authPage,
      props: { mode: 'login' },
      meta: { title: '登录', authFlow: true },
    },
    {
      path: 'account/register',
      component: authPage,
      props: { mode: 'register' },
      meta: { title: '注册账号', authFlow: true },
    },
    {
      path: ':unmatched(.*)*',
      component: resourcesPage,
      props: { section: 'missing' },
      meta: { title: '页面不存在' },
    },
  ],
}
