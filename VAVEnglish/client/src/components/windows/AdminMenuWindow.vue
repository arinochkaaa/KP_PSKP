<template>
  <div class="admin-shell">
    <aside class="sidebar">
      <div class="sidebar-content">
        <button @click="setAdminDictionariesPage" class="sidebar-btn" title="Словари">
          <img class="ui-icon ui-icon--muted" src="/resources/free-icon-font-books-medical.png" alt="Словари" />
        </button>
        <button @click="setAdminLessonsPage" class="sidebar-btn" title="Уроки">
          <img class="ui-icon ui-icon--muted" src="/resources/free-icon-font-attribution-pencil.png" alt="Уроки" />
        </button>
        <button @click="setAdminVoicePage" class="sidebar-btn" title="Разговорная практика">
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
    </aside>

    <main class="main">
      <div class="topbar">
        <span class="title">{{ title }}</span>
      </div>
      <div class="content">
        <component :is="currentPage" />
      </div>
    </main>

    <ManualWindow ref="manualWindowRef" />
  </div>
</template>

<script setup>
import { ref, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import DictionariesPage from '../pages/DictionariesPage.vue'
import AdminLessonsPage from '../pages/AdminLessonsPage.vue'
import AdminVoicePage from '../pages/AdminVoicePage.vue'
import ManualWindow from './ManualWindow.vue'

const router = useRouter()
const manualWindowRef = ref(null)
const currentPage = shallowRef(DictionariesPage)
const title = ref('VAVEnglish.словари')

const setAdminDictionariesPage = () => {
  currentPage.value = DictionariesPage
  title.value = 'VAVEnglish.словари'
}
const setAdminLessonsPage = () => {
  currentPage.value = AdminLessonsPage
  title.value = 'VAVEnglish.уроки'
}
const setAdminVoicePage = () => {
  currentPage.value = AdminVoicePage
  title.value = 'VAVEnglish.голосовые уроки'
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
<style scoped>
.admin-shell {
  width: 100vw;
  height: 100vh;
  display: flex;
  background: transparent;
}

.sidebar {
  width: 70px;
  background: var(--menu-bg);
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
  transition: all 0.2s;
  display: flex;
  align-items: center;
  justify-content: center;
}

.sidebar-btn:hover {
  background: var(--accent);
  transform: none;
}

.sidebar-bottom {
  margin-top: auto;
  display: flex;
  flex-direction: column;
}

.main {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.topbar {
  padding: 12px 20px;
}

.title {
  color: var(--text);
  font-size: 14px;
  font-weight: 600;
}

.content {
  flex: 1;
  overflow-y: auto;
}
</style>
