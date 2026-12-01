<script setup>
import { ref, computed, nextTick, onMounted, onBeforeUnmount } from 'vue'
const botName = '小康分身'
const primaryEndpoint = 'https://carrotsoup-xiaokang-homepage-chat.ms.show/api/chat'
const backupEndpoint = 'https://xiaokang-homepage-chat.jadepony8.chatgpt.site/api/chat'
let preferredEndpoint = primaryEndpoint

async function requestAnswer(options) {
  const first = preferredEndpoint
  try {
    return await fetch(first, options)
  } catch (error) {
    // Browser transport failures can be specific to the hostname on this network.
    if (options.signal.aborted || error.name !== 'TypeError') throw error
    const alternate = first === primaryEndpoint ? backupEndpoint : primaryEndpoint
    const response = await fetch(alternate, options)
    if (response.ok) preferredEndpoint = alternate
    return response
  }
}

// ---- 项目自动带路 ----
// 回答文本里提到某个项目 → 自动在气泡下方附上「详情页链接卡」，
// 词条作者不用逐条手写 links；回答里怎么称呼项目（全名/短名/书名号）都能命中。
const PROJECT_LINKS = [
  { re: /Carbon Brain/i, to: '/project/carbon-brain', icon: '🧠', label: 'Carbon Brain' },
  { re: /股票量化/, to: '/project/stock-quant', icon: '📈', label: '股票量化项目' },
  { re: /\bcarrot\b|agent 软件|二次开发/, to: '/project/carrot-agent', icon: '🥕', label: '自己的 Agent 软件' },
  { re: /为官一方/, to: '/project/weiguan-yifang', icon: '🏯', label: '《为官一方》' },
  { re: /TO-DO Panel/i, to: '/project/todo-panel', icon: '📌', label: 'TO-DO Panel' },
]
function autoProjectLinks(text) {
  return PROJECT_LINKS.filter((p) => p.re.test(text)).map(({ re, ...link }) => link)
}

const open = ref(false)
const input = ref('')
const inputEl = ref(null)
const listEl = ref(null)
const typing = ref(false)

// 首访引导：呼吸小点在点开一次前常驻；气泡提示「进站 8 秒窗口 + 悬停/聚焦再现」，
// 点开过一次（localStorage 记住）后整套不再出现——不再全程盖着正文。
const HINT_KEY = 'homepage-bot-seen'
const hintSeen = ref(localStorage.getItem(HINT_KEY) === '1')
const hintWindow = ref(true)
const fabHover = ref(false)
let hintTimer = null
const showBubble = computed(() => !open.value && !hintSeen.value && (hintWindow.value || fabHover.value))
const showHint = computed(() => !open.value && !hintSeen.value)

// 小标「我的数字分身」：向上滚动时展开（圆 + 文字），向下滚动时收成纯圆。
// 阈值 6px 防抖；对话面板开着时永远收起（变 ✕）。
const fabExpanded = ref(true)
let lastScrollY = 0
function onFabScroll() {
  const y = window.scrollY
  const dy = y - lastScrollY
  if (dy > 6) fabExpanded.value = false
  else if (dy < -6) fabExpanded.value = true
  lastScrollY = y
}

// 输入框上方的固定问题栏：能力目录 + 访客最感兴趣 + 八卦类（一行横滚）
// 横滚对触摸天然友好；桌面滚轮在横向有滚动余地时转成横向滚动，不会滚不动。
const quickQuestions = [
  '我可以问什么问题？',
  '他做过哪些项目？',
  '有什么可以试玩的？',
  '他未来有什么打算？',
  '他有什么兴趣爱好？',
  '你在 Carbon Brain 里负责什么？',
]
const quickRef = ref(null)
// 左右箭头状态：只在有横向滚动余地时显示；到边禁用对应箭头
const quickOverflow = ref(false)
const canLeft = ref(false)
const canRight = ref(false)
function updateQuickArrows() {
  const el = quickRef.value
  if (!el) return
  const max = el.scrollWidth - el.clientWidth
  quickOverflow.value = max > 2
  canLeft.value = el.scrollLeft > 2
  canRight.value = el.scrollLeft < max - 2
}
function onQuickScroll() {
  updateQuickArrows()
}
function onQuickWheel(e) {
  const el = quickRef.value
  if (!el) return
  const max = el.scrollWidth - el.clientWidth
  if (max <= 0) return
  e.preventDefault()
  el.scrollLeft += e.deltaY || e.deltaX
  // scrollLeft 直接赋值不会触发 scroll 事件，这里手动同步箭头状态
  updateQuickArrows()
}
function quickScroll(dir) {
  const el = quickRef.value
  if (!el) return
  const step = Math.max(160, Math.round(el.clientWidth * 0.8))
  el.scrollBy({ left: dir * step, behavior: 'smooth' })
}

const messages = ref([{ from: 'bot', text: '我是刘博康的 AI 分身。想了解我的项目、读书笔记或乐队经历，都可以问我。' }])
const history = []
let activeRequest

async function sendText(value) {
  const question = value.trim()
  if (!question || typing.value) return
  typing.value = true
  input.value = ''
  messages.value.push({ from: 'me', text: question })
  scrollToEnd()
  activeRequest = new AbortController()
  const timer = setTimeout(() => activeRequest?.abort(), 48000)
  const turn = { role: 'user', content: question }
  try {
    const result = await requestAnswer({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [...history, turn] }),
      signal: activeRequest.signal,
      credentials: 'omit',
    })
    if (result.status === 429) throw new Error('服务暂时繁忙，请稍后重试。')
    if (!result.ok) throw new Error('问答服务暂时无法生成回复，请稍后重试。')
    const { answer, links } = await result.json()
    if (typeof answer !== 'string' || !answer.trim()) throw new Error('模型没有返回回答，请重试。')
    const cards = (Array.isArray(links) ? links : []).filter(l =>
      typeof l?.label === 'string' && /^\/(?:$|about$|project\/[a-z0-9-]+$|knowledge\/note\/[a-z0-9-]+$)/.test(l.to))
    const targets = new Set(cards.map(l => l.to))
    messages.value.push({ from: 'bot', text: answer, ready: true,
      links: [...cards, ...autoProjectLinks(answer).filter(l => !targets.has(l.to))] })
    history.push(turn, { role: 'assistant', content: answer.slice(0, 1600) })
    if (history.length > 6) history.splice(0, 2)
  } catch (error) {
    let text = '浏览器未能连接问答服务，请稍后重试。'
    if (error.name === 'AbortError') text = '等待回复超时，请重试。'
    if (error.name === 'Error') text = error.message
    messages.value.push({ from: 'bot', text, retry: question })
  } finally {
    clearTimeout(timer)
    activeRequest = null
    typing.value = false
    scrollToEnd()
  }
}

async function scrollToEnd() {
  await nextTick()
  if (listEl.value) listEl.value.scrollTop = listEl.value.scrollHeight
}

async function toggle() {
  open.value = !open.value
  if (!hintSeen.value) {
    hintSeen.value = true
    try {
      localStorage.setItem(HINT_KEY, '1')
    } catch {
      /* 隐私模式下 localStorage 可能不可用，忽略 */
    }
  }
  if (open.value) {
    await nextTick()
    updateQuickArrows()
    inputEl.value?.focus()
  }
}

function onKeydown(e) {
  if (e.key === 'Escape' && open.value) open.value = false
}
onMounted(() => {
  document.addEventListener('keydown', onKeydown)
  lastScrollY = window.scrollY
  window.addEventListener('scroll', onFabScroll, { passive: true })
  hintTimer = setTimeout(() => {
    hintWindow.value = false
  }, 8000)
})
onBeforeUnmount(() => {
  clearTimeout(hintTimer)
  window.removeEventListener('scroll', onFabScroll)
  document.removeEventListener('keydown', onKeydown)
  activeRequest?.abort()
})
</script>

<template>
  <!-- 悬浮按钮 -->
  <button
    type="button"
    class="bot-fab"
    :aria-expanded="open"
    aria-controls="bot-panel"
    :aria-label="open ? '关闭数字分身对话' : '和数字分身聊聊'"
    @click="toggle"
    @mouseenter="fabHover = true"
    @mouseleave="fabHover = false"
    @focus="fabHover = true"
    @blur="fabHover = false"
  >
    <span aria-hidden="true">{{ open ? '✕' : '💬' }}</span>
    <!-- 小标：向上滚动展开、向下滚动收成纯圆（对话开着时始终收起） -->
    <span class="bot-fab-label" :class="{ on: fabExpanded && !open }">我的数字分身</span>
    <!-- 首访呼吸引导点 -->
    <span v-if="showHint" class="bot-fab-dot" aria-hidden="true"></span>
  </button>

  <!-- 首访气泡提示（8 秒窗口/悬停再现；点开一次后不再出现） -->
  <Transition name="bot-tip">
    <div v-if="showBubble" class="bot-tip" role="status">
      点我聊聊数字分身 🥕
      <span class="bot-tip-arrow" aria-hidden="true"></span>
    </div>
  </Transition>

  <!-- 对话面板 -->
  <Transition name="bot-pop">
    <section
      v-if="open"
      id="bot-panel"
      class="bot-panel"
      role="dialog"
      :aria-label="`与${botName}对话`"
    >
      <header class="bot-head">
        <span class="bot-avatar" aria-hidden="true">🥕</span>
        <div>
          <p class="bot-name">{{ botName }}</p>
          <p class="bot-tag">AI 对话 · 问题及近期对话会发送给云端模型</p>
        </div>
      </header>

      <div ref="listEl" class="bot-list" aria-live="polite">
        <div
          v-for="(m, i) in messages"
          :key="i"
          class="bot-msg"
          :class="m.from === 'me' ? 'from-me' : 'from-bot'"
        >
          <p class="bot-bubble">
            {{ m.text }}
          </p>

          <!-- 站内跳转链接卡（打完字才显示）：提到项目时自动带路 -->
          <div v-if="m.ready && m.links && m.links.length" class="bot-links">
            <RouterLink
              v-for="l in m.links"
              :key="l.to"
              :to="l.to"
              class="bot-link-btn"
              @click="open = false"
              ><span class="bot-link-icon" aria-hidden="true">{{ l.icon || '🔗' }}</span
              >{{ l.label }}<span class="bot-link-arrow" aria-hidden="true">→</span></RouterLink
            >
          </div>

          <button v-if="m.retry" type="button" class="bot-chip" :disabled="typing" @click="sendText(m.retry)">重试</button>
        </div>
        <p v-if="typing" class="bot-bubble" role="status">正在查资料并回答…</p>
      </div>

      <!-- 固定问题栏：点一下直接发问（左右箭头/滚轮/触摸均可横滑） -->
      <div class="bot-quick-wrap">
        <button
          v-if="quickOverflow"
          type="button"
          class="quick-arrow"
          :disabled="!canLeft"
          aria-label="向左滚动更多问题"
          @click="quickScroll(-1)"
        >‹</button>
        <div ref="quickRef" class="bot-quick" aria-label="预设问题" role="group" @wheel="onQuickWheel" @scroll="onQuickScroll">
          <button
            v-for="q in quickQuestions"
            :key="q"
            type="button"
            class="bot-chip bot-quick-chip"
            :class="{ 'bot-quick-main': q === '我可以问什么问题？' }"
            :disabled="typing"
            @click="sendText(q)"
          >
            {{ q }}
          </button>
        </div>
        <button
          v-if="quickOverflow"
          type="button"
          class="quick-arrow"
          :disabled="!canRight"
          aria-label="向右滚动更多问题"
          @click="quickScroll(1)"
        >›</button>
      </div>

      <form class="bot-input" @submit.prevent="sendText(input)">
        <input
          ref="inputEl"
          v-model="input"
          type="text"
          placeholder="问点什么…"
          aria-label="输入想问的问题"
          maxlength="400"
        />
        <button type="submit" class="bot-send" :disabled="typing || !input.trim()" aria-label="发送">➤</button>
      </form>
    </section>
  </Transition>
</template>

<style scoped>
.bot-fab {
  position: fixed;
  right: 24px;
  bottom: 92px; /* 回顶按钮在 28px，分身叠在它上方 */
  display: flex;
  align-items: center;
  justify-content: center; /* 收缩成圆时 emoji 必须在圆心 */
  min-width: 52px;
  width: auto;
  height: 52px;
  padding: 0;
  border-radius: 999px; /* 圆形（收起）/ 胶囊（展开） */
  border: none;
  background: var(--color-green);
  color: #fff;
  font-size: 1.35rem;
  cursor: pointer;
  box-shadow: 0 8px 22px rgba(46, 125, 79, 0.4);
  z-index: 90;
  transition: transform 0.15s;
}
/* 小标「我的数字分身」：向上滚动展开、向下滚动收成纯圆 */
.bot-fab-label {
  max-width: 0;
  opacity: 0;
  overflow: hidden;
  white-space: nowrap;
  font-size: 0.85rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  transition: max-width 0.38s var(--ease, ease), opacity 0.3s ease, margin 0.38s var(--ease, ease);
}
.bot-fab-label.on {
  max-width: 130px;
  opacity: 1;
  margin: 0 18px 0 7px;
}
.bot-fab:hover {
  transform: translateY(-3px);
}
/* 首访呼吸引导点：小圆点缓慢扩散两圈，点开一次后消失 */
.bot-fab-dot {
  position: absolute;
  top: 3px;
  right: 2px;
  width: 13px;
  height: 13px;
  border-radius: 50%;
  background: #ffd166;
  border: 2px solid #fff;
  animation: fabPulse 2.4s var(--ease) infinite;
  pointer-events: none;
}
@keyframes fabPulse {
  0% {
    box-shadow: 0 0 0 0 rgba(255, 209, 102, 0.7);
  }
  70% {
    box-shadow: 0 0 0 12px rgba(255, 209, 102, 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(255, 209, 102, 0);
  }
}
/* 首访气泡：FAB 左侧的小提示，带指向箭头 */
.bot-tip {
  position: fixed;
  right: 92px;
  bottom: 108px;
  z-index: 90;
  max-width: 210px;
  padding: 10px 14px;
  border-radius: 12px;
  background: var(--color-surface-2);
  border: 1px solid var(--color-border);
  color: var(--color-text);
  font-size: 0.85rem;
  font-weight: 600;
  box-shadow: var(--shadow-soft);
}
.bot-tip-arrow {
  position: absolute;
  right: -7px;
  top: 50%;
  width: 12px;
  height: 12px;
  transform: translateY(-50%) rotate(45deg);
  background: var(--color-surface-2);
  border-top: 1px solid var(--color-border);
  border-right: 1px solid var(--color-border);
}
.bot-tip-enter-active,
.bot-tip-leave-active {
  transition: opacity 0.3s, transform 0.3s;
}
.bot-tip-enter-from,
.bot-tip-leave-to {
  opacity: 0;
  transform: translateX(8px);
}
@media (prefers-reduced-motion: reduce) {
  .bot-fab-dot {
    animation: none;
  }
}
.bot-panel {
  position: fixed;
  right: 24px;
  bottom: 158px;
  z-index: 95;
  width: min(380px, calc(100vw - 32px));
  height: min(520px, calc(100dvh - 200px));
  display: flex;
  flex-direction: column;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
  overflow: hidden;
}
.bot-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-surface-2);
}
.bot-avatar {
  font-size: 1.5rem;
}
.bot-name {
  font-weight: 700;
  font-size: 0.95rem;
}
.bot-tag {
  font-size: 0.72rem;
  color: var(--color-text-muted);
}
.bot-list {
  flex: 1;
  overflow-y: auto;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.bot-msg {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 88%;
}
.from-me {
  align-self: flex-end;
  align-items: flex-end;
}
.from-bot {
  align-self: flex-start;
}
.bot-bubble {
  margin: 0;
  padding: 10px 14px;
  border-radius: 14px;
  font-size: 0.92rem;
  line-height: 1.7;
  white-space: pre-wrap;
}
.from-me .bot-bubble {
  background: var(--color-primary);
  color: var(--color-on-primary);
  border-bottom-right-radius: 4px;
}
.from-bot .bot-bubble {
  background: var(--color-surface-2);
  border: 1px solid var(--color-border);
  border-bottom-left-radius: 4px;
}
.bot-caret {
  color: var(--color-green);
  animation: caret-blink 0.8s steps(2) infinite;
}
@keyframes caret-blink {
  50% {
    opacity: 0;
  }
}
.bot-suggest,
.bot-links {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.bot-chip {
  border: 1px solid var(--color-green);
  color: var(--color-green);
  background: none;
  border-radius: 999px;
  padding: 6px 12px;
  font-size: 0.8rem;
  cursor: pointer;
  min-height: 32px;
}
.bot-chip:hover {
  background: color-mix(in srgb, var(--color-green) 12%, transparent);
}
.bot-link-btn {
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text);
  border-radius: 12px;
  padding: 7px 12px;
  font-size: 0.8rem;
  text-decoration: none;
  min-height: 34px;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  transition: border-color 0.15s, color 0.15s, transform 0.15s;
}
.bot-link-btn:hover {
  border-color: var(--color-green);
  color: var(--color-green);
  transform: translateY(-1px);
}
.bot-link-icon {
  font-size: 0.95rem;
  line-height: 1;
}
.bot-link-arrow {
  color: var(--color-text-muted);
  font-size: 0.75rem;
  transition: color 0.15s;
}
.bot-link-btn:hover .bot-link-arrow {
  color: var(--color-green);
}
.bot-quick-wrap {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 10px 12px 0;
}
.quick-arrow {
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 1px solid var(--color-border);
  background: var(--color-surface-2, #fff);
  color: var(--color-text);
  font-size: 1.1rem;
  line-height: 1;
  cursor: pointer;
  transition: opacity 0.15s, border-color 0.15s, color 0.15s;
}
.quick-arrow:hover:not(:disabled) {
  border-color: var(--color-green);
  color: var(--color-green);
}
.quick-arrow:disabled {
  opacity: 0.3;
  cursor: default;
}
.bot-quick {
  flex: 1;
  min-width: 0;
  display: flex;
  gap: 6px;
  overflow-x: auto;
  scrollbar-width: none;
  overscroll-behavior-x: contain;
  padding: 0 2px 2px;
}
.bot-quick::-webkit-scrollbar {
  display: none;
}
.bot-quick-chip {
  flex-shrink: 0;
  white-space: nowrap;
}
.bot-quick-main {
  background: var(--color-green);
  color: #fff;
}
.bot-quick-main:hover {
  background: var(--color-green);
  color: #fff;
}
.bot-input {
  display: flex;
  gap: 8px;
  padding: 10px 12px;
  border-top: 1px solid var(--color-border);
}
.bot-input input {
  flex: 1;
  border: 1px solid var(--color-border);
  border-radius: 999px;
  padding: 10px 16px;
  font-size: 0.92rem;
  background: var(--color-bg);
  color: var(--color-text);
  min-height: 44px;
}
.bot-send {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: none;
  background: var(--color-green);
  color: #fff;
  font-size: 1rem;
  cursor: pointer;
  flex-shrink: 0;
}
.bot-pop-enter-active,
.bot-pop-leave-active {
  transition: opacity 0.25s, transform 0.25s;
}
.bot-pop-enter-from,
.bot-pop-leave-to {
  opacity: 0;
  transform: translateY(12px);
}
@media (max-width: 768px) {
  .bot-fab {
    right: 16px;
    bottom: 92px;
  }
  .bot-panel {
    right: 16px;
    bottom: 156px;
    width: calc(100vw - 32px);
    height: min(480px, calc(100dvh - 190px));
  }
}
</style>
