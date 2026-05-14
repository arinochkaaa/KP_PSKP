<template>
  <div class="auth-overlay">
    <div class="auth-modal">
      <div class="modal-header">
        <span class="logo">VAVEnglish™</span>
        <div class="window-controls">
          <button @click="minimizeWindow" class="win-btn">─</button>
          <button @click="closeWindow" class="win-btn close">✕</button>
        </div>
      </div>

      <div class="modal-body">
        <div class="logo-icon">
          <div class="icon-circle" aria-hidden="true">
            <img class="ui-icon ui-icon--muted auth-logo-icon" src="/resources/free-icon-font-apple-books.png" alt="" />
          </div>
        </div>
        <h2>Добро пожаловать!</h2>
        <p v-if="errorMessage" class="error-message">{{ errorMessage }}</p>

        <input 
          type="email" 
          v-model="email" 
          placeholder="Введите email"
          class="auth-input"
        />
        <input 
          type="password" 
          v-model="password" 
          placeholder="Введите пароль"
          class="auth-input"
        />

        <label class="checkbox">
          <input type="checkbox" v-model="isAutoLogIn" />
          <span>Запомнить меня</span>
        </label>

        <button @click="logIn" class="btn btn-accent btn-login">Войти</button>
        <button @click="openRegistrationWindow" class="btn btn-outline btn-register">Регистрация</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()
const email = ref('admin')
const password = ref('admin')
const isAutoLogIn = ref(false)
const errorMessage = ref('')

const logIn = async () => {
  errorMessage.value = ''
 
  try {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.value, password: password.value })
    })
    const result = await response.json()
    
    if (result.success) {
      localStorage.setItem('currentUserId', result.user.id)
      localStorage.setItem('user', JSON.stringify(result.user))
      
      if (result.user.isAdmin) {
        router.push('/admin')
      } else {
        router.push('/user')
      }
    } else {
      errorMessage.value = result.message || 'Неверный email или пароль'
    }
  } catch (error) {
    errorMessage.value = 'Ошибка подключения к серверу'
  }
}

const openRegistrationWindow = () => {
  router.push('/register')
}

const minimizeWindow = () => {}
const closeWindow = () => { router.push('/') }
</script>
<style scoped>
.auth-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
}

.auth-modal {
  width: 360px;
  background: white;
  border-radius: 20px;
  overflow: hidden;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
}

.modal-header {
  background: var(--modal-accent);
  padding: 12px 16px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.logo {
  color: #000;
  font-weight: 600;
  font-size: 14px;
}

.window-controls {
  display: flex;
  gap: 8px;
}

.win-btn {
  background: none;
  border: none;
  color: #000;
  font-size: 16px;
  cursor: pointer;
  width: 24px;
  height: 24px;
  border-radius: 4px;
  transition: all 0.2s;
}

.win-btn:hover {
  background: rgba(0, 0, 0, 0.12);
}

.win-btn.close:hover {
  background: #f44336;
}

.modal-body {
  padding: 30px 24px 40px;
  text-align: center;
}

.logo-icon {
  margin-bottom: 20px;
}

.icon-circle {
  width: 80px;
  height: 80px;
  background: var(--surface-2);
  border: none;
  border-radius: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto;
}

.auth-logo-icon {
  width: 34px;
  height: 34px;
}

.modal-body h2 {
  color: var(--text);
  font-size: 22px;
  margin-bottom: 10px;
}

.error-message {
  color: #f44336;
  font-size: 14px;
  margin-bottom: 15px;
}

.auth-input {
  width: 100%;
  padding: 12px;
  margin-bottom: 12px;
  font-size: 14px;
  transition: all 0.3s;
}

.auth-input:focus {
  outline: none;
}

.checkbox {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 20px;
  font-size: 13px;
  color: var(--muted-text);
  cursor: pointer;
}

.btn-login {
  width: 100%;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  margin-bottom: 12px;
  transition: all 0.3s;
}

.btn-login:hover {
  transform: translateY(-1px);
}

.btn-register {
  width: 100%;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s;
}

.btn-register:hover {
  transform: translateY(-1px);
}
</style>