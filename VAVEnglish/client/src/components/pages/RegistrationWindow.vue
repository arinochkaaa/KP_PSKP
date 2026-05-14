<template>
  <div class="auth-overlay">
    <div class="reg-modal">
      <div class="modal-header">
        <span>Регистрация</span>
        <div class="window-controls">
          <button @click="minimizeWindow" class="win-btn">─</button>
          <button @click="closeWindow" class="win-btn close">✕</button>
        </div>
      </div>

      <div class="modal-body">
        <h2>Заполните все поля формы</h2>
        <p v-if="errorMessage" class="error-message">{{ errorMessage }}</p>
        
        <div class="form-row">
          <div class="form-labels">
            <label>Введите имя:</label>
            <label>Введите email:</label>
            <label>Введите пароль:</label>
          </div>
          <div class="form-inputs">
            <input v-model="name" placeholder="От 2 до 20 символов" class="reg-input" />
            <input v-model="email" placeholder="example@mail.com" class="reg-input" />
            <input v-model="password" type="password" placeholder="От 8 до 24 символов" class="reg-input" />
          </div>
        </div>

        <div class="form-buttons">
          <button @click="openAuthWindow" class="btn btn-outline">Назад</button>
          <button @click="register" class="btn btn-accent">Зарегистрироваться</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()
const name = ref('')
const email = ref('')
const password = ref('')
const errorMessage = ref('')

const minimizeWindow = () => {}
const closeWindow = () => { router.push('/auth') }
const openAuthWindow = () => { router.push('/auth') }

const register = async () => {
  errorMessage.value = ''
  
  if (!name.value || !email.value || !password.value) {
    errorMessage.value = 'Заполните все поля'
    return
  }
  
  if (password.value.length < 8) {
    errorMessage.value = 'Пароль должен быть не менее 8 символов'
    return
  }
  
  try {
    const response = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        name: name.value, 
        email: email.value, 
        password: password.value 
      })
    })
    const result = await response.json()
    
    if (result.success) {
      localStorage.setItem('pendingEmail', email.value)
      localStorage.setItem('pendingUser', JSON.stringify(result.user))

      if (result.requiresConfirmation) {
        router.push('/confirm')
      } else {
        localStorage.setItem('currentUserId', result.user.id)
        localStorage.setItem('user', JSON.stringify(result.user))
        router.push(result.user.isAdmin ? '/admin' : '/user')
      }
    } else {
      errorMessage.value = result.message || 'Ошибка регистрации'
    }
  } catch (error) {
    errorMessage.value = 'Ошибка подключения к серверу'
  }
}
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

.reg-modal {
  width: 460px;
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
  color: #000;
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
  cursor: pointer;
  width: 24px;
  height: 24px;
  border-radius: 4px;
}

.win-btn:hover {
  background: rgba(0, 0, 0, 0.12);
}

.modal-body {
  padding: 24px;
}

.modal-body h2 {
  text-align: center;
  font-size: 20px;
  color: var(--text);
  margin-bottom: 24px;
}

.error-message {
  color: #f44336;
  text-align: center;
  margin-bottom: 16px;
  font-size: 14px;
}

.form-row {
  display: flex;
  gap: 20px;
  margin-bottom: 20px;
}

.form-labels {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 120px;
}

.form-labels label {
  height: 46px;
  line-height: 46px;
  font-size: 14px;
  color: var(--muted-text);
}

.form-inputs {
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex: 1;
}

.reg-input {
  height: 46px;
  padding: 0 12px;
  font-size: 14px;
}

.reg-input:focus {
  outline: none;
}

.form-buttons {
  display: flex;
  gap: 15px;
  justify-content: center;
  margin-top: 20px;
}

/* кнопки берём из глобальной темы */
</style>