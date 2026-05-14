<template>
  <div class="admin-voice-container">
    <div class="page-header page-header--simple"></div>
    <div class="two-columns">
      <div class="left-column">
        <div class="rating-card">
          <h3>Личная статистика</h3>
          <div class="summary-grid">
            <div class="summary-item">
              <div class="summary-label">Всего слов</div>
              <div class="summary-value">{{ summary.wordsTotal }}</div>
            </div>
            <div class="summary-item">
              <div class="summary-label">Слов за сегодня</div>
              <div class="summary-value">{{ summary.wordsToday }}</div>
            </div>
            <div class="summary-item">
              <div class="summary-label">Всего предложений</div>
              <div class="summary-value">{{ summary.tasksTotal }}</div>
            </div>
            <div class="summary-item">
              <div class="summary-label">Предложений за сегодня</div>
              <div class="summary-value">{{ summary.tasksToday }}</div>
            </div>
          </div>
        </div>

        <!-- Голосовые уроки -->
        <div class="rating-card voice-stats">
          <h3>Разговорная практика</h3>
          <div class="voice-average">
            <span class="label">Средний уровень прохождения голосовых уроков:</span>
            <strong :class="getVoiceGradeClass(voiceAverage)">{{ voiceAverage }}%</strong>
          </div>
          <p class="voice-hint"></p>
        </div>

        <!-- Общий рейтинг -->
        <div class="rating-card">
          <h3>Общий рейтинг</h3>
          <div class="rating-controls">
            <button
              type="button"
              @click="setWeekLeaderboard"
              class="rating-btn"
              :class="{ active: leaderboardPeriod === 'week' }"
            >
              За неделю
            </button>
            <button
              type="button"
              @click="setAllLeaderboard"
              class="rating-btn"
              :class="{ active: leaderboardPeriod === 'all' }"
            >
              Всё время
            </button>
          </div>
          <div class="leaderboards">
            <div class="leaderboard-block">
              <div class="leaderboard-title">Слова</div>
              <table class="rating-table">
                <thead>
                  <tr><th>Имя</th><th class="center">Кол-во</th><th class="center">Кол-во/день</th></tr>
                </thead>
                <tbody>
                  <tr v-for="stat in dictionariesStatistics" :key="stat.name">
                    <td>{{ stat.name }}</td>
                    <td class="center">{{ stat.count }}</td>
                    <td class="center">{{ stat.perDay }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div class="leaderboard-block">
              <div class="leaderboard-title">Предложения</div>
              <table class="rating-table">
                <thead>
                  <tr><th>Имя</th><th class="center">Кол-во</th><th class="center">Кол-во/день</th></tr>
                </thead>
                <tbody>
                  <tr v-for="stat in lessonsStatistics" :key="stat.name">
                    <td>{{ stat.name }}</td>
                    <td class="center">{{ stat.count }}</td>
                    <td class="center">{{ stat.perDay }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <!-- Правая колонка - графики -->
      <div class="right-column">
        <div class="chart-card">
          <h3>Личная статистика по словам</h3>
          <div class="chart-container">
            <canvas ref="lexiconChart"></canvas>
          </div>
        </div>
        <div class="chart-card">
          <h3>Личная статистика по предложениям</h3>
          <div class="chart-container">
            <canvas ref="grammarChart"></canvas>
          </div>
        </div>
      </div>
    </div>

    <section class="achievements-section">
      <h3>Достижения</h3>
      <p class="achievements-hint">Награды разблокируются при росте статистики по словам и грамматике</p>
      <div class="achievements-grid">
        <div
          v-for="ach in achievements"
          :key="ach.id"
          class="achievement-item"
          :class="{ unlocked: ach.unlocked, locked: !ach.unlocked }"
          :title="ach.name"
        >
          <div class="achievement-icon">
            <img
              :src="getAchievementImageSrc(ach)"
              :alt="ach.name"
              class="achievement-img"
              loading="lazy"
              @error="handleImageError(ach.id)"
            />
          </div>
          <span class="achievement-name">{{ ach.name }}</span>
        </div>
      </div>
    </section>

    <!-- Модальное окно для ошибок -->
    <ErrorWindow ref="errorModal" />
  </div>
</template>

<script setup>
import { ref, onMounted, nextTick, watch, onUnmounted } from 'vue'
import { Chart, registerables } from 'chart.js'
import ErrorWindow from '../windows/ErrorWindow.vue'
import {
  normalizeClientAchievementImageUrl,
  notifyAchievementsFromServerList
} from '../../utils/achievementNotify.js'
Chart.register(...registerables)

// -главная: статистика и графики
const errorModal = ref(null)
const showError = (msg) => errorModal.value?.open(msg)

const voiceAverage = ref(0)
const summary = ref({ wordsTotal: 0, tasksTotal: 0, wordsToday: 0, tasksToday: 0 })
const leaderboardPeriod = ref('week')
const dictionariesStatistics = ref([])
const lessonsStatistics = ref([])

const wordsByDay = ref([])
const tasksByDay = ref([])
const graphLabels = ref([])

const lexiconChart = ref(null)
const grammarChart = ref(null)
let lexiconChartInstance = null
let grammarChartInstance = null

const achievements = ref([])
const achievementImageFailedIds = ref(new Set())
const fallbackAchievementIcon =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="%23e0e7ef"/><path d="M32 12l6.5 13.3 14.7 2.1-10.6 10.3 2.5 14.6L32 45.4 18.9 52.3l2.5-14.6L10.8 27.4l14.7-2.1z" fill="%23f4b400"/></svg>'

const currentUserId = () => localStorage.getItem('currentUserId')

const getVoiceGradeClass = (grade) => {
  if (grade >= 80) return 'grade-good'
  if (grade >= 50) return 'grade-middle'
  return 'grade-bad'
}

const setWeekLeaderboard = () => { leaderboardPeriod.value = 'week' }
const setAllLeaderboard = () => { leaderboardPeriod.value = 'all' }

const loadLexiconLeaderboard = async () => {
  try {
    const res = await fetch(`/api/statistics/leaderboard?type=words&period=${leaderboardPeriod.value}`)
    dictionariesStatistics.value = (await res.json()) || []
  } catch {
    dictionariesStatistics.value = []
  }
}

const loadGrammarLeaderboard = async () => {
  try {
    const res = await fetch(`/api/statistics/leaderboard?type=tasks&period=${leaderboardPeriod.value}`)
    lessonsStatistics.value = (await res.json()) || []
  } catch {
    lessonsStatistics.value = []
  }
}

const loadSummary = async () => {
  const uid = currentUserId()
  if (!uid) return
  try {
    const res = await fetch(`/api/statistics/summary/${uid}`)
    if (!res.ok) throw new Error()
    const data = await res.json()
    summary.value = {
      wordsTotal: data.wordsTotal || 0,
      tasksTotal: data.tasksTotal || 0,
      wordsToday: data.wordsToday || 0,
      tasksToday: data.tasksToday || 0
    }
  } catch {
    summary.value = { wordsTotal: 0, tasksTotal: 0, wordsToday: 0, tasksToday: 0 }
  }
}

const loadGraph = async () => {
  const uid = currentUserId()
  if (!uid) return
  try {
    const res = await fetch(`/api/statistics/graph/${uid}`)
    if (!res.ok) throw new Error()
    const data = await res.json()
    wordsByDay.value = data.wordsByDay || []
    tasksByDay.value = data.tasksByDay || []
    graphLabels.value = data.labels || []
  } catch {
    wordsByDay.value = []
    tasksByDay.value = []
    graphLabels.value = []
  }
}

const loadVoiceAverage = async () => {
  const uid = currentUserId()
  if (!uid) return
  try {
    const res = await fetch(`/api/voice/average/${uid}`)
    const data = await res.json()
    voiceAverage.value = data.average || 0
  } catch {
    voiceAverage.value = 0
  }
}

const loadAchievements = async () => {
  const uid = currentUserId()
  if (!uid) {
    achievements.value = []
    return
  }
  try {
    const res = await fetch(`/api/achievements/user/${uid}`)
    const newAchievements = (await res.json()) || []
    notifyAchievementsFromServerList(uid, newAchievements)
    achievements.value = newAchievements
  } catch {
    achievements.value = []
  }
}

const handleImageError = (id) => {
  console.warn('Не удалось загрузить картинку достижения', id)
  const next = new Set(achievementImageFailedIds.value)
  next.add(id)
  achievementImageFailedIds.value = next
}

const getAchievementImageSrc = (ach) => {
  if (achievementImageFailedIds.value.has(ach.id)) return fallbackAchievementIcon
  const raw = String(ach?.photoPath ?? (ach && ach.PhotoPath) ?? '').trim()
  if (!raw) return fallbackAchievementIcon
  if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('data:')) return raw
  const n = normalizeClientAchievementImageUrl(raw)
  return n || fallbackAchievementIcon
}

const renderCharts = () => {
  if (!lexiconChart.value || !grammarChart.value) return
  if (lexiconChartInstance) lexiconChartInstance.destroy()
  if (grammarChartInstance) grammarChartInstance.destroy()

  let labels = [...graphLabels.value]
  let w = [...wordsByDay.value]
  let t = [...tasksByDay.value]

  if (labels.length === 0) {
    const today = new Date()
    today.setHours(0,0,0,0)
    labels = []
    for (let i = 0; i < 14; i++) {
      const d = new Date(today)
      d.setDate(today.getDate() - (14 - i - 1))
      labels.push(d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }))
    }
  }
  while (w.length < labels.length) w.push(0)
  while (t.length < labels.length) t.push(0)

  lexiconChartInstance = new Chart(lexiconChart.value, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Правильных ответов (слова)',
        data: w.slice(0, labels.length),
        borderColor: '#EA1A86',
        backgroundColor: 'rgba(234,26,134,0.10)',
        tension: 0.4,
        fill: true
      }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'top' } }, scales: { y: { beginAtZero: true } } }
  })

  grammarChartInstance = new Chart(grammarChart.value, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Правильных ответов (предложения)',
        data: t.slice(0, labels.length),
        backgroundColor: '#C3FF00',
        borderRadius: 8
      }]
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'top' } }, scales: { y: { beginAtZero: true } } }
  })
}

const refreshDashboard = async () => {
  await loadSummary()
  await loadGraph()
  await loadLexiconLeaderboard()
  await loadGrammarLeaderboard()
  await loadVoiceAverage()
  await loadAchievements()
  await nextTick()
  renderCharts()
}

// -опрос достижений раз в 10 с
let intervalId = null

onMounted(() => {
  refreshDashboard()
  intervalId = setInterval(() => {
    loadAchievements()
  }, 10000)
})

onUnmounted(() => {
  if (intervalId) clearInterval(intervalId)
})

watch(leaderboardPeriod, async () => {
  await loadLexiconLeaderboard()
  await loadGrammarLeaderboard()
})
</script>

<style scoped>
.two-columns {
  display: flex;
  gap: 24px;
}
.left-column {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.right-column {
  width: 450px;
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.rating-card {
  background: white;
  border-radius: 20px;
  padding: 20px;
  box-shadow: 0 4px 20px rgba(0,0,0,0.08);
}
.rating-card h3 {
  font-size: 16px;
  font-weight: 600;
  color: var(--text);
  margin-bottom: 16px;
  text-align: center;
}
.rating-controls {
  display: flex;
  gap: 10px;
  justify-content: center;
  margin-bottom: 16px;
}
.rating-btn {
  padding: 6px 16px;
  background: transparent;
  border: 1px solid #000;
  border-radius: 20px;
  font-size: 13px;
  cursor: pointer;
  transition: all 0.3s;
}
.rating-btn.active {
  background: var(--active);
  color: white;
  border: 0cm;
}
.rating-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
.rating-table th {
  text-align: left;
  padding: 8px;
  background: #f8f9fa;
  color: var(--muted-text);
  font-weight: 500;
}
.rating-table td {
  padding: 6px 8px;
  border-bottom: 1px solid #f0f0f0;
}
.rating-table td.center {
  text-align: center;
}

.leaderboards {
  display: grid;
  grid-template-columns: 1fr;
  gap: 14px;
}
.leaderboard-title {
  font-size: 12px;
  font-weight: 700;
  color: var(--text);
  margin: 6px 0 10px;
}

.summary-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.summary-item {
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 12px;
}
.summary-label {
  font-size: 12px;
  color: var(--muted-text);
  margin-bottom: 6px;
}
.summary-value {
  font-size: 22px;
  font-weight: 700;
  color: var(--text);
}
.chart-card {
  background: white;
  border-radius: 20px;
  padding: 20px;
  box-shadow: 0 4px 20px rgba(0,0,0,0.08);
}
.chart-card h3 {
  font-size: 16px;
  font-weight: 600;
  color: var(--text);
  margin-bottom: 16px;
  text-align: center;
}
.chart-container {
  height: 200px;
  position: relative;
}
.achievements-section {
  margin-top: 28px;
  background: white;
  border-radius: 20px;
  padding: 22px 24px 28px;
  box-shadow: 0 4px 20px rgba(0,0,0,0.08);
}
.achievements-section h3 {
  font-size: 17px;
  font-weight: 600;
  color: #2c3e50;
  margin-bottom: 8px;
  text-align: center;
}
.achievements-hint {
  font-size: 12px;
  color: #888;
  text-align: center;
  margin-bottom: 18px;
}
.achievements-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 14px 18px;
  justify-content: center;
}
.achievement-item {
  text-align: center;
  width: 92px;
  transition: transform 0.2s, opacity 0.2s;
}
.achievement-item.locked {
  opacity: 0.42;
  filter: grayscale(1);
}
.achievement-item.unlocked {
  opacity: 1;
  filter: none;
}
.achievement-item.unlocked .achievement-icon {
  box-shadow: 0 0 0 2px rgba(0,188,212,0.45);
}
.achievement-item:hover {
  transform: translateY(-3px);
}
.achievement-icon {
  width: 56px;
  height: 56px;
  margin: 0 auto 8px;
  background: linear-gradient(145deg, #f8f9fa, #eef1f4);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}
.achievement-img {
  width: 40px;
  height: 40px;
  object-fit: contain;
  display: block;
}
.achievement-name {
  font-size: 10px;
  color: #555;
  display: block;
  line-height: 1.25;
  hyphens: auto;
}
.voice-stats {
  background: #fff;
}
.voice-average {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 18px;
  margin: 15px 0;
  padding: 10px;
  background: white;
  border-radius: 40px;
}
.voice-average .label {
  font-weight: 500;
  color: #2c3e50;
}
.voice-average strong {
  font-size: 28px;
  font-weight: bold;
}
.voice-average .grade-good { color: #000; }
.voice-average .grade-middle { color: #000; }
.voice-average .grade-bad { color: #000; }
.voice-hint {
  font-size: 11px;
  color: var(--muted-text);
  text-align: center;
  margin-top: 8px;
}
</style>