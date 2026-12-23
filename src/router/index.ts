import { createRouter, createWebHistory } from 'vue-router'
import UserView from '../pages/UserView.vue'
import AccountView from '../pages/account.vue'
import { getTclToken, sessionExpired } from '../api/user-center/request'
import { oauthLoginRoute } from '../composables/useOAuthLogin'
import ProjectsView from '../pages/ProjectsView.vue'
import ColorView from '../pages/ColorView.vue'
import UIPreviewView from '../pages/UIPreviewView.vue'
import UserGuideView from '../pages/UserGuideView.vue'
import DeveloperView from '../pages/DeveloperView.vue'
import GameDataView from '../pages/GameDataView.vue'
import AboutView from '../pages/AboutView.vue'
import LoginView from '../pages/account/login.vue'
import OAuthLoginView from '../pages/account/oauth-login.vue'
import RegisterView from '../pages/account/register.vue'
import ConsentView from '../pages/account/consent.vue'
import RetrieveView from '../pages/account/retrieve.vue'
import OAuthClientsView from '../pages/account/oauth-clients.vue'
import OAuthGrantsView from '../pages/account/oauth-grants.vue'
import OAuthWebGuideView from '../pages/account/oauth-web-guide.vue'
import OAuthServerGuideView from '../pages/account/oauth-server-guide.vue'
import OAuthConfigGuideView from '../pages/account/oauth-config-guide.vue'
import ClassicUserView from '../classic-pages/UserView.vue'
import { consoleRoute } from '../console/routes'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    if (to.hash || to.path === from.path || to.meta.classicShell || to.meta.console) return false
    return { top: 0, left: 0 }
  },
  routes: [
    consoleRoute,
    // 根路径直接进入新版用户中心；旧介绍页文件保留，暂不作为默认入口。
    {
      path: '/',
      name: 'LANDING',
      redirect: { name: 'USER_PROFILE' },
    },
    {
      path: '/projects',
      name: 'PROJECTS',
      component: ProjectsView,
      meta: {
        title: 'Token/授权管理 · 酸橙云',
        hideSidebar: true,
      },
    },
    {
      path: '/ui-preview',
      name: 'UI_PREVIEW',
      component: UIPreviewView,
      meta: {
        title: '标题模块预览 · 酸橙云',
        hideSidebar: true,
      },
    },
    {
      path: '/color',
      name: 'COLOR',
      component: ColorView,
      meta: {
        title: '配色方案 · 酸橙云',
        hideSidebar: true,
      },
    },
    {
      // 面向所有用户的产品使用指南，无需登录即可查看
      path: '/user-guide',
      name: 'USER_GUIDE',
      component: UserGuideView,
      meta: {
        title: '用户指南 · 酸橙云',
        hideSidebar: true,
      },
    },
    {
      // 新版用户中心允许未登录访问，登录后再展示真实资料
      path: '/home',
      name: 'USER_PROFILE',
      component: UserView,
      meta: {
        title: '账号首页',
      },
    },
    {
      path: '/account',
      name: 'ACCOUNT',
      component: AccountView,
      meta: {
        title: '个人中心',
        requiresAuth: true,
      },
    },
    {
      // 统一承载开发者中心的客户端管理、接入文档和更新公告
      path: '/developer',
      name: 'DEVELOPER',
      component: DeveloperView,
      meta: {
        title: '开发者中心',
        requiresAuth: true,
      },
    },
    {
      // 游戏数据管理：独立于通用数据维护的 TCL 账号数据链路
      path: '/gamedata/arknights',
      name: 'GAME_DATA',
      component: GameDataView,
      meta: {
        title: '游戏数据·明日方舟',
      },
    },
    {
      path: '/gamedata/endfield',
      name: 'ENDFIELD_GAME_DATA',
      component: () => import('../pages/EndfieldGameDataView.vue'),
      meta: { title: '游戏数据·终末地' },
    },
    {
      path: '/projects/pat',
      name: 'PAT_ISSUE',
      component: () => import('../pages/PatIssueView.vue'),
      meta: { title: '签发 PAT', requiresAuth: true },
    },
    {
      // 数据导入：森空岛导入、JSON 导入
      path: '/gamedata-import',
      name: 'GAME_DATA_IMPORT',
      component: () => import('../pages/GameDataImportView.vue'),
      meta: {
        title: '数据导入',
        requiresAuth: true,
      },
    },
    {
      path: '/developer/read-token-test',
      alias: '/read-token-test',
      name: 'READ_TOKEN_TEST',
      component: () => import('../pages/ReadTokenTestView.vue'),
      meta: { title: 'Token 读取测试' },
    },
    {
      // 原版项目入口：完整旧版站点统一挂在 /classic/ 下
      path: '/classic/',
      name: 'CLASSIC_HOME',
      component: ClassicUserView,
      meta: {
        title: '用户信息',
        requiresAuth: true,
        classicShell: true,
      },
    },
    {
      path: '/classic/user/profile',
      name: 'CLASSIC_USER_PROFILE',
      component: ClassicUserView,
      meta: {
        title: '用户信息',
        requiresAuth: true,
        classicShell: true,
      },
    },
    {
      path: '/classic/user/email',
      name: 'CLASSIC_BIND_EMAIL',
      component: () => import('../classic-pages/account/bind-email.vue'),
      meta: {
        title: '绑定/换绑邮箱',
        requiresAuth: true,
        classicShell: true,
      },
    },
    {
      path: '/classic/user/retrieve',
      name: 'CLASSIC_RETRIEVE',
      component: () => import('../classic-pages/account/retrieve.vue'),
      meta: {
        authFlow: true,
        title: '重置密码',
        classicShell: true,
      },
    },
    {
      path: '/classic/user/oauth-clients',
      name: 'CLASSIC_OAUTH_CLIENTS',
      component: () => import('../classic-pages/account/oauth-clients.vue'),
      meta: {
        title: '客户端管理',
        requiresAuth: true,
        classicShell: true,
      },
    },
    {
      path: '/classic/user/oauth-grants',
      name: 'CLASSIC_OAUTH_GRANTS',
      component: () => import('../classic-pages/account/oauth-grants.vue'),
      meta: {
        title: '我的授权应用',
        requiresAuth: true,
        classicShell: true,
      },
    },
    {
      path: '/classic/user/oauth-guide',
      name: 'CLASSIC_OAUTH_WEB_GUIDE',
      component: () => import('../classic-pages/account/oauth-web-guide.vue'),
      meta: {
        title: '无后端 Web 授权',
        requiresAuth: true,
        classicShell: true,
      },
    },
    {
      path: '/classic/user/oauth-server-guide',
      name: 'CLASSIC_OAUTH_SERVER_GUIDE',
      component: () => import('../classic-pages/account/oauth-server-guide.vue'),
      meta: {
        title: '加密客户端授权',
        requiresAuth: true,
        classicShell: true,
      },
    },
    {
      path: '/classic/user/oauth-config-guide',
      name: 'CLASSIC_OAUTH_CONFIG_GUIDE',
      component: () => import('../classic-pages/account/oauth-config-guide.vue'),
      meta: {
        title: 'OAuth 用户配置',
        requiresAuth: true,
        classicShell: true,
      },
    },
    {
      path: '/classic/about',
      name: 'CLASSIC_ABOUT',
      component: () => import('../classic-pages/AboutView.vue'),
      meta: {
        classicShell: true,
      },
    },
    {
      path: '/classic/account/login',
      name: 'CLASSIC_LOGIN',
      component: () => import('../classic-pages/account/login.vue'),
      meta: {
        authFlow: true,
        title: '登录账号',
        hideSidebar: true,
        classicShell: true,
      },
    },
    {
      path: '/classic/oauth2/login',
      name: 'CLASSIC_OAUTH_LOGIN',
      component: () => import('../classic-pages/account/oauth-login.vue'),
      meta: {
        authFlow: true,
        title: '授权登录',
        hideSidebar: true,
        classicShell: true,
      },
    },
    {
      path: '/classic/account/register',
      name: 'CLASSIC_REGISTER',
      component: () => import('../classic-pages/account/register.vue'),
      meta: {
        authFlow: true,
        title: '注册账号',
        hideSidebar: true,
        classicShell: true,
      },
    },
    {
      path: '/classic/oauth2/consent',
      name: 'CLASSIC_OAUTH_CONSENT',
      component: () => import('../classic-pages/account/consent.vue'),
      meta: {
        authFlow: true,
        title: '授权确认',
        hideSidebar: true,
        classicShell: true,
      },
    },
    {
      // 旧链接先经过经典版路由映射，再由全局守卫打开个人中心弹窗。
      path: '/user/email',
      name: 'BIND_EMAIL',
      component: AccountView,
      meta: {
        title: '绑定/换绑邮箱',
        requiresAuth: true,
      },
    },
    {
      // 重置密码（找回密码）：未登录可从登录页进入，无需登录
      path: '/user/retrieve',
      name: 'RETRIEVE',
      component: RetrieveView,
      meta: {
        authFlow: true,
        title: '重置密码',
      },
    },
    {
      // OAuth 客户端自助管理：开发者维护自己名下的 OAuth 客户端（/user/oauth/client/**），需登录
      path: '/user/oauth-clients',
      name: 'OAUTH_CLIENTS',
      component: OAuthClientsView,
      meta: {
        title: '客户端管理',
        requiresAuth: true,
      },
    },
    {
      // 我的授权应用：查看授权过的第三方应用并按应用撤销（/user/oauth/grants），需登录
      path: '/user/oauth-grants',
      name: 'OAUTH_GRANTS',
      component: OAuthGrantsView,
      meta: {
        title: '我的授权应用',
        requiresAuth: true,
      },
    },
    {
      // 无后端 Web 应用 OAuth2 接入指南：可从客户端管理页带入接入参数，需登录
      path: '/user/oauth-guide',
      name: 'OAUTH_WEB_GUIDE',
      component: OAuthWebGuideView,
      meta: {
        title: '无后端 Web 授权',
        requiresAuth: true,
      },
    },
    {
      // 加密客户端 OAuth2 接入指南：密钥、PKCE 和令牌均由可信业务后端管理，需登录
      path: '/user/oauth-server-guide',
      name: 'OAUTH_SERVER_GUIDE',
      component: OAuthServerGuideView,
      meta: {
        title: '加密客户端授权',
        requiresAuth: true,
      },
    },
    {
      // OAuth access token 用户配置接口指南：保存、读取、删除、配额与 CAS 冲突处理，需登录
      path: '/user/oauth-config-guide',
      name: 'OAUTH_CONFIG_GUIDE',
      component: OAuthConfigGuideView,
      meta: {
        title: 'OAuth 用户配置',
        requiresAuth: true,
      },
    },
    {
      path: '/about',
      name: 'about',
      component: AboutView,
      meta: {
        title: '关于酸橙云',
      },
    },
    {
      path: '/login',
      name: 'LOGIN',
      component: LoginView,
      meta: {
        authFlow: true,
        title: '登录账号',
        hideSidebar: true,
      },
    },
    {
      // OAuth 安全登录页：authorize 未登录时跳转进入（302 携带 ?redirect=<authorize地址>）。
      // 用户主动选定授权账号后再换票，临时登录不覆盖正式会话。
      path: '/oauth2/login',
      name: 'OAUTH_LOGIN',
      component: OAuthLoginView,
      meta: {
        authFlow: true,
        title: '授权登录',
        hideSidebar: true,
      },
    },
    {
      path: '/account/register',
      name: 'REGISTER',
      component: RegisterView,
      meta: {
        authFlow: true,
        title: '注册账号',
        hideSidebar: true,
      },
    },
    {
      // OAuth 授权确认页：第三方网站接入时展示申请权限，未登录时页内跳授权登录页
      path: '/oauth2/consent',
      name: 'OAUTH_CONSENT',
      component: ConsentView,
      meta: {
        authFlow: true,
        title: '授权确认',
        hideSidebar: true,
      },
    },
  ],
})

const classicRouteNames: Record<string, string> = {
  USER_PROFILE: 'CLASSIC_USER_PROFILE',
  BIND_EMAIL: 'CLASSIC_BIND_EMAIL',
  RETRIEVE: 'CLASSIC_RETRIEVE',
  OAUTH_CLIENTS: 'CLASSIC_OAUTH_CLIENTS',
  OAUTH_GRANTS: 'CLASSIC_OAUTH_GRANTS',
  OAUTH_WEB_GUIDE: 'CLASSIC_OAUTH_WEB_GUIDE',
  OAUTH_SERVER_GUIDE: 'CLASSIC_OAUTH_SERVER_GUIDE',
  OAUTH_CONFIG_GUIDE: 'CLASSIC_OAUTH_CONFIG_GUIDE',
  about: 'CLASSIC_ABOUT',
  LOGIN: 'CLASSIC_LOGIN',
  OAUTH_LOGIN: 'CLASSIC_OAUTH_LOGIN',
  REGISTER: 'CLASSIC_REGISTER',
  OAUTH_CONSENT: 'CLASSIC_OAUTH_CONSENT',
}

function isClassicRoute(route: { matched: Array<{ meta: Record<string, unknown> }> }): boolean {
  return route.matched.some((record) => record.meta.classicShell === true)
}

/** 把旧版页面里的绝对路径/路由名继续留在 /classic/ 命名空间内 */
router.beforeEach((to, from) => {
  if (isClassicRoute(from) && !isClassicRoute(to)) {
    const classicName = typeof to.name === 'string' ? classicRouteNames[to.name] : undefined
    if (classicName) {
      return {
        name: classicName,
        query: to.query,
        hash: to.hash,
      }
    }
    if (to.path === '/') {
      return {
        name: 'CLASSIC_HOME',
        query: to.query,
        hash: to.hash,
      }
    }
    if (
      to.path.startsWith('/user/') ||
      to.path.startsWith('/account/') ||
      to.path.startsWith('/oauth2/') ||
      to.path === '/about'
    ) {
      return {
        path: `/classic${to.path}`,
        query: to.query,
        hash: to.hash,
      }
    }
  }

  const oauthLogin = oauthLoginRoute(to.name, to.query)
  if (oauthLogin) return oauthLogin

  if (to.name === 'GAME_DATA_IMPORT' && [to.query.tab].flat()[0] === 'third-party') {
    return { name: 'PAT_ISSUE', replace: true }
  }

  if (to.name === 'BIND_EMAIL') {
    return { name: 'ACCOUNT', query: { ...to.query, dialog: 'email' }, hash: to.hash }
  }

  // 受保护页面在开发和生产环境都要求有效登录态。
  if (to.meta.requiresAuth && !getTclToken()) {
    // 会话失效时，关闭弹窗等仅修改当前页查询参数的操作不应触发登录跳转。
    if (sessionExpired.value && to.path === from.path) return true
    const login = to.meta.console ? 'CONSOLE_LOGIN' : 'LOGIN'
    return {
      name: to.meta.classicShell ? 'CLASSIC_LOGIN' : login,
      query: { returnTo: to.fullPath },
    }
  }
  return true
})

/** 路由切换后同步页面标题（取自路由 meta.title） */
router.afterEach((to) => {
  if (to.meta && typeof to.meta.title === 'string') {
    document.title = to.meta.console ? `${to.meta.title} · 酸橙云控制台` : to.meta.title
  }
})

export default router
