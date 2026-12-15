<script setup lang="ts">
import { onMounted } from 'vue'
import { RouterLink } from 'vue-router'
import { listAkAccounts } from '../../api/user-center/ak-account-api'
import { listEfAccounts } from '../../api/user-center/ef-account-api'
import { getTclToken } from '../../api/user-center/request'
import arknights from '../../assets/ak.webp'
import endfield from '../../assets/ef.webp'
import { useLoad } from '../state'

const signedIn = Boolean(getTclToken())
const ak = useLoad<number | null>(null, async () => (await listAkAccounts()).data?.length ?? 0)
const ef = useLoad<number | null>(null, async () => (await listEfAccounts()).length)
const games = [
  {
    title: '明日方舟',
    subtitle: '游戏档案与干员数据',
    path: '/console/gamedata/arknights',
    image: arknights,
    state: ak,
  },
  {
    title: '明日方舟：终末地',
    subtitle: '云端存档与角色数据',
    path: '/console/gamedata/endfield',
    image: endfield,
    state: ef,
  },
]
const shortcuts = [
  {
    title: '导入游戏数据',
    subtitle: '从森空岛或 MAA JSON 导入',
    path: '/console/gamedata-import',
    icon: 'mdi-database-import-outline',
  },
  {
    title: '管理授权应用',
    subtitle: '查看或撤销已授权的应用',
    path: '/console/user/oauth-grants',
    icon: 'mdi-shield-check-outline',
  },
  {
    title: '管理 OAuth 客户端',
    subtitle: '配置应用回调地址和权限',
    path: '/console/developer',
    icon: 'mdi-console-line',
  },
  {
    title: '签发访问令牌',
    subtitle: '为工具配置游戏数据权限',
    path: '/console/gamedata-import?tab=third-party',
    icon: 'mdi-key-outline',
  },
]

onMounted(() => {
  if (!signedIn) return
  void ak.load()
  void ef.load()
})
</script>

<template>
  <section v-if="!signedIn" class="overview-session">
    <span class="overview-session-icon"
      ><v-icon icon="mdi-account-circle-outline" size="24" aria-hidden="true"
    /></span>
    <div>
      <strong>登录酸橙云</strong>
      <p>登录后可查看云端档案、导入数据和管理授权。</p>
    </div>
    <RouterLink class="cc-btn cc-primary" to="/console/login?returnTo=/console">
      立即登录<v-icon icon="mdi-arrow-right" size="16" aria-hidden="true" />
    </RouterLink>
  </section>

  <div class="overview-grid">
    <section class="cc-card">
      <header class="cc-card-head">
        <h2>游戏数据</h2>
        <RouterLink class="cc-btn" to="/console/gamedata-import">
          <v-icon icon="mdi-database-import-outline" size="16" aria-hidden="true" />导入数据
        </RouterLink>
      </header>
      <ul class="cc-list game-services">
        <li v-for="game in games" :key="game.path">
          <RouterLink class="game-item" :to="game.path">
            <img :src="game.image" alt="" width="42" height="42" />
            <span
              ><strong>{{ game.title }}</strong
              ><small>{{ game.subtitle }}</small></span
            >
            <span v-if="signedIn && game.state.data.value !== null" class="game-count"
              >{{ game.state.data.value }} 份档案</span
            >
            <v-icon v-else icon="mdi-chevron-right" size="17" aria-hidden="true" />
          </RouterLink>
        </li>
      </ul>
    </section>

    <section class="cc-card resources-card">
      <header class="cc-card-head"><h2>帮助与文档</h2></header>
      <ul class="cc-list">
        <li>
          <RouterLink to="/console/user-guide#data"
            >如何导入游戏数据 <v-icon icon="mdi-chevron-right" size="16"
          /></RouterLink>
        </li>
        <li>
          <RouterLink to="/console/developer?tab=web"
            >OAuth 接入指南 <v-icon icon="mdi-chevron-right" size="16"
          /></RouterLink>
        </li>
        <li>
          <RouterLink to="/console/read-token-test"
            >读取令牌测试 <v-icon icon="mdi-chevron-right" size="16"
          /></RouterLink>
        </li>
        <li>
          <RouterLink to="/console/about"
            >关于酸橙云 <v-icon icon="mdi-chevron-right" size="16"
          /></RouterLink>
        </li>
      </ul>
    </section>

    <section class="cc-card shortcut-card">
      <header class="cc-card-head"><h2>快捷操作</h2></header>
      <div class="shortcut-grid">
        <RouterLink v-for="item in shortcuts" :key="item.path" :to="item.path">
          <span class="shortcut-icon"
            ><v-icon :icon="item.icon" size="21" aria-hidden="true"
          /></span>
          <span
            ><strong>{{ item.title }}</strong
            ><small>{{ item.subtitle }}</small></span
          >
        </RouterLink>
      </div>
    </section>
  </div>
</template>

<style scoped>
.overview-session {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 13px;
  padding: 14px 17px;
  margin-bottom: 16px;
  border: 1px solid #c7ddf7;
  border-radius: 9px;
  background: linear-gradient(105deg, #e7f2ff, #f7fbff 80%);
}
.overview-session-icon {
  display: grid;
  width: 40px;
  height: 40px;
  place-items: center;
  border: 1px solid #d0e3f8;
  border-radius: 9px;
  background: #fafdff;
  color: var(--cc-blue-dark);
}
.overview-session div {
  flex: 1;
  min-width: 180px;
}
.overview-session p,
small {
  color: var(--cc-muted);
  font-size: 12px;
}
.overview-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.65fr) minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}
.overview-grid > .cc-card {
  margin: 0;
}
.game-item {
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
  min-height: 81px;
  padding: 13px 18px;
}
.game-item img {
  border: 1px solid var(--cc-line);
  border-radius: 7px;
  object-fit: cover;
}
.game-item:hover,
.resources-card li a:hover,
.shortcut-grid a:hover {
  background: #f5f9ff;
}
.game-item strong,
.shortcut-grid strong {
  display: block;
  font-weight: 650;
}
.game-item small,
.shortcut-grid small {
  display: block;
  margin-top: 3px;
}
.game-count {
  padding: 2px 8px;
  border: 1px solid #d8e7f7;
  border-radius: 4px;
  background: #f2f7ff;
  color: var(--cc-blue-dark);
  font-size: 13px;
}
.resources-card li a {
  min-height: 40px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 18px;
  color: var(--cc-blue-dark);
  font-size: 13px;
}
.shortcut-card {
  grid-column: 1 / -1;
}
.shortcut-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  padding: 13px;
}
.shortcut-grid a {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 68px;
  padding: 10px;
  border: 1px solid var(--cc-line);
  border-radius: 7px;
  transition:
    border-color 140ms ease,
    background-color 140ms ease;
}
.shortcut-grid a:hover {
  border-color: #a7c9e9;
}
.shortcut-icon {
  display: grid;
  flex: none;
  width: 36px;
  height: 36px;
  place-items: center;
  border-radius: 8px;
  background: #eaf4ff;
  color: var(--cc-blue-dark);
}
@media (max-width: 1050px) {
  .shortcut-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 635px) {
  .overview-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .resources-card {
    grid-row: 3;
  }
}
@media (max-width: 385px) {
  .overview-session div {
    min-width: min(100%, 145px);
  }
  .shortcut-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
