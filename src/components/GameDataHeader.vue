<script setup lang="ts">
import arknightsIcon from '../assets/ak.webp'
import endfieldIcon from '../assets/ef.webp'

const games = {
  arknights: {
    title: '明日方舟',
    label: 'ARKNIGHTS',
    subtitle: '维护明日方舟的干员数据',
    icon: arknightsIcon,
  },
  endfield: {
    title: '明日方舟：终末地',
    label: 'ARKNIGHTS: ENDFIELD',
    subtitle: '维护终末地的角色数据',
    icon: endfieldIcon,
  },
}

defineProps<{ game: keyof typeof games; titleId: string }>()
</script>

<template>
  <header class="game-header" :class="game" :aria-labelledby="titleId">
    <span class="wordmark" aria-hidden="true">{{ game }}</span>
    <img :src="games[game].icon" alt="" width="64" height="64" />
    <div>
      <p lang="en">{{ games[game].label }}</p>
      <h1 :id="titleId">{{ games[game].title }}</h1>
      <span class="subtitle">{{ games[game].subtitle }}</span>
    </div>
  </header>
</template>

<style scoped>
.game-header {
  --stripe: var(--site-accent);
  --accent: var(--site-cyan);
  --label: #1466aa;
  --wordmark: #dcecf6;
  position: relative;
  isolation: isolate;
  display: flex;
  align-items: center;
  gap: 20px;
  min-height: 128px;
  padding: 20px 32px;
  overflow: hidden;
  background: var(--site-surface);
  color: var(--site-ink);
  border: 1px solid currentColor;
  border-left: 6px solid var(--stripe);
  box-shadow: 6px 6px 0 var(--accent);
}

.game-header.endfield {
  --stripe: #b1ce22;
  --accent: #d6e87a;
  --label: #586b09;
  --wordmark: #ecf2cb;
  color: #313632;
}

.wordmark {
  position: absolute;
  z-index: -1;
  right: -0.1em;
  bottom: -0.19em;
  text-align: left;
  white-space: nowrap;
  max-width: 74%;
  overflow: hidden;
  color: var(--wordmark);
  font:
    900 168px/1 'Arial Black',
    system-ui,
    sans-serif;
  letter-spacing: 0;
  text-transform: capitalize;
  pointer-events: none;
  user-select: none;
}

img {
  border-radius: 8px;
  object-fit: cover;
}

p {
  margin: 0 0 5px;
  font-size: 12px;
  font-weight: 800;
  line-height: 1.4;
  color: var(--label);
}

h1 {
  margin: 0;
  font-size: 32px;
  line-height: 1.2;
  font-weight: 700;
}

.subtitle {
  display: block;
  margin-top: 5px;
  color: var(--site-muted);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.35;
}

@media (max-width: 700px) {
  .game-header {
    min-height: 96px;
    padding: 14px;
    gap: 12px;
  }

  .wordmark {
    font-size: 128px;
  }

  img {
    width: 48px;
    height: 48px;
  }

  h1 {
    font-size: 24px;
  }

  p {
    font-size: 11px;
  }

  .subtitle {
    margin-top: 3px;
    font-size: 11px;
  }
}

@media (max-width: 360px) {
  h1 {
    font-size: 22px;
  }
}
</style>
