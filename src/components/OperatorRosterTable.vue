<script setup lang="ts">
import { ref, watchEffect } from 'vue'
import OperatorCellEditor from './OperatorCellEditor.vue'
import { getRosterRarity, type EditableField, type RosterRow } from '../utils/operator-roster'
import {
  getEquipIconUrl,
  getOperatorAvatarUrl,
  getOperatorAvatarStyle,
  getSkillIconUrl,
} from '../utils/arknights-resource'
import {
  getOperatorDisplayName,
  getOperatorEquipIconId,
  getOperatorEquipName,
  getOperatorEntry,
  getOperatorProfessionDisplay,
  getOperatorSkillIconId,
  getOperatorSkillName,
  type OperatorStaticData,
} from '../utils/operator-table'

const props = defineProps<{
  rows: RosterRow[]
  operatorStatic: OperatorStaticData
  editable?: boolean
  editingToolbar?: HTMLElement
  mixedOwnership?: boolean
}>()
const table = ref<HTMLTableElement>()

// 横向滚动容器会截断原生 sticky，移动原表头以保留列宽和横向位置。
watchEffect((onCleanup) => {
  const element = table.value
  const head = element?.tHead
  const toolbar = props.editingToolbar
  if (!element || !head) return
  function positionHeader() {
    if (!element || !head) return
    const bounds = element.getBoundingClientRect()
    const top = 60 + (toolbar?.offsetHeight ?? 0)
    const shift = Math.max(0, Math.min(top - bounds.top, bounds.height - head.offsetHeight))
    head.style.setProperty('--header-shift', `${shift}px`)
  }
  const observer = new ResizeObserver(positionHeader)
  observer.observe(element)
  if (toolbar) observer.observe(toolbar)
  window.addEventListener('scroll', positionHeader, { passive: true })
  positionHeader()
  onCleanup(() => {
    observer.disconnect()
    window.removeEventListener('scroll', positionHeader)
  })
})
const emit = defineEmits<{
  edit: [row: RosterRow, field: EditableField, value: number]
  undo: [id: string]
}>()
defineSlots<{ 'operator-actions'?: (props: { operator: RosterRow }) => unknown }>()
const skillFields = ['skill1', 'skill2', 'skill3'] as const
const moduleSlots = ['X', 'Y', 'D', 'A', 'B'] as const

/**
 * 干员头像加载失败时隐藏图片，避免表格里出现破图图标
 * （新干员或时装资源尚未同步到 CDN 时会走到这里）
 * @param event img 的 error 事件
 */
function hideBrokenAvatar(event: Event): void {
  const image = event.target as HTMLImageElement | null
  if (image) image.style.visibility = 'hidden'
}

/**
 * 某行第 index 个技能的图标地址（静态表未加载或该干员无此技能时为空串）
 * @param charId 干员编码
 * @param index 技能下标，0/1/2 对应一/二/三技能
 */
function skillIconUrl(charId: string, index: number): string {
  return getSkillIconUrl(getOperatorSkillIconId(props.operatorStatic, charId, index))
}

/**
 * 某行指定槽位的模组图标地址（静态表未加载或该干员无此槽位时为空串）
 * @param charId 干员编码
 * @param slot 模组槽位 X / Y / D / A / B
 */
function equipIconUrl(charId: string, slot: string): string {
  return getEquipIconUrl(getOperatorEquipIconId(props.operatorStatic, charId, slot))
}

/** 技能列悬浮提示：技能位 · 技能名 · 专精等级 */
function skillTitle(charId: string, index: number, level: number): string {
  const slots = ['技能一', '技能二', '技能三']
  const slotLabel = slots[index] || `技能${index + 1}`
  const name = getOperatorSkillName(props.operatorStatic, charId, index)
  return [slotLabel, name, `专精 ${level}`].filter(Boolean).join(' · ')
}

/** 模组列悬浮提示：模组位 · 模组名 · 等级 */
function equipTitle(charId: string, slot: string, level: number): string {
  const name = getOperatorEquipName(props.operatorStatic, charId, slot)
  return [`模组 ${slot}`, name, `${level} 级`].filter(Boolean).join(' · ')
}

/** 模组类型标签，与参考页面的 MAR-X 等命名保持一致。 */
function equipLabel(charId: string, slot: string): string {
  const equip = getOperatorEntry(props.operatorStatic, charId)?.equip?.find(
    (item) => item.typeName2 === slot,
  )
  return equip ? `${equip.typeName1}-${equip.typeName2}` : slot
}

/**
 * 技能 / 模组等级角标图片地址（与一图流同一套资源）
 * 技能用圆点角标（几个点代表专精几级），模组用同系列的阶段角标
 * @param kind skill=技能专精等级，mod=模组等级
 * @param level 等级 1~3，0 表示无角标
 */
function rankBadgeUrl(kind: 'skill' | 'mod', level: number): string {
  if (level <= 0) return ''
  return `${import.meta.env.BASE_URL}image/survey/${kind}-rank-${level}-v1.svg`
}
</script>

<template>
  <div class="operator-roster-table-wrap">
    <table ref="table" class="operator-roster-table" aria-label="干员数据">
      <thead>
        <tr class="operator-roster-header-desktop">
          <th scope="col">干员</th>
          <th scope="col">是否招募</th>
          <th scope="col">星级</th>
          <th scope="col">等级</th>
          <th scope="col">精英</th>
          <th scope="col">潜能</th>
          <th scope="col">通用技能</th>
          <th scope="col">一技能</th>
          <th scope="col">二技能</th>
          <th scope="col">三技能</th>
          <th scope="col">模组 X</th>
          <th scope="col">模组 Y</th>
          <th scope="col">模组 D</th>
          <th scope="col">模组 A</th>
          <th scope="col">模组 B</th>
        </tr>
        <tr class="operator-roster-header-mobile operator-roster-header-mobile-top">
          <th scope="col">干员</th>
          <th scope="col">是否招募</th>
          <th scope="col">星级</th>
          <th scope="col">等级</th>
          <th scope="col">精英</th>
          <th scope="col">潜能</th>
          <th scope="col">通用技能</th>
        </tr>
        <tr class="operator-roster-header-mobile operator-roster-header-mobile-bottom">
          <th scope="col">一技能</th>
          <th scope="col">二技能</th>
          <th scope="col">三技能</th>
          <th scope="col">模组 X</th>
          <th scope="col">模组 Y</th>
          <th scope="col">模组 D</th>
          <th scope="col">模组 A</th>
          <th scope="col">模组 B</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="operator in rows" :key="operator.id" :class="{ 'is-unowned': mixedOwnership && !operator.owned && !operator.dirty }">
          <td class="operator-roster-operator">
            <div class="operator-roster-operator-inner">
              <img
                class="operator-avatar-img operator-avatar-img--bordered"
                :src="getOperatorAvatarUrl(operator.id)"
                :alt="getOperatorDisplayName(operatorStatic, operator.id)"
                :style="
                  getOperatorAvatarStyle({
                    size: 48,
                    mobileSize: 38,
                    rarity: getRosterRarity(operator, operatorStatic),
                    bordered: true,
                  })
                "
                loading="lazy"
                decoding="async"
                @error="hideBrokenAvatar"
              />
              <div class="operator-roster-operator-copy">
                <span class="operator-roster-name" :title="operator.id">
                  {{ getOperatorDisplayName(operatorStatic, operator.id) }}
                  <em v-if="operator.dirty || operator.manual" class="operator-roster-manual-tag">{{
                    operator.dirty ? '待上传' : '手动'
                  }}</em>
                </span>
                <span
                  v-if="getOperatorProfessionDisplay(operatorStatic, operator.id)"
                  class="operator-roster-meta operator-roster-profession"
                >
                  <span class="operator-roster-profession-placeholder" aria-hidden="true"></span>
                  <span>
                    {{
                      getOperatorProfessionDisplay(operatorStatic, operator.id)?.subProfession ||
                      getOperatorProfessionDisplay(operatorStatic, operator.id)?.profession
                    }}
                  </span>
                </span>
                <span v-else class="operator-roster-meta">未知职业</span>
              </div>
              <button
                v-if="operator.dirty"
                class="operator-undo"
                type="button"
                :disabled="!editable"
                title="撤销该干员的全部修改"
                :aria-label="`撤销${getOperatorDisplayName(operatorStatic, operator.id)}的全部修改`"
                @click="emit('undo', operator.id)"
              >
                <v-icon icon="mdi-undo" size="18" />
              </button>
              <slot name="operator-actions" :operator="operator" />
            </div>
          </td>
          <td :class="{ 'field-changed': operator.changedFields?.includes('owned') }">
            <button
              type="button"
              :class="[
                'operator-roster-owned',
                operator.owned ? 'operator-roster-owned--yes' : 'operator-roster-owned--no',
              ]"
              :disabled="!editable"
              :aria-label="`${getOperatorDisplayName(operatorStatic, operator.id)}：${operator.owned ? '已招募' : '未招募'}`"
              :aria-pressed="operator.owned === 1"
              @click="emit('edit', operator, 'owned', operator.owned ? 0 : 1)"
            >
              {{ operator.owned ? '已招募' : '未招募' }}
            </button>
          </td>
          <td>{{ getRosterRarity(operator, operatorStatic) }}</td>
          <td :class="{ 'field-changed': operator.changedFields?.includes('level') }">
            <OperatorCellEditor
              kind="level"
              label="修改等级"
              :value="operator.level"
              :min="0"
              :max="90"
              :disabled="!editable"
              @commit="emit('edit', operator, 'level', $event)"
            />
          </td>
          <td :class="{ 'field-changed': operator.changedFields?.includes('evolvePhase') }">
            <OperatorCellEditor
              kind="elite"
              label="修改精英化"
              :value="operator.evolvePhase"
              :min="0"
              :max="2"
              :disabled="!editable"
              @commit="emit('edit', operator, 'evolvePhase', $event)"
            />
          </td>
          <td>{{ operator.owned ? operator.potentialRank + 1 : 0 }}</td>
          <td :class="{ 'field-changed': operator.changedFields?.includes('mainSkillLevel') }">
            <OperatorCellEditor
              kind="main-skill"
              label="修改通用技能等级"
              :value="operator.mainSkillLevel"
              :min="1"
              :max="7"
              :disabled="!editable"
              @commit="emit('edit', operator, 'mainSkillLevel', $event)"
            />
          </td>
          <td v-for="(field, index) in skillFields" :key="field" :class="{ 'field-changed': operator.changedFields?.includes(field) }">
            <div class="operator-roster-progress">
              <OperatorCellEditor
                v-if="skillIconUrl(operator.id, index)"
                variant="overlay"
                kind="skill"
                :label="`修改技能${index + 1}专精`"
                :value="operator[field]"
                :min="0"
                :max="3"
                :disabled="!editable"
                @commit="emit('edit', operator, field, $event)"
              >
                <span
                  class="operator-roster-progress-icon"
                  :title="skillTitle(operator.id, index, operator[field])"
                >
                  <img
                    class="operator-roster-skill-image"
                    :src="skillIconUrl(operator.id, index)"
                    alt=""
                    loading="lazy"
                  />
                  <img
                    v-if="operator[field] > 0"
                    class="operator-roster-rank-badge"
                    :src="rankBadgeUrl('skill', operator[field])"
                    alt=""
                  />
                </span>
              </OperatorCellEditor>
              <span v-else class="operator-roster-empty">{{ operator[field] || '—' }}</span>
            </div>
          </td>
          <td v-for="slot in moduleSlots" :key="slot" :class="{ 'field-changed': operator.changedFields?.includes(`equip${slot}`) }">
            <div class="operator-roster-progress">
              <OperatorCellEditor
                v-if="equipIconUrl(operator.id, slot)"
                variant="overlay"
                kind="module"
                :label="`修改模组${slot}等级`"
                :value="operator[`equip${slot}`]"
                :min="0"
                :max="3"
                :disabled="!editable"
                @commit="emit('edit', operator, `equip${slot}`, $event)"
              >
                <span
                  class="operator-roster-progress-icon operator-roster-progress-icon--mod"
                  :title="equipTitle(operator.id, slot, operator[`equip${slot}`])"
                >
                  <img
                    class="operator-roster-equip-image"
                    :src="equipIconUrl(operator.id, slot)"
                    alt=""
                    loading="lazy"
                  />
                  <span class="operator-roster-equip-label">{{
                    equipLabel(operator.id, slot)
                  }}</span>
                  <img
                    v-if="operator[`equip${slot}`] > 0"
                    class="operator-roster-rank-badge"
                    :src="rankBadgeUrl('mod', operator[`equip${slot}`])"
                    alt=""
                  />
                </span>
              </OperatorCellEditor>
              <span v-else class="operator-roster-empty">{{
                operator[`equip${slot}`] || '—'
              }}</span>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.operator-roster-owned {
  min-width: 48px;
  padding: 3px 6px;
  border: 0;
  border-radius: 4px;
  color: #fff;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  font-weight: 700;
  white-space: nowrap;
}

.operator-roster-owned--yes {
  background: #1976d2;
}

.operator-roster-owned--no {
  background: #c94153;
}

.operator-roster-owned:hover:not(:disabled) {
  filter: brightness(1.1);
}

.operator-roster-owned:focus-visible {
  outline: 2px solid var(--site-accent);
  outline-offset: 3px;
}

.operator-roster-owned:disabled {
  cursor: default;
}

/* ---- 干员表格 ---- */
.operator-roster-table-wrap {
  container: roster / inline-size;
  overflow-x: auto;
  overscroll-behavior-x: contain;
}

.operator-roster-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 16px;
}

.is-unowned .operator-avatar-img {
  filter: saturate(0.55);
}

.is-unowned .operator-roster-name {
  color: var(--site-muted);
}

@container roster (width > 720px) {
  .operator-roster-table thead {
    position: relative;
    z-index: 3;
    transform: translateY(var(--header-shift, 0px));
    background: var(--site-surface);
    box-shadow: 0 1px var(--site-line);
  }

  .operator-roster-table tr > :is(:nth-child(3), :nth-child(6), :nth-child(10)) {
    border-right: 1px solid var(--site-line);
  }
}

.operator-roster-header-mobile {
  display: none;
}

.operator-roster-table th,
.operator-roster-table td {
  padding: 9px 12px;
  border-bottom: 1px solid var(--site-line);
  text-align: center;
  vertical-align: middle;
  white-space: nowrap;
}

.operator-roster-table .operator-roster-operator {
  text-align: left;
}

.operator-roster-table th {
  background: var(--roster-header-background, rgb(234 247 247 / 0.5));
  color: var(--site-muted);
  font-size: 12px;
  font-weight: 750;
  letter-spacing: 0.1em;
}

.operator-roster-table tbody tr:hover {
  background: var(--roster-row-hover, rgb(213 242 243 / 0.35));
}

.operator-roster-table tbody tr:last-child td {
  border-bottom: none;
}

.operator-roster-operator-inner {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 10px;
}

.operator-undo {
  flex: none;
  border: 0;
  background: transparent;
  cursor: pointer;
  width: 30px;
  height: 30px;
  color: var(--site-accent);
  border-radius: 4px;
}

.operator-undo:is(:hover, :focus-visible) {
  background: var(--site-accent-soft);
}

.operator-roster-operator-copy {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.operator-roster-name {
  color: var(--site-ink);
  font-size: 16px;
  font-weight: 750;
}

.operator-roster-meta {
  color: var(--site-muted);
  font-size: 14px;
  font-weight: 700;
}

.operator-roster-profession {
  display: inline-flex;
  align-items: center;
  justify-content: flex-start;
  gap: 6px;
  text-align: left;
}

.operator-roster-profession-placeholder {
  display: inline-block;
  flex: 0 0 16px;
  width: 16px;
  height: 16px;
  border-radius: 4px;
  background: currentColor;
  opacity: 0.65;
}

/* 与参考干员列表一致：技能方图、模组小图及类型名、左上角等级角标。 */
.operator-roster-progress {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.operator-roster-progress-icon {
  position: relative;
  display: inline-flex;
  width: 40px;
  height: 40px;
  flex: none;
  box-sizing: border-box;
  border-radius: 4px;
}

.operator-roster-skill-image {
  display: block;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  border: 1px solid rgb(72 78 88 / 58%);
  border-radius: 4px;
  background: var(--site-paper);
  object-fit: cover;
}

.operator-roster-progress-icon--mod {
  border: 1px solid rgb(72 78 88 / 58%);
  background: var(--site-paper);
}

.operator-roster-equip-image {
  position: absolute;
  top: 1px;
  left: 7px;
  width: 24px;
  height: 24px;
  object-fit: contain;
  filter: drop-shadow(1px 1px 1px #000);
}

.operator-roster-equip-label {
  position: absolute;
  top: 21px;
  left: 0;
  width: 100%;
  color: var(--site-ink);
  font-size: 10px;
  line-height: 16px;
  text-align: center;
  white-space: nowrap;
}

/* 该槽位没有技能 / 模组时的占位 */
.operator-roster-empty {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  color: var(--site-muted);
  font-size: 12px;
}

/* 技能角标 16px；模组角标 18px，均使用本地 SVG。 */
.operator-roster-rank-badge {
  position: absolute;
  z-index: 1;
  top: -2px;
  left: -2px;
  width: 16px;
  height: 16px;
  border: 0;
  background: transparent;
  box-shadow: 1px 1px 2px #fff;
  object-fit: contain;
  pointer-events: none;
}

.operator-roster-progress-icon--mod .operator-roster-rank-badge {
  top: -3px;
  left: -3px;
  width: 18px;
  height: 18px;
  box-shadow: none;
}

@media (max-width: 600px) {
  .operator-roster-progress-icon,
  .operator-roster-empty {
    width: 30px;
    height: 30px;
  }

  .operator-roster-equip-image {
    left: 4px;
    width: 20px;
    height: 20px;
  }

  .operator-roster-equip-label {
    top: 16px;
    font-size: 6px;
    line-height: 10px;
  }

  .operator-roster-rank-badge,
  .operator-roster-progress-icon--mod .operator-roster-rank-badge {
    top: -1px;
    left: -1px;
    width: 14px;
    height: 14px;
  }
}

/* 行内「手动」标记：表示该行练度来自手动修改版 */
.operator-roster-manual-tag {
  margin-left: 5px;
  padding: 0 4px;
  border-radius: 3px;
  background: var(--site-accent-soft);
  color: var(--site-accent);
  font-size: 9px;
  font-style: normal;
  font-weight: 750;
  vertical-align: 1px;
}

@container roster (max-width: 720px) {
  .operator-roster-table {
    display: block;
    width: max(100%, 540px);
    min-width: 0;
  }

  .operator-roster-table thead,
  .operator-roster-table tbody {
    display: block;
  }

  .operator-roster-table .operator-roster-header-desktop {
    display: none;
  }

  .operator-roster-table .operator-roster-header-mobile {
    display: grid;
    grid-template-columns: repeat(8, minmax(0, 1fr));
    width: 100%;
    min-width: 0;
    background: var(--site-surface);
  }

  .operator-roster-table .operator-roster-header-mobile-top {
    position: sticky;
    z-index: 3;
    top: 0;
  }

  .operator-roster-table .operator-roster-header-mobile-bottom {
    position: sticky;
    z-index: 3;
    bottom: 0;
  }

  .operator-roster-table .operator-roster-header-mobile th {
    display: flex;
    grid-column: span 1;
    align-items: center;
    justify-content: center;
    min-width: 0;
    min-height: 34px;
    padding: 6px 8px;
    background: var(--roster-header-background, rgb(234 247 247 / 0.96));
    box-shadow: 0 1px 0 var(--site-line);
    font-size: 12px;
    text-align: center;
  }

  .operator-roster-table .operator-roster-header-mobile-bottom th {
    grid-column: span 1;
    box-shadow: 0 -1px 0 var(--site-line);
  }

  .operator-roster-table .operator-roster-header-mobile-top th:first-child {
    grid-column: span 2;
  }

  .operator-roster-table tbody tr {
    display: grid;
    grid-template-columns: repeat(8, minmax(0, 1fr));
    grid-template-rows: auto auto;
    width: 100%;
    min-width: 0;
  }

  .operator-roster-table tbody tr > td {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
    padding: 7px 8px;
  }

  .operator-roster-table tbody tr > td.operator-roster-operator {
    justify-content: flex-start;
    text-align: left;
  }

  .operator-roster-table tbody tr > td:nth-child(-n + 7) {
    grid-row: 1;
    grid-column: span 1;
    border-bottom: 0;
  }

  .operator-roster-table tbody tr > td:nth-child(n + 8) {
    grid-row: 2;
    grid-column: span 1;
    border-top: 1px dashed rgb(72 78 88 / 35%);
  }

  .operator-roster-table tbody tr > td:first-child {
    grid-column: span 2;
  }

  .operator-roster-table tbody tr:last-child > td:nth-child(n + 8) {
    border-bottom: 0;
  }

  .operator-roster-operator-inner {
    gap: 4px;
  }

  .operator-roster-operator-inner:has(.operator-undo) .operator-roster-name {
    white-space: normal;
    overflow-wrap: anywhere;
    font-size: 13px;
  }

  .operator-roster-operator-inner:has(.operator-undo) .operator-roster-manual-tag {
    display: block;
    width: fit-content;
    margin-left: 0;
  }

  .operator-roster-operator-copy {
    overflow: hidden;
    min-width: 0;
  }

  .operator-roster-name,
  .operator-roster-meta {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

@container roster (max-width: 720px) {
  .operator-roster-operator-inner .operator-avatar-img {
    width: clamp(24px, 6cqi, 38px);
    height: clamp(24px, 6cqi, 38px);
  }
}
.operator-roster-table tbody tr > td.field-changed {
  background: #fff0ba;
  color: var(--site-ink);
  box-shadow: inset 0 -2px var(--site-warm);
}
</style>
