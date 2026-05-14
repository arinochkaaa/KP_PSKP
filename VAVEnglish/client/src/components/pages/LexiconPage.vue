<template>
  <div class="admin-voice-container">
    <div class="page-header page-header--simple">
      <h2>Заучивание слов</h2>
    </div>

    <section class="lex-picker voice-panel">
      <div class="lex-picker-head">
        <h3 class="admin-section-heading">Словарь</h3>
        <span class="lex-badge">{{ filteredDictionaries.length }} / {{ dictionaries.length }}</span>
      </div>
      <div class="dictionary-search">
        <img
          class="dictionary-search-icon"
          src="/resources/free-icon-search-2414255.png"
          alt=""
          @error="$event.target.style.display = 'none'"
        />
        <input
          v-model="dictionarySearch"
          type="text"
          placeholder="Поиск словаря"
          class="dictionary-search-input"
        />
      </div>
      <div class="lex-dict-row">
        <button
          v-for="dict in filteredDictionaries"
          :key="dict.id"
          type="button"
          @click="selectedDictionary = dict"
          :class="['lex-dict-btn', { 'lex-dict-btn--on': selectedDictionary?.id === dict.id }]"
        >
          {{ dict.name }}
        </button>
      </div>
      <p v-if="!dictionaries.length" class="lex-hint">
        Словарей нет — добавьте их в разделе
        <img class="ui-icon ui-icon--muted lex-inline-icon" src="/resources/free-icon-font-books-medical.png" alt="" />.
      </p>
      <p v-else-if="!filteredDictionaries.length" class="lex-hint">По запросу ничего не найдено.</p>
    </section>

    <div class="lex-modes">
      <section class="lex-mode voice-panel">
        <div class="lex-mode-head">
          <h3 class="admin-section-heading">1. Ввод перевода</h3>
          <p class="lex-mode-lead">Послушайте слово и введите ответ</p>
        </div>
        <div class="lex-card-inner">
          <div class="lex-word-row">
            <button type="button" @click="listenSingleWord" class="lex-audio" title="Озвучить">
              <img class="ui-icon ui-icon--muted" src="/resources/free-icon-font-volume.png" alt="" />
            </button>
            <span class="lex-word-xl">{{ singleWordToTranslate }}</span>
          </div>
          <p class="lex-desc">{{ singleWordDescription }}</p>
          <input
            v-model="singleWordAnswer"
            type="text"
            placeholder="Введите перевод и нажмите Enter"
            class="lex-input-xl"
            @keyup.enter="checkAnswerSingleWord"
          />
          <div class="lex-single-actions">
            <button type="button" @click="checkAnswerSingleWord" class="btn-save">Проверить</button>
            <button type="button" @click="skipSingleWord" class="btn-cancel">Пропустить</button>
          </div>
        </div>
      </section>

      <section class="lex-mode voice-panel">
        <div class="lex-mode-head">
          <h3 class="admin-section-heading">2. Выбор из вариантов</h3>
          <p class="lex-mode-lead">Нажмите правильный перевод</p>
        </div>
        <div class="lex-card-inner">
          <div class="lex-multi-head">
            <button type="button" @click="listenMultipleWord" class="lex-audio" title="Озвучить">
              <img class="ui-icon ui-icon--muted" src="/resources/free-icon-font-volume.png" alt="" />
            </button>
            <div class="lex-multi-text">
              <span class="lex-word-lg">{{ multipleWordToTranslate }}</span>
              <span class="lex-desc">{{ multipleWordDescription }}</span>
            </div>
          </div>
          <div class="lex-options">
            <button
              v-for="(opt, idx) in multipleWordAnswers"
              :key="idx"
              type="button"
              @click="checkAnswerMultipleWord(opt)"
              class="lex-option"
            >
              {{ opt.content }}
            </button>
          </div>
        </div>
      </section>

      <section class="lex-mode voice-panel lex-mode--pairs">
        <div class="lex-mode-head">
          <h3 class="admin-section-heading">3. Сопоставьте пары</h3>
          <p class="lex-mode-lead">Сначала слово на одном языке, затем перевод на другом</p>
        </div>
        <button type="button" @click="listenSelectedButtonWord" class="lex-audio lex-audio--solo" title="Озвучить выбранное">
          <img class="ui-icon ui-icon--muted" src="/resources/free-icon-font-volume.png" alt="" />
        </button>
        <div class="lex-pairs">
          <div class="lex-pair-col">
            <div class="lex-pair-label">Английский</div>
            <button
              v-for="(word, idx) in englishButtons"
              :key="'en' + idx"
              type="button"
              @click="englishButtonAnswer(word)"
              :class="['lex-pair-btn', { 'lex-pair-btn--sel': currentEnglishButtonWord?.id === word.id }]"
            >
              {{ word.englishSpelling }}
            </button>
          </div>
          <div class="lex-pair-col">
            <div class="lex-pair-label">Русский</div>
            <button
              v-for="(word, idx) in russianButtons"
              :key="'ru' + idx"
              type="button"
              @click="russianButtonAnswer(word)"
              :class="['lex-pair-btn', { 'lex-pair-btn--sel': currentRussianButtonWord?.id === word.id }]"
            >
              {{ word.russianSpelling }}
            </button>
          </div>
        </div>
      </section>
    </div>

    <ErrorWindow ref="errorModal" />
  </div>
</template>

<script setup>
import { computed, ref, watch, onMounted, onActivated } from 'vue'
import ErrorWindow from '../windows/ErrorWindow.vue'
import { notifyAchievementsFromServerList } from '../../utils/achievementNotify.js'
import { applyBestVoice, speechLangFromText } from '../../utils/speech.js'

// -лексикон
const errorModal = ref(null)
const showInfo = (msg) => errorModal.value?.open(msg, { title: 'Сообщение', type: 'info' })

const COUNT_MULTIPLE_ANSWERS = 5
const COUNT_ANSWER_BUTTONS = 4

const dictionaries = ref([])
const dictionarySearch = ref('')
const selectedDictionary = ref(null)
const dictionaryWords = ref([])
const wordQueue = ref([])

const modeLearningWords = ref(1)
const countLearningWordSimultaneously = ref(30)

const singleWordToTranslate = ref('')
const singleWordDescription = ref('')
const singleWordAnswer = ref('')

const multipleWordToTranslate = ref('')
const multipleWordDescription = ref('')
const multipleWordAnswers = ref([])

const englishButtons = ref([])
const russianButtons = ref([])

let currentSingleWord = null
let currentMultipleWord = null
const currentEnglishButtonWord = ref(null)
const currentRussianButtonWord = ref(null)

let speechSynthesis = null

const currentUserId = () => localStorage.getItem('currentUserId')

const filteredDictionaries = computed(() => {
  const query = dictionarySearch.value.trim().toLowerCase()
  if (!query) return dictionaries.value
  return dictionaries.value.filter((dict) =>
    String(dict.name || '').toLowerCase().includes(query)
  )
})

const refreshAchievementToasts = async () => {
  const uid = currentUserId()
  if (!uid) return
  try {
    const res = await fetch(`/api/achievements/user/${uid}`)
    if (!res.ok) return
    const list = await res.json()
    notifyAchievementsFromServerList(uid, list)
  } catch {
    /* ignore */
  }
}

const recordWordTrainingSuccess = () => {
  const uid = currentUserId()
  if (!uid) return
  void fetch('/api/statistics/increment-word', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: parseInt(uid, 10) })
  })
    .then(() => refreshAchievementToasts())
    .catch(() => {})
}

const loadSettings = async (uid) => {
  if (!uid) {
    uid = currentUserId()
  }
  if (!uid) return
  
  console.log('Загрузка настроек для пользователя:', uid)
  
  try {
    const res = await fetch(`/api/auth/user/${uid}/settings`)
    const data = await res.json()
    console.log('Полученные настройки:', data)
    
    if (data.success && data.settings) {
      modeLearningWords.value = data.settings.modeLearningWords ?? 1
      countLearningWordSimultaneously.value = data.settings.countLearningWordSimultaneously ?? 30
      console.log('Установлены настройки:', {
        modeLearningWords: modeLearningWords.value,
        countLearningWordSimultaneously: countLearningWordSimultaneously.value
      })
    }
  } catch (error) {
    console.error('Ошибка загрузки настроек:', error)
    modeLearningWords.value = 1
    countLearningWordSimultaneously.value = 30
  }
}

const loadDictionaries = async () => {
  const uid = currentUserId()
  if (!uid) {
    dictionaries.value = []
    return
  }
  try {
    const res = await fetch(`/api/dictionaries?userId=${uid}`)
    const data = await res.json()
    dictionaries.value = res.ok && Array.isArray(data) ? data : []
  } catch {
    dictionaries.value = []
  }
}

const loadDictionaryWords = async (dictId) => {
  try {
    const res = await fetch(`/api/dictionaries/${dictId}/words`)
    const data = await res.json()
    dictionaryWords.value = res.ok && Array.isArray(data) ? data : []
  } catch {
    dictionaryWords.value = []
  }
}

const rebuildWordQueue = () => {
  const pool = [...dictionaryWords.value].sort(() => Math.random() - 0.5)
  const cap = Math.min(
    pool.length,
    countLearningWordSimultaneously.value + COUNT_ANSWER_BUTTONS + 1
  )
  wordQueue.value = pool.slice(0, Math.max(cap, 0))
}

const clearTrainingUi = () => {
  singleWordToTranslate.value = ''
  singleWordDescription.value = ''
  singleWordAnswer.value = ''
  multipleWordToTranslate.value = ''
  multipleWordDescription.value = ''
  multipleWordAnswers.value = []
  englishButtons.value = []
  russianButtons.value = []
  currentSingleWord = null
  currentMultipleWord = null
  currentEnglishButtonWord.value = null
  currentRussianButtonWord.value = null
}

const fillSingleWordField = () => {
  singleWordAnswer.value = ''
  if (wordQueue.value.length === 0) {
    if (dictionaryWords.value.length > 0) {
      rebuildWordQueue()
    } else {
      singleWordToTranslate.value = ''
      singleWordDescription.value = ''
      currentSingleWord = null
      return
    }
  }
  if (wordQueue.value.length === 0) return

  const randomIndex = Math.floor(Math.random() * wordQueue.value.length)
  const [w] = wordQueue.value.splice(randomIndex, 1)
  currentSingleWord = w
  singleWordDescription.value = w.description || ''

  const mode = modeLearningWords.value
  switch (mode) {
    case 0:
      singleWordToTranslate.value = w.englishSpelling
      break
    case 1:
      singleWordToTranslate.value = w.russianSpelling
      break
    default:
      singleWordToTranslate.value =
        Math.random() < 0.5 ? w.englishSpelling : w.russianSpelling
  }
}

const fillMultipleWordField = () => {
  multipleWordAnswers.value = []
  if (wordQueue.value.length === 0) {
    if (dictionaryWords.value.length > 0) rebuildWordQueue()
    else return
  }
  if (wordQueue.value.length === 0) return

  const randomIndex = Math.floor(Math.random() * wordQueue.value.length)
  const [w] = wordQueue.value.splice(randomIndex, 1)
  currentMultipleWord = w
  multipleWordDescription.value = w.description || ''

  const all = dictionaryWords.value
  const mode =
    modeLearningWords.value === 2 ? Math.floor(Math.random() * 2) : modeLearningWords.value

  if (mode === 0) {
    const others = all
      .filter((x) => x.id !== w.id)
      .sort(() => Math.random() - 0.5)
      .slice(0, COUNT_MULTIPLE_ANSWERS)
    for (const word of others) {
      multipleWordAnswers.value.push({ content: word.russianSpelling })
    }
    const insertIndex = Math.floor(Math.random() * (multipleWordAnswers.value.length + 1))
    multipleWordAnswers.value.splice(insertIndex, 0, { content: w.russianSpelling })
    multipleWordToTranslate.value = w.englishSpelling
  } else {
    const others = all
      .filter((x) => x.id !== w.id)
      .sort(() => Math.random() - 0.5)
      .slice(0, COUNT_MULTIPLE_ANSWERS)
    for (const word of others) {
      multipleWordAnswers.value.push({ content: word.englishSpelling })
    }
    const insertIndex = Math.floor(Math.random() * (multipleWordAnswers.value.length + 1))
    multipleWordAnswers.value.splice(insertIndex, 0, { content: w.englishSpelling })
    multipleWordToTranslate.value = w.russianSpelling
  }
}

const fillButtonsField = () => {
  englishButtons.value = []
  russianButtons.value = []
  if (wordQueue.value.length === 0 && dictionaryWords.value.length > 0) {
    rebuildWordQueue()
  }
  const shuffled = [...wordQueue.value].sort(() => Math.random() - 0.5)
  const selectedWords = shuffled.slice(0, COUNT_ANSWER_BUTTONS)
  for (const word of selectedWords) {
    englishButtons.value.push(word)
    const insertIndex = Math.floor(Math.random() * (russianButtons.value.length + 1))
    russianButtons.value.splice(insertIndex, 0, word)
    const idx = wordQueue.value.findIndex((x) => x.id === word.id)
    if (idx !== -1) wordQueue.value.splice(idx, 1)
  }
}

const listenSingleWord = () => {
  if (!speechSynthesis || !singleWordToTranslate.value) return
  const u = new SpeechSynthesisUtterance(singleWordToTranslate.value)
  applyBestVoice(speechSynthesis, u, singleWordToTranslate.value)
  speechSynthesis.speak(u)
}

const listenMultipleWord = () => {
  if (!speechSynthesis || !multipleWordToTranslate.value) return
  const u = new SpeechSynthesisUtterance(multipleWordToTranslate.value)
  applyBestVoice(speechSynthesis, u, multipleWordToTranslate.value)
  speechSynthesis.speak(u)
}

const listenSelectedButtonWord = () => {
  if (!speechSynthesis) return
  if (currentEnglishButtonWord.value) {
    const u = new SpeechSynthesisUtterance(currentEnglishButtonWord.value.englishSpelling)
    applyBestVoice(speechSynthesis, u, currentEnglishButtonWord.value.englishSpelling)
    speechSynthesis.speak(u)
  }
  if (currentRussianButtonWord.value) {
    const u = new SpeechSynthesisUtterance(currentRussianButtonWord.value.russianSpelling)
    applyBestVoice(speechSynthesis, u, currentRussianButtonWord.value.russianSpelling)
    speechSynthesis.speak(u)
  }
}

const skipSingleWord = () => {
  if (!currentSingleWord) {
    fillSingleWordField()
    return
  }
  wordQueue.value.push(currentSingleWord)
  fillSingleWordField()
}

const checkAnswerSingleWord = () => {
  if (!currentSingleWord) return
  const ans = (singleWordAnswer.value || '').trim().toLowerCase()
  const ok =
    (currentSingleWord.englishSpelling === singleWordToTranslate.value &&
      currentSingleWord.russianSpelling.toLowerCase() === ans) ||
    currentSingleWord.englishSpelling.toLowerCase() === ans ||
    currentSingleWord.russianSpelling.toLowerCase() === ans

  if (ok) {
    recordWordTrainingSuccess()
    const uid = currentUserId()
    if (uid && currentSingleWord) {
      fetch('/api/lexicon/update-progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: parseInt(uid, 10),
          wordId: currentSingleWord.id
        })
      }).catch(e => console.error('Ошибка сохранения прогресса', e))
    }
    fillSingleWordField()
  } else {
    wordQueue.value.push(currentSingleWord)
    showInfo(`Неверно. Правильно: ${currentSingleWord.englishSpelling} — ${currentSingleWord.russianSpelling}`)
    fillSingleWordField()
  }
}

const checkAnswerMultipleWord = (opt) => {
  if (!currentMultipleWord) return
  const ok =
    (currentMultipleWord.englishSpelling === multipleWordToTranslate.value &&
      currentMultipleWord.russianSpelling === opt.content) ||
    currentMultipleWord.englishSpelling === opt.content

  if (ok) {
    recordWordTrainingSuccess()
    const uid = currentUserId()
    if (uid && currentMultipleWord) {
      fetch('/api/lexicon/update-progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: parseInt(uid, 10),
          wordId: currentMultipleWord.id
        })
      }).catch(e => console.error('Ошибка сохранения прогресса', e))
    }
    fillMultipleWordField()
  } else {
    wordQueue.value.push(currentMultipleWord)
    showInfo(`Неверно. Правильно: ${currentMultipleWord.englishSpelling} — ${currentMultipleWord.russianSpelling}`)
    fillMultipleWordField()
  }
}

const englishButtonAnswer = (word) => {
  currentEnglishButtonWord.value = word
  if (currentRussianButtonWord.value !== null) {
    checkingAnswerButtons()
  }
}

const russianButtonAnswer = (word) => {
  currentRussianButtonWord.value = word
  if (currentEnglishButtonWord.value !== null) {
    checkingAnswerButtons()
  }
}

const checkingAnswerButtons = () => {
  const en = currentEnglishButtonWord.value
  const ru = currentRussianButtonWord.value
  if (!en || !ru) return
  if (en.russianSpelling === ru.russianSpelling) {
    recordWordTrainingSuccess()
    const uid = currentUserId()
    if (uid && en) {
      fetch('/api/lexicon/update-progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: parseInt(uid, 10),
          wordId: en.id
        })
      }).catch(e => console.error('Ошибка сохранения прогресса', e))
    }
    const enIndex = englishButtons.value.findIndex(w => w.id === en.id)
    if (enIndex !== -1) englishButtons.value.splice(enIndex, 1)
    const ruIndex = russianButtons.value.findIndex(w => w.id === en.id)
    if (ruIndex !== -1) russianButtons.value.splice(ruIndex, 1)

    currentEnglishButtonWord.value = null
    currentRussianButtonWord.value = null
    
    if (englishButtons.value.length === 0) {
      fillButtonsField()
    }
  } else {
    showInfo('Пара неверная')
  }
}

const refreshSettings = async () => {
  const uid = currentUserId()
  if (uid) {
    await loadSettings(uid)
  }
}

watch(selectedDictionary, async (dict) => {
  clearTrainingUi()
  if (!dict) return
  await loadDictionaryWords(dict.id)
  if (dictionaryWords.value.length === 0) return
  rebuildWordQueue()
  fillSingleWordField()
  fillMultipleWordField()
  fillButtonsField()
})

onMounted(async () => {
  if ('speechSynthesis' in window) {
    speechSynthesis = window.speechSynthesis
  }
  const uid = currentUserId()
  if (uid) {
    await loadSettings(uid)
  }
  await loadDictionaries()
})

onActivated(() => {
  refreshSettings()
})
</script>

<style scoped>
.lex-picker {
  margin-bottom: 24px;
}

.lex-picker-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
}

.lex-picker-head .admin-section-heading {
  margin-bottom: 0;
}

.lex-badge {
  font-size: 0.85rem;
  font-weight: 700;
  padding: 4px 12px;
  border-radius: 999px;
  background: #f0f0f2;
  color: var(--muted-text);
}

.dictionary-search {
  position: relative;
  margin-bottom: 14px;
}

.dictionary-search::before {
  content: '';
  position: absolute;
  left: 13px;
  top: 50%;
  width: 12px;
  height: 12px;
  border: 2px solid var(--muted-text);
  border-radius: 50%;
  transform: translateY(-58%);
  opacity: 0.55;
  pointer-events: none;
}

.dictionary-search::after {
  content: '';
  position: absolute;
  left: 25px;
  top: 25px;
  width: 8px;
  height: 2px;
  background: var(--muted-text);
  transform: rotate(45deg);
  opacity: 0.55;
  pointer-events: none;
}

.dictionary-search-icon {
  position: absolute;
  left: 12px;
  top: 50%;
  width: 17px;
  height: 17px;
  transform: translateY(-50%);
  opacity: 0.65;
  pointer-events: none;
}

.dictionary-search-input {
  width: 100%;
  height: 40px;
  padding: 9px 12px 9px 38px;
  border: var(--field-border-width) solid var(--field-border);
  border-radius: 12px;
  font-size: 14px;
  box-sizing: border-box;
  outline: none;
}

.dictionary-search-input:focus {
  border-color: var(--active);
}

.lex-dict-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  height: 220px;
  overflow-y: auto;
  align-content: flex-start;
  padding-right: 4px;
}

.lex-dict-btn {
  min-width: 140px;
  min-height: 52px;
  padding: 12px 20px;
  font-size: 1rem;
  font-weight: 600;
  border-radius: 14px;
  border: 2px solid #e4e4e8;
  background: #fafafa;
  cursor: pointer;
  transition: border-color 0.2s, background 0.2s, transform 0.15s;
  color: var(--text);
}

.lex-dict-btn:hover {
  border-color: var(--active);
  background: #fff;
}

.lex-dict-btn--on {
  border-color: var(--active) !important;
  background: var(--active) !important;
  color: #fff !important;
  box-shadow: none;
}

.lex-hint {
  margin: 14px 0 0;
  font-size: 0.95rem;
  color: var(--muted-text);
}

.lex-inline-icon {
  width: 18px;
  height: 18px;
  vertical-align: text-bottom;
}

.lex-modes {
  display: flex;
  flex-direction: column;
  gap: 22px;
}

@media (min-width: 1024px) {
  .lex-modes {
    display: grid;
    grid-template-columns: 1fr 1fr;
    grid-template-rows: auto auto;
    gap: 22px;
  }

  .lex-mode--pairs {
    grid-column: 1 / -1;
  }
}

.lex-mode-head {
  margin-bottom: 16px;
}

.lex-mode-lead {
  margin: 6px 0 0;
  font-size: 0.95rem;
  color: var(--muted-text);
}

.lex-card-inner {
  text-align: center;
}

.lex-word-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  margin-bottom: 12px;
}

.lex-audio {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  border: none;
  background: var(--accent);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: transform 0.2s, filter 0.2s;
}

.lex-audio:hover {
  transform: scale(1.06);
  filter: brightness(0.98);
}

.lex-audio--solo {
  display: flex;
  margin: 0 auto 16px;
}

.lex-word-xl {
  font-size: clamp(1.75rem, 4vw, 2.35rem);
  font-weight: 800;
  color: var(--text);
}

.lex-word-lg {
  font-size: clamp(1.35rem, 3vw, 1.85rem);
  font-weight: 700;
  color: var(--text);
}

.lex-desc {
  font-size: 1rem;
  color: var(--muted-text);
  margin: 0 0 18px;
  min-height: 1.25em;
}

.lex-input-xl {
  width: 100%;
  max-width: 420px;
  margin: 0 auto 16px;
  display: block;
  padding: 16px 18px;
  font-size: 1.1rem;
  text-align: center;
  border-radius: 14px;
  border: 2px solid #e0e0e4;
  box-sizing: border-box;
}

.lex-input-xl:focus {
  outline: none;
  border-color: var(--active);
}

.lex-single-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  justify-content: center;
  align-items: center;
  width: 100%;
  max-width: 440px;
  margin: 8px auto 0;
  box-sizing: border-box;
}

.lex-multi-head {
  display: flex;
  gap: 16px;
  align-items: flex-start;
  margin-bottom: 18px;
  text-align: left;
}

.lex-multi-text {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.lex-options {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  gap: 14px;
}

.lex-option {
  min-height: 56px;
  padding: 14px 16px;
  font-size: 1rem;
  font-weight: 600;
  border-radius: 14px;
  border: 2px solid #dcdce0;
  background: #fafafa;
  cursor: pointer;
  transition: background 0.2s, border-color 0.2s, color 0.2s;
  color: var(--text);
}

.lex-option:hover {
  border-color: var(--active);
  background: #fff;
}

.lex-option:active {
  background: var(--active);
  color: #fff;
  border-color: var(--active);
}

.lex-pairs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
  max-width: 720px;
  margin: 0 auto;
}

.lex-pair-col {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.lex-pair-label {
  font-size: 0.85rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--muted-text);
  margin-bottom: 4px;
}

.lex-pair-btn {
  min-height: 52px;
  padding: 12px 14px;
  font-size: 1rem;
  font-weight: 600;
  border-radius: 12px;
  border: 2px solid #d8d8de;
  background: #fff;
  cursor: pointer;
  transition: all 0.2s;
  color: var(--text);
  text-align: center;
}

.lex-pair-btn:hover {
  border-color: var(--active) !important;
  background: transparent !important;
}

.lex-pair-btn--sel {
  background: var(--active) !important;
  color: #fff !important;
  border-color: var(--active) !important;
}

.lex-pair-btn:active {
  transform: scale(0.98);
}
</style>
