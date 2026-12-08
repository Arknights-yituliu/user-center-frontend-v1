<script setup lang="ts">
import { nextTick, onMounted, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

defineProps<{ section: 'guide' | 'about' | 'missing' }>()
const route = useRoute()
async function revealSection(): Promise<void> {
  const id = route.hash.slice(1)
  if (!id) return
  await nextTick()
  document.getElementById(id)?.scrollIntoView({ block: 'start' })
}
onMounted(revealSection)
watch(() => route.hash, revealSection)
</script>

<template>
  <div v-if="section === 'guide'" class="cc-stack">
    <section id="data" class="cc-card">
      <header class="cc-card-head"><h2>导入和管理游戏档案</h2></header>
      <div class="cc-card-body">
        <ol>
          <li>登录酸橙云，在「数据导入」选择森空岛或 MAA JSON。</li>
          <li>选择游戏角色，或上传 MAA 导出的干员识别 JSON。</li>
          <li>导入成功后，在对应游戏的数据页查看云端档案。</li>
        </ol>
        <RouterLink class="cc-link" to="/console/gamedata-import">前往数据导入</RouterLink>
      </div>
    </section>
    <section class="cc-card">
      <header class="cc-card-head"><h2>给外部工具授权</h2></header>
      <div class="cc-card-body">
        <p>
          如果工具支持 OAuth，可从工具发起授权，再到「授权应用」查看或撤销权限。使用 PAT
          的工具需要你按目标账号和服务器签发令牌。
        </p>
        <div class="cc-toolbar guide-actions">
          <RouterLink class="cc-link" to="/console/user/oauth-grants">查看授权应用</RouterLink
          ><RouterLink class="cc-link" to="/console/gamedata-import?tab=third-party"
            >管理 PAT</RouterLink
          >
        </div>
      </div>
    </section>
  </div>
  <section v-else class="cc-card cc-card-body">
    <p v-if="section === 'about'">
      酸橙云把账号资料、游戏档案和应用授权集中在一个账号下，供你本人及你授权的工具使用。
    </p>
    <p v-else>找不到这个控制台页面。可以从左侧导航进入已有功能。</p>
    <RouterLink class="cc-btn guide-actions" to="/console">返回总览</RouterLink>
  </section>
</template>

<style scoped>
#data {
  scroll-margin-top: calc(var(--cc-top-height) + 10px);
}
ol {
  padding-inline-start: 22px;
  margin: 0 0 14px;
}
.guide-actions {
  margin-top: 12px;
}
</style>
