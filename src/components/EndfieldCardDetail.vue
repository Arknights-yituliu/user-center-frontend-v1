<script setup lang="ts">
import { computed, ref } from 'vue'
import type { EndfieldCardDetail } from '../api/skland-endfield-api'
import { endfieldRoster } from '../utils/endfield-roster'
const props = defineProps<{ detail: EndfieldCardDetail }>()
defineEmits<{ edit: [] }>()
const stats = computed(() => {
  const d = props.detail
  return [
    { label: '权限等阶', value: d.base?.level },
    { label: '探索等级', value: d.base?.worldLevel },
    { label: '干员', value: d.base?.charNum ?? d.chars?.length },
    { label: '武器', value: d.base?.weaponNum },
    { label: '理智', value: d.dungeon?.curStamina, max: d.dungeon?.maxStamina },
    {
      label: '每日活跃',
      value: d.dailyMission?.dailyActivation,
      max: d.dailyMission?.maxDailyActivation,
    },
    { label: '每周任务', value: d.weeklyMission?.score, max: d.weeklyMission?.total },
    { label: '通行证', value: d.bpSystem?.curLevel, max: d.bpSystem?.maxLevel },
  ]
})
const complete = computed(
  () =>
    Array.isArray(props.detail.chars) &&
    (props.detail.base?.charNum ?? 0) <= props.detail.chars.length,
)
const rows = computed(() => endfieldRoster(props.detail.chars ?? [], complete.value))
const labels = {
  rarity: '星级',
  status: '招募状态',
  profession: '职业',
  element: '属性',
  weaponType: '武器类型',
}
type Filter = keyof typeof labels
const keys = Object.keys(labels) as Filter[]
const groups = computed(() =>
  keys
    .map((key) => ({ key, values: [...new Set(rows.value.map((row) => row[key]))].sort() }))
    .filter((group) => group.values.length > 1),
)
const selected = ref<Partial<Record<Filter, string[]>>>({})
function toggle(key: Filter, values: string[], value?: string) {
  if (!value) {
    delete selected.value[key]
    return
  }
  const current = selected.value[key] ?? values
  const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value]
  if (next.length === values.length) delete selected.value[key]
  else if (next.length) selected.value[key] = next
}
const search = ref('')
const filtered = computed(() => {
  const term = search.value?.trim().toLowerCase() || ''
  return rows.value.filter(
    (row) =>
      `${row.name} ${row.id ?? ''}`.toLowerCase().includes(term) &&
      keys.every((k) => !selected.value[k] || selected.value[k]?.includes(row[k])),
  )
})
const mixed = computed(() => filtered.value.some((r) => r.character))
</script>
<template>
  <section class="operator-editor-section">
    <div class="operator-section-heading">
      <h2>管理员数据</h2>
      <span class="operator-editor-summary">上次导入</span>
    </div>
    <div class="operator-editor-shell">
      <div class="profile">
        <v-avatar size="48" color="primary"
          ><img
            v-if="detail.base?.avatarUrl"
            :src="detail.base.avatarUrl"
            referrerpolicy="no-referrer"
            alt="" /><v-icon v-else icon="mdi-account-outline"
        /></v-avatar>
        <div>
          <h3>{{ detail.base?.name || '管理员' }}</h3>
          <p>{{ detail.base?.mainMission?.description }}</p>
        </div>
      </div>
      <dl class="grid">
        <div v-for="s in stats" :key="s.label">
          <dt>{{ s.label }}</dt>
          <dd>
            {{ s.value ?? '—' }}<small v-if="s.max != null"> / {{ s.max }}</small>
          </dd>
          <progress
            v-if="s.max && s.max > 0 && s.value != null"
            :value="s.value"
            :max="s.max"
            :aria-label="s.label"
          />
        </div>
      </dl>
    </div>
  </section>
  <section class="operator-editor-section">
    <div class="operator-section-heading heading">
      <h2>干员数据</h2>
      <span v-if="detail.chars" class="operator-editor-summary"
        >已招募 {{ detail.chars.length
        }}<template v-if="complete"> / {{ rows.length }}</template></span
      ><button class="operator-import-button" @click="$emit('edit')">
        <v-icon icon="mdi-pencil-outline" size="16" />手动修改数据
      </button>
    </div>
    <template v-if="rows.length">
      <div class="operator-editor-shell filters">
        <div v-for="{ key, values } in groups" :key="key" role="group" :aria-label="labels[key]">
          <button :aria-pressed="!selected[key]" @click="toggle(key, values)">全部</button>
          <button
            v-for="v in values"
            :key="v"
            :aria-pressed="selected[key]?.includes(v) ?? true"
            @click="toggle(key, values, v)"
          >
            {{ v }}
          </button>
        </div>
      </div>
      <div class="search">
        <v-text-field
          v-model="search"
          label="搜索干员"
          clearable
          hide-details
          density="compact"
          variant="underlined"
          prepend-inner-icon="mdi-magnify"
        /><span aria-live="polite">匹配 {{ filtered.length }} 名</span>
      </div>
      <div v-if="filtered.length" class="operator-editor-shell roster">
        <table aria-label="干员数据">
          <thead>
            <tr>
              <th>干员</th>
              <th>等级</th>
              <th>精英化</th>
              <th>潜能</th>
              <th>武器</th>
              <th>武器等级</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(r, i) in filtered"
              :key="r.id || i"
              :class="{ muted: !r.character && mixed }"
            >
              <td>
                <strong>{{ r.name }}</strong
                ><small>{{ r.rarity }} · {{ r.profession }} · {{ r.element }}</small>
              </td>
              <template v-if="r.character"
                ><td>{{ r.character.level ?? '—' }}</td>
                <td>{{ r.character.evolvePhase ?? '—' }}</td>
                <td>{{ r.character.potentialLevel ?? '—' }}</td>
                <td>
                  {{
                    r.character.weapon?.weaponData?.name ||
                    r.character.weapon?.weaponData?.weaponName ||
                    r.character.weapon?.weaponData?.id ||
                    '—'
                  }}
                </td>
                <td>{{ r.character.weapon?.level ?? '—' }}</td></template
              >
              <td v-else colspan="5">未招募</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="operator-editor-empty">没有匹配的干员</div>
    </template>
    <div v-else class="operator-editor-empty operator-editor-shell">暂无干员数据</div>
  </section>
  <section v-if="detail.domain?.length" class="operator-editor-section">
    <div class="operator-section-heading"><h2>地区建设</h2></div>
    <dl class="grid operator-editor-shell">
      <div v-for="(d, i) in detail.domain" :key="i">
        <dt>{{ d.name || '未知地区' }}</dt>
        <dd>Lv.{{ d.level ?? '—' }}</dd>
      </div>
    </dl>
  </section>
</template>
<style scoped>
section {
  color: var(--site-ink);
  overflow-wrap: anywhere;
}
.profile,
.search,
.filters,
.filters > div {
  display: flex;
  align-items: center;
  gap: 14px;
}
.profile,
.filters,
.grid {
  padding: 16px 22px;
}
.profile {
  border-bottom: 1px solid var(--site-line);
}
.profile h3, .profile p, dd {
  margin: 0;
}
.profile img {
  height: 100%;
  width: 100%;
  object-fit: cover;
}
p,
dt,
small,
.muted,
.search,
th {
  color: var(--site-muted);
  font-size: 13px;
}
.grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 18px;
}
dd {
  font-weight: 700;
  font-size: 19px;
  font-variant-numeric: tabular-nums;
}
progress {
  display: block;
  height: 5px;
  width: 100%;
  accent-color: var(--site-accent);
}
.heading,
.filters,
.filters > div {
  flex-wrap: wrap;
}
.heading button {
  margin-left: auto;
}
.filters > div {
  gap: 1px;
  border-radius: 4px;
  overflow: hidden;
  background: var(--site-line);
  border: 1px solid var(--site-line);
}
.filters button {
  border: 0;
  cursor: pointer;
  flex: auto;
  min-height: 34px;
  padding: 0 8px;
  background: var(--site-surface);
  font-size: 14px;
  font-weight: 700;
}
.filters button[aria-pressed='true'] {
  color: var(--site-accent);
  background: color-mix(in srgb, var(--site-accent-soft) 55%, var(--site-surface));
}
.filters button:focus-visible {
  outline: 2px solid var(--site-accent);
  outline-offset: -2px;
}
.search {
  margin-top: 10px;
}
.search .v-input {
  max-width: 360px;
  min-width: 0;
}
.search span {
  white-space: nowrap;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
  text-align: center;
}
th,
td {
  padding: 10px;
  border-bottom: 1px solid var(--site-line);
}
th {
  background: var(--site-surface);
  position: sticky;
  top: 60px;
}
th:first-child,
td:first-child {
  text-align: left;
  padding-left: 20px;
}
td small {
  display: block;
  font-size: 12px;
}
tbody tr:hover {
  background: rgb(213 242 243 / 35%);
}
@media (max-width: 700px) {
  .grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .profile,
  .filters,
  .grid {
    padding: 12px;
  }
  .filters {
    gap: 6px;
  }
  .filters > div {
    width: 100%;
  }
  .filters button {
    font-size: 12px;
    padding: 0 4px;
  }
  .heading button {
    padding: 0 6px;
  }
  table,
  tbody {
    display: block;
  }
  thead {
    position: absolute;
    clip-path: inset(50%);
    width: 1px;
    height: 1px;
    overflow: hidden;
  }
  tr {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
    padding: 12px;
    border-bottom: 1px solid var(--site-line);
  }
  td,
  td:first-child {
    border: 0;
    padding: 0;
    text-align: left;
  }
  td:first-child,
  td[colspan] {
    grid-column: 1/-1;
  }
  td:nth-child(5) {
    grid-column: span 2;
  }
  td:not(:first-child, :last-child)::before,
  td:nth-child(6)::before {
    color: var(--site-muted);
    font-size: 12px;
    margin-right: 4px;
  }
  td:nth-child(2):not([colspan])::before {
    content: '等级';
  }
  td:nth-child(3)::before {
    content: '精英化';
  }
  td:nth-child(4)::before {
    content: '潜能';
  }
  td:nth-child(5)::before {
    content: '武器';
  }
  td:nth-child(6)::before {
    content: '武器等级';
  }
}
</style>
