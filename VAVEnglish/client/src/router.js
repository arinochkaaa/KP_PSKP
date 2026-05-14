import { createRouter, createWebHistory } from 'vue-router'
import AuthWindow from './components/pages/AuthWindow.vue'
import UserMenuWindow from './components/pages/UserMenuWindow.vue'
import AdminMenuWindow from './components/windows/AdminMenuWindow.vue'
import RegistrationWindow from './components/pages/RegistrationWindow.vue'
import ConfirmRegistrationWindow from './components/windows/ConfirmRegistrationWindow.vue'
import ManualWindow from './components/windows/ManualWindow.vue'
import AdminVoicePage from './components/pages/AdminVoicePage.vue'
import VoiceChatPage from './components/pages/VoiceChatPage.vue'

const routes = [
  { path: '/', redirect: '/auth' },
  { path: '/auth', name: 'auth', component: AuthWindow },
  { path: '/register', name: 'register', component: RegistrationWindow },
  { path: '/confirm', name: 'confirm', component: ConfirmRegistrationWindow },
  { path: '/user', name: 'user', component: UserMenuWindow },
  { path: '/admin', name: 'admin', component: AdminMenuWindow },
   { path: '/voice', name: 'voice', component: VoiceChatPage },
    { path: '/admin/voice', name: 'adminVoice', component: AdminVoicePage }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

export default router