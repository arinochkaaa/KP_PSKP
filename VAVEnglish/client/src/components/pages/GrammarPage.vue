<template>
  <div class="admin-voice-container">
    <div class="page-header page-header--simple">
      <h2>Грамматика</h2>
    </div>
    <div class="grammar-container">
    <div class="grammar-layout">
      <!-- Левая колонка: Теория и прогресс -->
      <div class="theory-column">
        <div class="theory-card">
          <div class="theory-header">
            <h3> Теория урока</h3>
            <div class="progress-badge">
              <img class="ui-icon" src="/resources/free-icon-font-check-circle.png" alt="progress" />
              <span>{{ completedPercent }}% выполнено</span>
            </div>
          </div>
          <div class="theory-content">{{ theory }}</div>
        </div>

        <div class="stats-card">
          <div class="stat-item">
            <span class="stat-label">Проходной балл:</span>
            <span class="stat-value">{{ currentLessonPassing }}%</span>
          </div>
          <div class="stat-item">
            <span class="stat-label">Выполнено заданий:</span>
            <span class="stat-value">{{ completedTasks }}/{{ totalTasks }}</span>
          </div>
          <div class="progress-bar-container">
            <div class="progress-bar" :style="{ width: completedPercent + '%' }"></div>
          </div>
          <div v-if="!isPassingReached && selectedLesson" class="locked-message">
            <img class="ui-icon" src="/resources/free-icon-padlock.png" alt="locked" />
            <span>Для перехода к следующему уроку нужно набрать {{ selectedLesson.passingPercent }}%</span>
          </div>
        </div>
      </div>

      <!-- Правая колонка: Игровой процесс -->
      <div class="game-column">
        <div class="game-card">
          <div class="game-header">
            <h3>{{ currentLessonName }}</h3>
            <div class="task-counter">Задание {{ currentTaskIndex + 1 }} из {{ totalTasks }}</div>
          </div>

          <div class="sentence-section">
            <button @click="listenText" class="audio-btn" title="Озвучить">
              <img class="ui-icon" src="/resources/free-icon-font-volume.png" alt="Озвучить" />
            </button>
            <div class="sentence-text">{{ textToTranslate }}</div>
          </div>

          <div class="answer-section">
            <div class="answer-area collected">
              <div class="area-label">Собранный ответ:</div>
              <div class="words-container">
                <button
                  v-for="(btn, idx) in finalAnswerButtons"
                  :key="idx"
                  @click="refuseAnswer(btn)"
                  class="word-btn answer"
                >
                  {{ btn.content }}
                </button>
              </div>
            </div>

            <div class="answer-area available">
              <div class="area-label">Доступные слова:</div>
              <div class="words-container">
                <button
                  v-for="(btn, idx) in initialAnswerButtons"
                  :key="idx"
                  @click="submitAnswer(btn)"
                  class="word-btn"
                >
                  {{ btn.content }}
                </button>
              </div>
            </div>
          </div>

          <button @click="checkAnswer" class="btn-check-answer" :disabled="isLessonCompleted">
            <span v-if="isLessonCompleted">Урок пройден!</span>
            <span v-else>Проверить ответ</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Список уроков (снизу) -->
    <div class="lessons-section">
      <h4> Все уроки</h4>
      <div class="lessons-grid">
        <div
          v-for="(lesson, index) in lessonsView"
          :key="lesson.id"
          @click="selectLesson(lesson, index)"
          :class="['lesson-card', { 
            active: selectedLesson?.id === lesson.id,
            locked: !isLessonAccessible(index),
            completed: isLessonCompletedById(lesson.id)
          }]"
        >
          <div class="lesson-icon">
            <img 
              v-if="!isLessonAccessible(index)" 
              class="ui-icon" 
               src="/resources/free-icon-padlock.png"
              alt="locked" 
            />
            <img 
              v-else-if="isLessonCompletedById(lesson.id)" 
              class="ui-icon" 
              src="/resources/free-icon-font-check-circle.png" 
              alt="completed" 
            />
            <span v-else class="lesson-number">{{ index + 1 }}</span>
          </div>
          <div class="lesson-info">
            <span class="lesson-name">{{ lesson.name }}</span>
            <div class="lesson-meta">
              <span class="lesson-passing">Проходной: {{ lesson.passingPercent }}%</span>
              <span v-if="lessonProgress[lesson.id]" class="lesson-completed">
                {{ lessonProgress[lesson.id] }}%
              </span>
            </div>
          </div>
          <div v-if="isLessonAccessible(index)" class="lesson-status">
            <img 
              v-if="isLessonCompletedById(lesson.id)" 
              class="ui-icon" 
              src="/resources/free-icon-font-check-circle.png" 
              alt="done" 
            />
            <span v-else class="status-dot"></span>
          </div>
        </div>
      </div>
    </div>

    <ErrorWindow ref="errorModal" />
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, watch, computed } from 'vue'
import ErrorWindow from '../windows/ErrorWindow.vue'
import { notifyAchievementsFromServerList } from '../../utils/achievementNotify.js'
import { applyBestVoice } from '../../utils/speech.js'

// -грамматика
const statistics = ref('')
const textToTranslate = ref('')
const theory = ref('')
const finalAnswerButtons = ref([])
const initialAnswerButtons = ref([])
const lessonsView = ref([])
const selectedLesson = ref(null)
const selectedLessonIndex = ref(-1)
const modeLearningTasks = ref(1) // 0 ru, 1 en, 2 mix
const lessonTotalTasks = ref({})

const errorModal = ref(null)
const showError = (msg) => errorModal.value?.open(msg, { title: 'Ошибка', type: 'error' })
const showSuccess = (msg) => errorModal.value?.open(msg, { title: 'Успех', type: 'success' })

const lessonProgress = ref({})
const lessonCompletedTasks = ref({})

let currentTask = null
let currentTaskIndex = 0
let tasksList = []
let correctAnswer = ''
let speechSynthesis = null

const currentLessonName = computed(() => selectedLesson.value?.name || '')
const currentLessonPassing = computed(() => selectedLesson.value?.passingPercent || 50)
const totalTasks = computed(() => {
  const lessonId = selectedLesson.value?.id
  return lessonTotalTasks.value[lessonId] || 0
})
const completedTasks = computed(() => lessonCompletedTasks.value[selectedLesson.value?.id] || 0)
const completedPercent = computed(() => {
  if (totalTasks.value === 0) return 0
  return Math.round((completedTasks.value / totalTasks.value) * 100)
})
const isPassingReached = computed(() => completedPercent.value >= currentLessonPassing.value)
const isLessonCompleted = computed(() => totalTasks.value > 0 && completedTasks.value >= totalTasks.value)
const lessonUnlockNotified = ref({})

const currentUserId = () => localStorage.getItem('currentUserId')

const loadUserSettings = async () => {
  const uid = currentUserId()
  if (!uid) return
  
  try {
    const res = await fetch(`/api/auth/user/${uid}/settings`)
    const data = await res.json()
    if (data.success && data.settings) {
      modeLearningTasks.value = data.settings.modeLearningTasks ?? 1
      console.log('Режим обучения грамматике:', modeLearningTasks.value)
    }
  } catch (error) {
    console.error('Ошибка загрузки настроек:', error)
  }
}
const isLessonAccessible = (index) => {
  if (index === 0) return true
  const prevLesson = lessonsView.value[index - 1]
  if (!prevLesson) return true
  const prevProgress = lessonProgress.value[prevLesson.id] || 0
  return prevProgress >= prevLesson.passingPercent
}

const isLessonCompletedById = (lessonId) => {
  const progress = lessonProgress.value[lessonId] || 0
  const lesson = lessonsView.value.find(l => l.id === lessonId)
  return progress >= (lesson?.passingPercent || 100)
}

const getLessonTasksCount = async (lessonId) => {
  try {
    const res = await fetch(`/api/lessons/${lessonId}/tasks`)
    const data = await res.json()
    return Array.isArray(data) ? data.length : 0
  } catch (e) {
    console.error('Ошибка получения количества заданий:', e)
    return 0
  }
}

const loadAllLessonsProgress = async () => {
  const uid = currentUserId()
  if (!uid) return
  
  for (const lesson of lessonsView.value) {
    try {
      const tasksRes = await fetch(`/api/lessons/${lesson.id}/tasks`)
      const tasksData = await tasksRes.json()
      const total = Array.isArray(tasksData) ? tasksData.length : 0
      lessonTotalTasks.value[lesson.id] = total

      const res = await fetch(`/api/lessons/${lesson.id}/completed-count?userId=${uid}`)
      const data = await res.json()
      const completed = data.count || 0
      lessonCompletedTasks.value[lesson.id] = completed
      
      const percent = total > 0 ? Math.round((completed / total) * 100) : 0
      lessonProgress.value[lesson.id] = percent
      
      console.log(`Урок ${lesson.id}: ${completed}/${total} (${percent}%)`)
    } catch (e) {
      console.error('Ошибка загрузки прогресса урока:', e)
    }
  }
}

const selectLesson = async (lesson, index) => {
  if (!isLessonAccessible(index)) {
    showError(`Сначала пройдите предыдущий урок (нужно набрать ${lessonsView.value[index - 1]?.passingPercent}%)`)
    return
  }
  
  if (selectedLesson.value?.id === lesson.id) return
  
  selectedLesson.value = lesson
  selectedLessonIndex.value = index
  await syncLessonView()
}

const loadLessons = async () => {
  const uid = currentUserId()
  if (!uid) {
    lessonsView.value = []
    return
  }
  try {
    const res = await fetch(`/api/lessons?userId=${uid}`)
    const data = await res.json()
    lessonsView.value = Array.isArray(data) ? data : []
    
    await loadAllLessonsProgress()

    if (lessonsView.value.length > 0 && !selectedLesson.value) {
      for (let i = 0; i < lessonsView.value.length; i++) {
        if (isLessonAccessible(i)) {
          selectedLesson.value = lessonsView.value[i]
          selectedLessonIndex.value = i
          break
        }
      }
    }
    if (selectedLesson.value) {
      await syncLessonView()
    }
  } catch (e) {
    console.error('Ошибка загрузки уроков:', e)
    showError('Не удалось загрузить уроки')
  }
}

const loadTasks = async (lessonId) => {
  console.log('Загрузка заданий для урока:', lessonId)
  try {
    const res = await fetch(`/api/lessons/${lessonId}/tasks`)
    if (!res.ok) {
      tasksList = []
      return
    }
    const data = await res.json()
    tasksList = Array.isArray(data) ? data : []

    lessonTotalTasks.value[lessonId] = tasksList.length
    console.log(`Урок ${lessonId}: всего заданий ${tasksList.length}`)
    
    currentTaskIndex = lessonCompletedTasks.value[lessonId] || 0
    
    if (tasksList.length > 0 && currentTaskIndex < tasksList.length) {
      loadCurrentTask()
    } else if (tasksList.length > 0) {
      textToTranslate.value = 'Урок пройден! Отличная работа!'
      finalAnswerButtons.value = []
      initialAnswerButtons.value = []
    } else {
      textToTranslate.value = 'Нет заданий в этом уроке'
    }
  } catch (e) {
    console.error('Ошибка загрузки заданий:', e)
    tasksList = []
    lessonTotalTasks.value[lessonId] = 0
  }
}

const loadCurrentTask = () => {
  if (tasksList.length === 0 || currentTaskIndex >= tasksList.length) {
    textToTranslate.value = 'Урок пройден!'
    finalAnswerButtons.value = []
    initialAnswerButtons.value = []
    return
  }
  
  currentTask = tasksList[currentTaskIndex]

  let mode = modeLearningTasks.value
  if (mode === 2) {
    mode = Math.random() < 0.5 ? 0 : 1  // 50/50 для комбинированного режима
  }
  
  let sourceText = ''
  let targetText = ''

  if (mode === 0) {
    sourceText = currentTask.englishSentence || ''
    targetText = currentTask.russianSentence || ''
  } else {
    sourceText = currentTask.russianSentence || ''
    targetText = currentTask.englishSentence || ''
  }
  
  textToTranslate.value = sourceText
  correctAnswer = targetText

  const words = correctAnswer.split(/\s+/).filter(w => w.length > 0)
  const shuffled = [...words].sort(() => Math.random() - 0.5)
  
  initialAnswerButtons.value = shuffled.map(w => ({ content: w }))
  finalAnswerButtons.value = []
  
  console.log(`Режим: ${mode === 0 ? 'Английский → Русский' : 'Русский → Английский'}`)
  console.log('Переводим:', sourceText)
  console.log('Правильный ответ:', correctAnswer)
}

const listenText = () => {
  if (!speechSynthesis || !textToTranslate.value) return
  const utterance = new SpeechSynthesisUtterance(textToTranslate.value)
  applyBestVoice(speechSynthesis, utterance, textToTranslate.value)
  speechSynthesis.speak(utterance)
}

const unlockNextLessonIfNeeded = async () => {
  const uid = currentUserId()
  const currentLessonId = selectedLesson.value?.id
  if (!uid || !currentLessonId) return
  if (!isPassingReached.value) return
  if (lessonUnlockNotified.value[currentLessonId]) return

  try {
    const nextRes = await fetch(`/api/lessons/next-after/${currentLessonId}`)
    if (!nextRes.ok) return
    const nextLesson = await nextRes.json()
    if (!nextLesson?.id) return

    await fetch(`/api/auth/user/${uid}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idEnableLesson: nextLesson.id })
    })

    lessonUnlockNotified.value[currentLessonId] = true
    showSuccess('Разблокирован следующий урок')
  } catch (error) {
    console.error('Ошибка разблокировки следующего урока:', error)
  }
}

const submitAnswer = (btn) => {
  finalAnswerButtons.value.push(btn)
  const index = initialAnswerButtons.value.findIndex(b => b.content === btn.content)
  if (index !== -1) initialAnswerButtons.value.splice(index, 1)
}

const refuseAnswer = (btn) => {
  initialAnswerButtons.value.push(btn)
  const index = finalAnswerButtons.value.findIndex(b => b.content === btn.content)
  if (index !== -1) finalAnswerButtons.value.splice(index, 1)
}

const checkAnswer = async () => {
  if (isLessonCompleted.value) {
    showSuccess('Урок уже пройден! Переходите к следующему.')
    return
  }
  
  const userAnswer = finalAnswerButtons.value.map(b => b.content).join(' ')
  
  if (userAnswer.toLowerCase().trim() === correctAnswer.toLowerCase().trim()) {
    try {
      const uid = currentUserId()
      if (!uid) {
        showError('Пользователь не авторизован')
        return
      }
      
      await fetch('/api/grammar/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: parseInt(uid), taskId: currentTask.id })
      })
      
      await fetch('/api/statistics/increment-task', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: parseInt(uid) })
      })

      try {
        const achRes = await fetch(`/api/achievements/user/${uid}`)
        if (achRes.ok) {
          const achList = await achRes.json()
          notifyAchievementsFromServerList(uid, achList)
        }
      } catch {
        /* ignore */
      }
      
      currentTaskIndex++
      lessonCompletedTasks.value[selectedLesson.value.id] = currentTaskIndex
      
      const newPercent = Math.round((currentTaskIndex / tasksList.length) * 100)
      lessonProgress.value[selectedLesson.value.id] = newPercent
      
      if (currentTaskIndex < tasksList.length) {
        const justReachedPassing = newPercent >= currentLessonPassing.value && !lessonUnlockNotified.value[selectedLesson.value.id]
        if (justReachedPassing) {
          await unlockNextLessonIfNeeded()
          await loadAllLessonsProgress()
        }
        loadCurrentTask()
        if (!justReachedPassing) {
          showSuccess('Правильно! Переходим к следующему заданию.')
        }
      } else {
        textToTranslate.value = 'Поздравляем! Урок пройден!'
        finalAnswerButtons.value = []
        initialAnswerButtons.value = []

        if (newPercent >= currentLessonPassing.value) {
          await unlockNextLessonIfNeeded()
          await loadLessons()
        }
        showSuccess(`Урок пройден! Выполнены все задания (${currentTaskIndex}/${tasksList.length})`)
        await loadAllLessonsProgress()
      }
    } catch (error) {
      console.error('Ошибка сохранения прогресса:', error)
      showError('Ошибка сохранения прогресса')
    }
  } else {
    showError(`Неверно! Правильный ответ: ${correctAnswer}`)
  }
}

const syncLessonView = async () => {
  const lesson = selectedLesson.value
  if (!lesson) {
    theory.value = ''
    textToTranslate.value = ''
    tasksList = []
    return
  }
  
  theory.value = lesson.theory || ''
  await loadUserSettings()
  await loadTasks(lesson.id)
}

onMounted(async () => {
  if ('speechSynthesis' in window) {
    speechSynthesis = window.speechSynthesis
  }
  await loadLessons()
})

watch(selectedLesson, async () => {
  await syncLessonView()
})
</script>

<style scoped>
.grammar-container {
  padding: 0;
  background: transparent;
  min-height: auto;
}

.grammar-layout {
  display: flex;
  gap: 24px;
  margin-bottom: 32px;
}

/* Левая колонка - Теория и статистика */
.theory-column {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.theory-card {
  background: white;
  border-radius: 20px;
  padding: 20px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
}

.theory-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
  padding-bottom: 12px;
  border-bottom: 2px solid var(--active);
}

.theory-header h3 {
  font-size: 18px;
  font-weight: 600;
  color: var(--text);
  margin: 0;
}

.progress-badge {
  display: flex;
  align-items: center;
  gap: 6px;
  background: var(--accent);
  padding: 4px 12px;
  border-radius: 20px;
  font-size: 13px;
  font-weight: 500;
}

.theory-content {
  color: var(--text);
  line-height: 1.6;
  font-size: 15px;
  max-height: 300px;
  overflow-y: auto;
}

.stats-card {
  background: white;
  border-radius: 20px;
  padding: 20px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
}

.stat-item {
  display: flex;
  justify-content: space-between;
  margin-bottom: 12px;
  font-size: 14px;
}

.stat-label {
  color: var(--muted-text);
}

.stat-value {
  font-weight: 600;
  color: var(--text);
}

.progress-bar-container {
  height: 8px;
  background: #e0e0e0;
  border-radius: 4px;
  overflow: hidden;
  margin: 16px 0 12px;
}

.progress-bar {
  height: 100%;
  background: var(--active);
  border-radius: 4px;
  transition: width 0.3s ease;
}

.locked-message {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px;
  background: #fff3e0;
  border-radius: 12px;
  font-size: 12px;
  color: #ff9800;
  margin-top: 12px;
}

/* Правая колонка - Игра */
.game-column {
  width: 500px;
}

.game-card {
  background: white;
  border-radius: 20px;
  padding: 24px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
}

.game-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  padding-bottom: 12px;
  border-bottom: 2px solid var(--active);
}

.game-header h3 {
  font-size: 18px;
  font-weight: 600;
  margin: 0;
}

.task-counter {
  font-size: 13px;
  color: var(--muted-text);
}

.sentence-section {
  display: flex;
  align-items: center;
  gap: 15px;
  padding: 20px;
  background: #f8f9fa;
  border-radius: 16px;
  margin-bottom: 24px;
}

.audio-btn {
  width: 44px;
  height: 44px;
  border-radius: 22px;
  border: none;
  background: var(--accent);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
}

.audio-btn:active {
  background: var(--accent-press);
  transform: scale(0.95);
}

.sentence-text {
  flex: 1;
  font-size: 18px;
  font-weight: 500;
  color: var(--text);
  line-height: 1.4;
}

.answer-section {
  display: flex;
  flex-direction: column;
  gap: 20px;
  margin-bottom: 24px;
}

.answer-area {
  background: #f8f9fa;
  border-radius: 16px;
  padding: 16px;
}

.area-label {
  font-size: 13px;
  color: var(--muted-text);
  margin-bottom: 12px;
}

.words-container {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  min-height: 70px;
}

.word-btn {
  padding: 8px 16px;
  border: 1px solid var(--outline);
  border-radius: 24px;
  background: white;
  color: var(--text);
  font-size: 14px;
  cursor: pointer;
  transition: all 0.2s;
}

.word-btn:hover {
  background: var(--item-hover);
}

.word-btn:active {
  background: var(--active);
  color: white;
  border-color: transparent;
}

.word-btn.answer {
  background: white;
  border-color: var(--active);
  color: var(--active);
}

.word-btn.answer:active {
  background: var(--active);
  color: white;
}

.btn-check-answer {
  width: 100%;
  padding: 14px;
  background: var(--accent);
  border: none;
  border-radius: 40px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-check-answer:hover:not(:disabled) {
  filter: brightness(0.97);
}

.btn-check-answer:active:not(:disabled) {
  transform: translateY(1px);
}

.btn-check-answer:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

/* Список уроков */
.lessons-section {
  background: white;
  border-radius: 20px;
  padding: 20px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
}

.lessons-section h4 {
  font-size: 16px;
  font-weight: 600;
  margin-bottom: 16px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border);
}

.lessons-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.lesson-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  background: #f8f9fa;
  border-radius: 12px;
  cursor: pointer;
  transition: all 0.2s;
  border: 1px solid transparent;
  min-width: 200px;
}

.lesson-card:hover:not(.locked) {
  background: var(--item-hover);
  transform: translateY(-2px);
}

.lesson-card.active {
  border-color: var(--active);
  background: white;
}

.lesson-card.locked {
  opacity: 0.6;
  cursor: not-allowed;
  filter: blur(0.5px);
}

.lesson-card.completed {
  background: #e8f5e9;
}

.lesson-icon {
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.lesson-number {
  width: 28px;
  height: 28px;
  background: var(--accent);
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 600;
}

.lesson-info {
  flex: 1;
}

.lesson-name {
  font-weight: 500;
  font-size: 14px;
  display: block;
}

.lesson-meta {
  display: flex;
  gap: 12px;
  font-size: 11px;
  color: var(--muted-text);
  margin-top: 4px;
}

.lesson-passing {
  color: #ff9800;
}

.lesson-completed {
  color: #4caf50;
}

.lesson-status {
  width: 24px;
  display: flex;
  justify-content: center;
}

.status-dot {
  width: 8px;
  height: 8px;
  background: #ff9800;
  border-radius: 4px;
}
</style>