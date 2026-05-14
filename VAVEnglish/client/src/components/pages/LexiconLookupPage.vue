<template>
  <div class="admin-voice-container">
    <div class="page-header page-header--simple">
      <h2>Прогресс по словам</h2>
    </div>

    <section class="lookup-toolbar voice-panel">
      <div class="lookup-toolbar-head">
        <h3 class="admin-section-heading">Словарь</h3>
        <span class="lookup-count">{{ filteredDictionaries.length }} / {{ dictionaries.length }}</span>
      </div>
      <div class="dictionary-search lookup-search">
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
      <div class="lookup-dict-grid">
        <button
          v-for="dict in filteredDictionaries"
          :key="dict.id"
          type="button"
          @click="selectedDictionary = dict"
          :class="['lookup-tile', { 'lookup-tile--on': selectedDictionary?.id === dict.id }]"
        >
          {{ dict.name }}
        </button>
      </div>
      <p v-if="dictionaries.length && !filteredDictionaries.length" class="lookup-empty lookup-empty--small">
        По запросу ничего не найдено.
      </p>
    </section>

    <section class="lookup-table-panel voice-panel">
      <div class="lookup-table-head">
        <h3 class="admin-section-heading">Слова</h3>
        <p v-if="selectedDictionary" class="lookup-sub">Словарь: <strong>{{ selectedDictionary.name }}</strong></p>
        <p v-else class="lookup-sub muted">Выберите словарь выше</p>
      </div>
      <div class="lookup-scroll">
        <table class="lookup-table">
          <thead>
            <tr>
              <th>Английский</th>
              <th>Транскрипция</th>
              <th>Русский</th>
              <th>Описание</th>
              <th class="col-narrow">Верно подряд</th>
              <th class="col-narrow">Выучено</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="word in words" :key="word.id">
              <td>{{ word.english }}</td>
              <td>{{ word.transcription }}</td>
              <td>{{ word.russian }}</td>
              <td>{{ word.description }}</td>
              <td class="center">{{ word.streak }}</td>
              <td class="center">
                <img
                  v-if="word.isLearned"
                  class="ui-icon ui-icon--check"
                  src="/resources/free-icon-font-check-circle.png"
                  alt="Выучено"
                />
                <img
                  v-else
                  class="ui-icon ui-icon--x"
                  src="/resources/free-icon-font-circle-xmark.png"
                  alt="Не выучено"
                />
              </td>
            </tr>
          </tbody>
        </table>
        <p v-if="selectedDictionary && !words.length" class="lookup-empty">В словаре пока нет слов.</p>
      </div>
    </section>

    <section class="lookup-actions voice-panel">
      <h3 class="admin-section-heading">Сброс прогресса</h3>
      <div class="lookup-btn-row">
        <button type="button" @click="clearDictionarySuccess" class="btn-save">Сбросить выбранный словарь</button>
        <button type="button" @click="clearAllDictionariesSuccess" class="btn-cancel">Сбросить все словари</button>
      </div>
    </section>

    <ErrorWindow ref="errorModal" />
    <ConfirmWindow ref="confirmModal" />
  </div>
</template>

<script setup>
import { computed, ref, watch, onMounted } from 'vue'
import ErrorWindow from '../windows/ErrorWindow.vue'
import ConfirmWindow from '../windows/ConfirmWindow.vue'

// -прогресс по словам
const errorModal = ref(null)
const confirmModal = ref(null)
const showError = (msg) => errorModal.value?.open(msg)
const showSuccess = (msg) => errorModal.value?.open(msg, { title: 'Успех', type: 'success' })

const words = ref([])
const dictionaries = ref([])
const dictionarySearch = ref('')
const selectedDictionary = ref(null)
const repeatNeeded = ref(5)

const currentUserId = () => localStorage.getItem('currentUserId')

const filteredDictionaries = computed(() => {
  const query = dictionarySearch.value.trim().toLowerCase()
  if (!query) return dictionaries.value
  return dictionaries.value.filter((dict) =>
    String(dict.name || '').toLowerCase().includes(query)
  )
})

const loadSettings = async (uid) => {
  try {
    const res = await fetch(`/api/auth/user/${uid}/settings`)
    const data = await res.json()
    if (data.success && data.settings) {
      repeatNeeded.value = data.settings.countRepeatWordForLearned ?? 5
    }
  } catch {
    repeatNeeded.value = 5
  }
}

const loadDictionaries = async () => {
  const uid = currentUserId()
  if (!uid) return
  try {
    const res = await fetch(`/api/dictionaries?userId=${uid}`)
    dictionaries.value = await res.json()
  } catch {
    showError('Не удалось загрузить словари')
  }
}

const loadWordsAndProgress = async () => {
  const dict = selectedDictionary.value
  const uid = currentUserId()
  if (!dict || !uid) {
    words.value = []
    return
  }
  try {
    const [wRes, pRes] = await Promise.all([
      fetch(`/api/dictionaries/${dict.id}/words`),
      fetch(`/api/lexicon/progress/${uid}/${dict.id}`)
    ])
    const rawWords = await wRes.json()
    const progress = await pRes.json()
    const pmap = {}
    for (const p of progress) pmap[p.wordId] = p
    words.value = rawWords.map(w => {
      const streak = pmap[w.id]?.progressCount ?? 0
      return {
      id: w.id,
      english: w.englishSpelling,
      transcription: w.transcription || '',
      russian: w.russianSpelling,
      description: w.description || '',
      streak,
      isLearned: streak >= repeatNeeded.value
      }
    })
  } catch {
    showError('Ошибка загрузки слов')
  }
}

const clearDictionarySuccess = async () => {
  const dict = selectedDictionary.value
  const uid = currentUserId()
  if (!dict || !uid) {
    showError('Выберите словарь')
    return
  }
  try {
    const res = await fetch('/api/lexicon/clear-dictionary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: parseInt(uid), dictionaryId: dict.id })
    })
    const data = await res.json()
    if (data.success) {
      await loadWordsAndProgress()
      showSuccess('Прогресс словаря сброшен')
    } else {
      showError('Ошибка сброса')
    }
  } catch {
    showError('Ошибка сервера')
  }
}

const clearAllDictionariesSuccess = async () => {
  const uid = currentUserId()
  if (!uid) {
    showError('Войдите в систему')
    return
  }
  const ok = await confirmModal.value?.confirm('Сбросить прогресс по всем словарям?', { title: 'Подтверждение' })
  if (!ok) return
  try {
    const res = await fetch('/api/lexicon/clear-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: parseInt(uid) })
    })
    const data = await res.json()
    if (data.success) {
      await loadWordsAndProgress()
      showSuccess('Прогресс всех словарей сброшен')
    } else {
      showError('Ошибка сброса')
    }
  } catch {
    showError('Ошибка сервера')
  }
}

watch(selectedDictionary, () => loadWordsAndProgress())
onMounted(async () => {
  const uid = currentUserId()
  if (!uid) return
  await loadSettings(uid)
  await loadDictionaries()
})
</script>

<style scoped>
.lookup-toolbar-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
}

.lookup-toolbar-head .admin-section-heading {
  margin-bottom: 0;
}

.lookup-table-head .admin-section-heading {
  margin-bottom: 8px;
}

.lookup-actions .admin-section-heading {
  margin-bottom: 8px;
}

.lookup-count {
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

.lookup-dict-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  height: 220px;
  overflow-y: auto;
  align-content: flex-start;
  padding-right: 4px;
}

.lookup-tile {
  min-width: 140px;
  min-height: 52px;
  padding: 12px 20px;
  font-size: 1rem;
  font-weight: 600;
  border-radius: 14px;
  border: 2px solid #e4e4e8;
  background: #fafafa;
  cursor: pointer;
  transition: border-color 0.2s, background 0.2s;
  color: var(--text);
  text-align: center;
}

.lookup-tile:hover {
  border-color: var(--active);
  background: #fff;
}

.lookup-tile--on {
  border-color: var(--active) !important;
  background: var(--active) !important;
  color: #fff !important;
  box-shadow: none;
}

.lookup-table-head {
  margin-bottom: 14px;
  padding-bottom: 12px;
  border-bottom: 2px solid var(--active);
}

.lookup-sub {
  margin: 8px 0 0;
  font-size: 0.95rem;
  color: var(--text);
}

.lookup-sub.muted {
  color: var(--muted-text);
}

.lookup-scroll {
  overflow: auto;
  max-height: min(65vh, 620px);
  border-radius: 14px;
  border: 1px solid #ececee;
}

.lookup-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 1rem;
}

.lookup-table th {
  text-align: left;
  padding: 14px 16px;
  background: #f4f4f6;
  font-weight: 700;
  position: sticky;
  top: 0;
  z-index: 1;
  border-bottom: 2px solid #e0e0e4;
  color: var(--text);
}

.lookup-table td {
  padding: 12px 16px;
  border-bottom: 1px solid #f0f0f2;
  color: #333;
  vertical-align: top;
}

.lookup-table tr:hover td {
  background: #f9fafb;
}

.lookup-table .center {
  text-align: center;
}

.col-narrow {
  width: 120px;
}

.lookup-empty {
  padding: 28px;
  text-align: center;
  color: var(--muted-text);
  margin: 0;
}

.lookup-empty--small {
  padding: 12px 0 0;
  font-size: 13px;
}

.lookup-btn-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
}

.lookup-btn-row .btn-save,
.lookup-btn-row .btn-cancel {
  flex: 1;
  min-width: 200px;
}
</style>