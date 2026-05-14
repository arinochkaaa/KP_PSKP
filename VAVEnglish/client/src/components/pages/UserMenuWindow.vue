<template>
  <div class="app-container">
    <div class="sidebar">
      <div class="sidebar-content">
        <button @click="setMainMenuPage" class="sidebar-btn" title="Статистика">
          <img class="ui-icon ui-icon--muted" src="/resources/free-icon-font-chart-simple.png" alt="Статистика" />
        </button>
        <button @click="setPersonalCabinetPage" class="sidebar-btn" title="Личный кабинет">
          <img class="ui-icon ui-icon--muted" src="/resources/free-icon-font-user.png" alt="Личный кабинет" />
        </button>
        <button @click="setLexiconPage" class="sidebar-btn" title="Тренировка слов">
          <img class="ui-icon ui-icon--muted" src="/resources/free-icon-font-apple-books.png" alt="Тренировка слов" />
        </button>
        <button @click="setLexiconLookupPage" class="sidebar-btn" title="Просмотр слов">
          <img class="ui-icon ui-icon--muted" src="/resources/free-icon-font-dictionary-open.png" alt="Просмотр слов" />
        </button>
        <button @click="setLexiconExtensionPage" class="sidebar-btn" title="Добавление словарей">
          <img class="ui-icon ui-icon--muted" src="/resources/free-icon-font-books-medical.png" alt="Добавление словарей" />
        </button>
        <button @click="setGrammarPage" class="sidebar-btn" title="Тренировка грамматики">
          <img class="ui-icon ui-icon--muted" src="/resources/free-icon-font-attribution-pencil.png" alt="Тренировка грамматики" />
        </button>
        <button @click="setVoicePage" class="sidebar-btn" title="Разговорная практика">
          <img class="ui-icon ui-icon--muted" src="/resources/free-icon-font-transcription.png" alt="Разговорная практика" />
        </button>

        <div class="sidebar-bottom">
          <button @click="openAuthWindow" class="sidebar-btn" title="Сменить аккаунт">
            <img class="ui-icon ui-icon--muted" src="/resources/free-icon-font-users.png" alt="Сменить аккаунт" />
          </button>
          <button @click="openManual" class="sidebar-btn" title="Пользовательское руководство">
            <img class="ui-icon ui-icon--muted" src="/resources/free-icon-font-question.png" alt="Пользовательское руководство" />
          </button>
          <button @click="closeWindow" class="sidebar-btn" title="Закрыть">✕</button>
        </div>
      </div>
    </div>

    <div class="main-wrap">
      <div class="app-topbar">
        <span class="app-topbar-title">{{ pageTitle }}</span>
      </div>
      <div class="main-content">
        <component :is="currentPage" />
      </div>
    </div>

    <ManualWindow ref="manualWindowRef" />
  </div>
</template>

<script setup>
import { ref, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import MainMenuPage from './MainMenuPage.vue'
import PersonalCabinetPage from './PersonalCabinetPage.vue'
import LexiconPage from './LexiconPage.vue'
import LexiconLookupPage from './LexiconLookupPage.vue'
import GrammarPage from './GrammarPage.vue'
import DictionariesPage from './DictionariesPage.vue'
import VoiceChatPage from './VoiceChatPage.vue'
import ManualWindow from '../windows/ManualWindow.vue'

const router = useRouter()
const manualWindowRef = ref(null)
const currentPage = shallowRef(MainMenuPage)
const pageTitle = ref('VAVEnglish.главная')

const setMainMenuPage = () => {
  currentPage.value = MainMenuPage
  pageTitle.value = 'VAVEnglish.главная'
}
const setPersonalCabinetPage = () => {
  currentPage.value = PersonalCabinetPage
  pageTitle.value = 'VAVEnglish.личный кабинет'
}
const setLexiconPage = () => {
  currentPage.value = LexiconPage
  pageTitle.value = 'VAVEnglish.лексика'
}
const setLexiconLookupPage = () => {
  currentPage.value = LexiconLookupPage
  pageTitle.value = 'VAVEnglish.прогресс по словам'
}
const setLexiconExtensionPage = () => {
  currentPage.value = DictionariesPage
  pageTitle.value = 'VAVEnglish.словари'
}
const setGrammarPage = () => {
  currentPage.value = GrammarPage
  pageTitle.value = 'VAVEnglish.грамматика'
}
const setVoicePage = () => {
  currentPage.value = VoiceChatPage
  pageTitle.value = 'VAVEnglish.разговорная практика'
}

const openAuthWindow = () => {
  localStorage.removeItem('currentUserId')
  localStorage.removeItem('user')
  router.push('/auth')
}

const openManual = () => {
  manualWindowRef.value?.open()
}

const closeWindow = () => {
  localStorage.removeItem('currentUserId')
  localStorage.removeItem('user')
  router.push('/auth')
}
</script>


<style>
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

.app-container {
  display: flex;
  height: 100vh;
  width: 100vw;
  overflow: hidden;
}

.sidebar {
  width: 70px;
  background: #DEDBBE;
  display: flex;
  flex-direction: column;
}

.sidebar-content {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 20px 0;
}

.sidebar-btn {
  width: 50px;
  height: 50px;
  margin: 8px auto;
  border-radius: 25px;
  border: none;
  background: rgba(0, 0, 0, 0.06);
  color: var(--menu-text);
  cursor: pointer;
  transition: all 0.3s;
  display: flex;
  align-items: center;
  justify-content: center;
}

.sidebar-btn:hover {
  background: var(--accent);
  transform: scale(1.05);
}

.sidebar-bottom {
  margin-top: auto;
  display: flex;
  flex-direction: column;
}

.main-wrap {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.app-topbar {
  padding: 12px 20px;
  border-bottom: 1px solid var(--border, #e0e0e0);
  background: transparent;
  flex-shrink: 0;
}

.app-topbar-title {
  color: var(--text);
  font-size: 14px;
  font-weight: 600;
}

.main-content {
  flex: 1;
  background: transparent;
  overflow-y: auto;
}
</style>