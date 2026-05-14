import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import path from 'path'
import { fileURLToPath } from 'url'
import { initializeDatabase } from './config/database.js'
import { Database } from './database/Database.js'
import { Hash } from './services/Hash.js'
import { MailTransfer } from './services/MailTransfer.js'


dotenv.config()

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const app = express()
const port = process.env.PORT || 3000

app.use(cors())
app.use(express.json())

const publicResourcesDir = path.join(__dirname, '..', 'client', 'public', 'resources')
app.use('/resources', express.static(publicResourcesDir))
app.use('/Resources', express.static(publicResourcesDir))

let db

const pendingEmailCodes = new Map()

function generateVerificationCode() {
  return String(Math.floor(100000 + Math.random() * 900000))
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase()
}

async function startServer() {
  try {
    await initializeDatabase()
    console.log('База данных готова')

    db = new Database()
    await db._unitOfWork._myDbContext.initialize()
    console.log('Таблицы Sequelize синхронизированы с БД')

    await db.createAdmin()
    await db.fillAchievements()
    await db.syncAchievementPhotoPaths()
    console.log('Начальные данные загружены')
    
    app.listen(port, '0.0.0.0', () => {
      console.log(`Сервер слушает 0.0.0.0:${port} (в Docker SPA открывайте через прокси: http://localhost/)`)
    })
  } catch (error) {
    console.error('Ошибка запуска сервера:', error)
  }
}

startServer()

function toPlain(model) {
  return model && typeof model.toJSON === 'function' ? model.toJSON() : model
}

function dictionaryToClient(d) {
  const j = toPlain(d)
  return { id: j.Id, name: j.Name, creatorId: j.CreatorId }
}

function wordToClient(w) {
  const j = toPlain(w)
  return {
    id: j.Id,
    englishSpelling: j.EnglishSpelling,
    transcription: j.Transcription || '',
    russianSpelling: j.RussianSpelling,
    description: j.Description || ''
  }
}

function taskToClient(t) {
  const j = toPlain(t)
  return {
    id: j.Id,
    lessonId: j.LessonId,
    englishSentence: j.EnglishSentence,
    russianSentence: j.RussianSentence
  }
}

function lessonToClient(lesson) {
  const j = toPlain(lesson)
  return {
    id: j.Id,
    name: j.Name,
    theory: j.Theory || '',
    passingPercent: Number(j.PassingPercent ?? 70),
    tasks: (j.Tasks || []).map(taskToClient)
  }
}

function clientLearningModeToDbString(v) {
  const n = Number(v)
  if (n === 0 || n === 1 || n === 2) return String(n)
  return '1'
}

function dbLearningModeToClient(v) {
  if (v === null || v === undefined) return 1
  const s = String(v).trim()
  if (/^[012]$/.test(s)) return parseInt(s, 10)
  if (s === 'sequential') return 0
  if (s === 'spaced') return 1
  return 1
}

app.get('/', (req, res) => {
  res.type('html').send(
    '<!DOCTYPE html><meta charset="utf-8"><title>VAVEnglish API</title>' +
    '<p>Здесь работает только REST API. Откройте приложение (SPA): ' +
    '<a href="http://localhost/">http://localhost/</a> ' +
    'или <a href="https://localhost/">https://localhost/</a></p>' +
    '<p><a href="/api/health">/api/health</a></p>'
  )
})

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Server is running' })
})

// -регистрация
app.post('/api/auth/register', async (req, res) => {
  const { name, email, password } = req.body

  try {
    const normalizedEmail = normalizeEmail(email)
    const emailExists = await db._unitOfWork.repositoryUser.emailExists(email)
    if (emailExists) {
      return res.status(400).json({ success: false, message: 'Пользователь уже существует' })
    }

    const hashedPassword = Hash.hashing(password)
    
    const user = {
      Name: name,
      Email: email,
      Password: hashedPassword,
      IsAdmin: false,
      IdEnableLesson: 1
    }

    await db._unitOfWork.repositoryUser.add(user)
    await db._unitOfWork.save()

    const newUser = await db._unitOfWork.repositoryUser.get(email, hashedPassword)
    
    if (newUser) {
      await db._unitOfWork.repositoryUserSettings.add({
        UserId: newUser.Id,
        CountRepeatWordForLearned: 5,
        CountLearningWordSimultaneously: 10,
        ModelLearningWords: '1',
        ModelLearningTasks: '1',
      })
      await db._unitOfWork.save()

      const code = generateVerificationCode()
      pendingEmailCodes.set(normalizedEmail, {
        code,
        userId: newUser.Id,
        name: newUser.Name,
        email: newUser.Email,
        expiresAt: Date.now() + 10 * 60 * 1000
      })
    }

    res.json({ 
      success: true, 
      message: 'Регистрация успешна',
      requiresConfirmation: true,
      user: { 
        id: newUser.Id, 
        name: newUser.Name, 
        email: newUser.Email,
        isAdmin: newUser.IsAdmin 
      }
    })
  } catch (error) {
    console.error('Ошибка регистрации:', error)
    res.status(500).json({ success: false, message: 'Ошибка сервера' })
  }
})

// -повтор кода на почту
app.post('/api/auth/resend', async (req, res) => {
  const { email } = req.body || {}
  const normalizedEmail = normalizeEmail(email)
  if (!normalizedEmail) return res.status(400).json({ success: false, message: 'Укажите email' })

  const pending = pendingEmailCodes.get(normalizedEmail)
  if (!pending) return res.status(400).json({ success: false, message: 'Код не найден или истек' })

  if (Date.now() > pending.expiresAt) {
    pending.code = generateVerificationCode()
    pending.expiresAt = Date.now() + 10 * 60 * 1000
  }

  try {
    const ok = await MailTransfer.sendEmailAsync(pending.email, pending.name, pending.code)
    if (!ok) {
      return res.status(500).json({ success: false, message: 'SMTP не настроен' })
    }
    res.json({ success: true })
  } catch (e) {
    console.warn('Не удалось отправить email:', e?.message || e)
    res.status(500).json({ success: false, message: 'Ошибка отправки email' })
  }
})

// -подтверждение email
app.post('/api/auth/confirm', async (req, res) => {
  const { email, code } = req.body || {}
  const normalizedEmail = normalizeEmail(email)
  const codeStr = String(code || '').trim()

  if (!normalizedEmail || !codeStr) {
    return res.status(400).json({ success: false, message: 'Укажите email и код' })
  }

  const pending = pendingEmailCodes.get(normalizedEmail)
  if (!pending) return res.status(400).json({ success: false, message: 'Код не найден' })
  if (Date.now() > pending.expiresAt) return res.status(400).json({ success: false, message: 'Код истек' })
  if (pending.code !== codeStr) return res.status(400).json({ success: false, message: 'Неверный код' })

  pendingEmailCodes.delete(normalizedEmail)

  try {
    const user = await db._unitOfWork.repositoryUser.getById(pending.userId)
    if (!user) return res.status(404).json({ success: false, message: 'Пользователь не найден' })

    res.json({
      success: true,
      user: { id: user.Id, name: user.Name, email: user.Email, isAdmin: user.IsAdmin }
    })
  } catch (e) {
    console.error('Ошибка confirm:', e)
    res.status(500).json({ success: false, message: 'Ошибка сервера' })
  }
})

// -вход
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body

  try {
    const hashedPassword = Hash.hashing(password)

    const user = await db._unitOfWork.repositoryUser.get(email, hashedPassword)

    if (!user) {
      return res.status(401).json({ success: false, message: 'Неверный email или пароль' })
    }

    res.json({ 
      success: true, 
      user: { id: user.Id, name: user.Name, email: user.Email, isAdmin: user.IsAdmin }
    })
  } catch (error) {
    console.error('Ошибка входа:', error)
    res.status(500).json({ success: false, message: 'Ошибка сервера' })
  }
})

// -профиль пользователя
app.get('/api/auth/user/:id', async (req, res) => {
  try {
    const userId = parseInt(req.params.id)
    const user = await db._unitOfWork.repositoryUser.getById(userId)
    
    if (!user) {
      return res.status(404).json({ success: false, message: 'Пользователь не найден' })
    }

    res.json({
      success: true,
      user: {
        id: user.Id,
        name: user.Name,
        email: user.Email,
        isAdmin: user.IsAdmin,
        idEnableLesson: user.IdEnableLesson
      }
    })
  } catch (error) {
    console.error('Ошибка получения пользователя:', error)
    res.status(500).json({ success: false, message: 'Ошибка сервера' })
  }
})

// -обновление профиля
app.put('/api/auth/user/:id', async (req, res) => {
  const { name, password, idEnableLesson } = req.body
  const userId = parseInt(req.params.id, 10)

  try {
    const user = await db._unitOfWork.repositoryUser.getById(userId)

    if (!user) {
      return res.status(404).json({ success: false, message: 'Пользователь не найден' })
    }

    const updates = {}
    if (name) updates.Name = name
    if (password) updates.Password = Hash.hashing(password)
    if (idEnableLesson != null && idEnableLesson !== '') {
      updates.IdEnableLesson = parseInt(String(idEnableLesson), 10)
    }
    if (Object.keys(updates).length > 0) {
      await user.update(updates)
    }

    res.json({ success: true, message: 'Данные обновлены' })
  } catch (error) {
    console.error('Ошибка обновления:', error)
    res.status(500).json({ success: false, message: 'Ошибка сервера' })
  }
})
// -словари
app.get('/api/dictionaries', async (req, res) => {
  try {
    const userId = parseInt(req.query.userId, 10)
    if (!userId || Number.isNaN(userId)) {
      return res.status(400).json({ error: 'Укажите корректный userId' })
    }
    const dictionaries = await db._unitOfWork.repositoryDictionary.getForUserStudy(userId)
    res.json(dictionaries.map(dictionaryToClient))
  } catch (error) {
    console.error('GET /api/dictionaries:', error)
    res.status(500).json({ error: error.message })
  }
})

app.get('/api/dictionaries/:id/words', async (req, res) => {
  try {
    const dictId = parseInt(req.params.id, 10)
    const words = await db._unitOfWork.repositoryWord.getDictionaryWords(dictId)
    res.json(words.map(wordToClient))
  } catch (error) {
    console.error('GET /api/dictionaries/:id/words:', error)
    res.status(500).json({ error: error.message })
  }
})

app.post('/api/dictionaries', async (req, res) => {
  const { name, creatorId } = req.body
  const cid = parseInt(String(creatorId), 10)
  if (!name || !cid || Number.isNaN(cid)) {
    return res.status(400).json({ success: false, message: 'Укажите название и id пользователя' })
  }
  try {
    await db._unitOfWork.repositoryDictionary.add({ Name: name, CreatorId: cid })
    res.json({ success: true })
  } catch (error) {
    console.error('POST /api/dictionaries:', error)
    res.status(500).json({ success: false, message: error.message })
  }
})

app.put('/api/dictionaries/:id', async (req, res) => {
  const { name } = req.body
  const id = parseInt(req.params.id, 10)
  try {
    const dict = await db._unitOfWork.repositoryDictionary.getById(id)
    if (!dict) {
      return res.status(404).json({ success: false, message: 'Словарь не найден' })
    }
    await dict.update({ Name: name })
    res.json({ success: true })
  } catch (error) {
    console.error('PUT /api/dictionaries:', error)
    res.status(500).json({ success: false })
  }
})

app.delete('/api/dictionaries/:id', async (req, res) => {
  const id = parseInt(req.params.id)
  try {
    await db._unitOfWork.repositoryDictionary.remove({ Id: id })
    await db._unitOfWork.save()
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false })
  }
})
// -слова
app.post('/api/words', async (req, res) => {
  const { englishSpelling, transcription, russianSpelling, description, dictionaryId } = req.body
  try {
    let word = await db._unitOfWork.repositoryWord.find(englishSpelling, russianSpelling)
    if (!word) {
      word = { EnglishSpelling: englishSpelling, Transcription: transcription, RussianSpelling: russianSpelling, Description: description }
      await db._unitOfWork.repositoryWord.add(word)
      word = await db._unitOfWork.repositoryWord.find(englishSpelling, russianSpelling)
    }

    const dict = await db._unitOfWork.repositoryDictionary.getById(dictionaryId)
    if (!dict || !word) {
      return res.status(400).json({ success: false, message: 'Словарь или слово не найдены' })
    }

    const linked = await dict.hasWord(word)
    if (!linked) {
      await dict.addWord(word)
    }
    res.json({ success: true })
  } catch (error) {
    console.error('POST /api/words:', error)
    res.status(500).json({ success: false, message: error.message })
  }
})

app.put('/api/words/:id', async (req, res) => {
  const { englishSpelling, transcription, russianSpelling, description } = req.body
  const id = parseInt(req.params.id, 10)
  try {
    const word = await db._unitOfWork.repositoryWord.getById(id)
    if (!word) {
      return res.status(404).json({ success: false, message: 'Слово не найдено' })
    }
    await word.update({
      EnglishSpelling: englishSpelling,
      Transcription: transcription,
      RussianSpelling: russianSpelling,
      Description: description
    })
    res.json({ success: true })
  } catch (error) {
    console.error('PUT /api/words:', error)
    res.status(500).json({ success: false })
  }
})

app.delete('/api/words/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10)
  const dictionaryId = parseInt(req.query.dictionaryId, 10)
  try {
    const dict = await db._unitOfWork.repositoryDictionary.getById(dictionaryId)
    const word = await db._unitOfWork.repositoryWord.getById(id)
    if (dict && word) {
      await db._unitOfWork.repositoryWord.remove(word, dict)
      await db._unitOfWork.save()
    }
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false })
  }
})
// -грамматика: уроки и задания
app.get('/api/lessons', async (req, res) => {
  try {
    const userId = parseInt(req.query.userId, 10)
    if (!userId || Number.isNaN(userId)) {
      return res.status(400).json({ error: 'Укажите корректный userId' })
    }
    const lessons = await db._unitOfWork.repositoryLesson.getForUser(userId)
    res.json(lessons.map(lessonToClient))
  } catch (error) {
    console.error('GET /api/lessons:', error)
    res.status(500).json({ error: error.message })
  }
})

app.get('/api/lessons/next-after/:afterId', async (req, res) => {
  try {
    const afterId = parseInt(req.params.afterId, 10)
    if (Number.isNaN(afterId)) {
      return res.status(400).json({ error: 'Некорректный id' })
    }
    const next = await db._unitOfWork.repositoryLesson.nextEnableLesson(afterId)
    if (!next) {
      return res.json(null)
    }
    const full = await db._unitOfWork.repositoryLesson.getByIdWithTasks(next.Id)
    res.json(full ? lessonToClient(full) : null)
  } catch (error) {
    console.error('GET /api/lessons/next-after:', error)
    res.status(500).json({ error: error.message })
  }
})
app.get('/api/lessons/:id/tasks', async (req, res) => {
  try {
    const lessonId = parseInt(req.params.id);
    const tasks = await db._unitOfWork.repositoryTask.getLessonTasks(lessonId);
    res.json(tasks.map(taskToClient));
  } catch (error) {
    console.error('GET /api/lessons/:id/tasks:', error);
    res.status(500).json({ error: error.message });
  }
});
app.get('/api/lessons/:id/tasks-count', async (req, res) => {
  try {
    const lessonId = parseInt(req.params.id)
    const tasks = await db._unitOfWork.repositoryTask.getLessonTasks(lessonId)
    res.json({ count: tasks.length })
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})
app.get('/api/lessons/:lessonId/completed-count', async (req, res) => {
  try {
    const lessonId = parseInt(req.params.lessonId, 10)
    const userId = parseInt(req.query.userId, 10)
    if (!userId || Number.isNaN(userId) || Number.isNaN(lessonId)) {
      return res.status(400).json({ error: 'Некорректные параметры' })
    }
    const count = await db._unitOfWork.repositoryLesson.countComplitedTasks(lessonId, userId)
    res.json({ count })
  } catch (error) {
    console.error('GET /api/lessons/.../completed-count:', error)
    res.status(500).json({ error: error.message })
  }
})

app.post('/api/grammar/progress', async (req, res) => {
  try {
    const userId = parseInt(req.body.userId, 10)
    const taskId = parseInt(req.body.taskId, 10)
    if (!userId || !taskId || Number.isNaN(userId) || Number.isNaN(taskId)) {
      return res.status(400).json({ success: false, message: 'Некорректные данные' })
    }
    const done = await db._unitOfWork.repositoryGrammarProgress.isTaskComplited(userId, taskId)
    if (done) {
      return res.json({ success: true, already: true })
    }
    await db._unitOfWork.repositoryGrammarProgress.add({ UserId: userId, TaskId: taskId })
    res.json({ success: true })
  } catch (error) {
    console.error('POST /api/grammar/progress:', error)
    res.status(500).json({ success: false, message: error.message })
  }
})

// -статистика
app.post('/api/statistics/increment-task', async (req, res) => {
  try {
    const userId = parseInt(req.body.userId, 10)
    if (!userId || Number.isNaN(userId)) {
      return res.status(400).json({ success: false })
    }
    let stat = await db._unitOfWork.repositoryStatistics.getUserToday(userId)
    if (stat) {
      await stat.update({ TasksCount: (stat.TasksCount || 0) + 1 })
    } else {
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      await db._unitOfWork.repositoryStatistics.add({
        UserId: userId,
        Date: today,
        TasksCount: 1,
        WordCount: 0
      })
    }
    res.json({ success: true })
  } catch (error) {
    console.error('POST /api/statistics/increment-task:', error)
    res.status(500).json({ success: false })
  }
})

app.post('/api/statistics/increment-word', async (req, res) => {
  try {
    const userId = parseInt(req.body.userId, 10)
    if (!userId || Number.isNaN(userId)) {
      return res.status(400).json({ success: false })
    }
    let stat = await db._unitOfWork.repositoryStatistics.getUserToday(userId)
    if (stat) {
      await stat.update({ WordCount: (stat.WordCount || 0) + 1 })
    } else {
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      await db._unitOfWork.repositoryStatistics.add({
        UserId: userId,
        Date: today,
        TasksCount: 0,
        WordCount: 1
      })
    }
    res.json({ success: true })
  } catch (error) {
    console.error('POST /api/statistics/increment-word:', error)
    res.status(500).json({ success: false })
  }
})

app.get('/api/statistics/graph/:userId', async (req, res) => {
  try {
    const userId = parseInt(req.params.userId, 10)
    if (!userId || Number.isNaN(userId)) {
      return res.status(400).json({ error: 'Некорректный userId' })
    }
    const wordsByDay = await db._unitOfWork.repositoryStatistics.countWordsForGraph(userId)
    const tasksByDay = await db._unitOfWork.repositoryStatistics.countTasksForGraph(userId)
    const period = wordsByDay.length
    const labels = []
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    for (let i = 0; i < period; i++) {
      const d = new Date(today)
      d.setDate(today.getDate() - (period - i - 1))
      labels.push(
        d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
      )
    }
    res.json({ wordsByDay, tasksByDay, labels })
  } catch (error) {
    console.error('GET /api/statistics/graph:', error)
    res.status(500).json({ error: error.message })
  }
})

app.get('/api/statistics/summary/:userId', async (req, res) => {
  try {
    const userId = parseInt(req.params.userId, 10)
    if (!userId || Number.isNaN(userId)) {
      return res.status(400).json({ error: 'Некорректный userId' })
    }
    const [
      wordsTotal,
      tasksTotal,
      wordsToday,
      tasksToday
    ] = await Promise.all([
      db._unitOfWork.repositoryStatistics.wordsCountSum(userId),
      db._unitOfWork.repositoryStatistics.tasksCountSum(userId),
      db._unitOfWork.repositoryStatistics.wordsCountTodaySum(userId),
      db._unitOfWork.repositoryStatistics.tasksCountTodaySum(userId)
    ])
    res.json({
      wordsTotal: wordsTotal || 0,
      tasksTotal: tasksTotal || 0,
      wordsToday: wordsToday || 0,
      tasksToday: tasksToday || 0
    })
  } catch (error) {
    console.error('GET /api/statistics/summary:', error)
    res.status(500).json({ error: error.message })
  }
})

app.get('/api/statistics/leaderboard', async (req, res) => {
  try {
    const type = req.query.type === 'tasks' ? 'tasks' : 'words'
    const period = ['day', 'week', 'all'].includes(req.query.period)
      ? req.query.period
      : 'week'
    const rows = await db._unitOfWork.repositoryStatistics.getAll()
    const filtered = filterStatisticsByPeriod(rows, period)
    const grouped = new Map()
    for (const s of filtered) {
      const uid = s.UserId
      if (uid == null) continue
      if (!grouped.has(uid)) {
        grouped.set(uid, { count: 0, sum: 0 })
      }
      const g = grouped.get(uid)
      g.count++
      g.sum += type === 'tasks' ? (s.TasksCount || 0) : (s.WordCount || 0)
    }
    const out = []
    for (const [uid, data] of grouped) {
      const user = await db._unitOfWork.repositoryUser.getById(uid)
      out.push({
        name: user?.Name || '—',
        count: data.sum,
        perDay: data.count ? +(data.sum / data.count).toFixed(2) : 0
      })
    }
    out.sort((a, b) => b.count - a.count)
    res.json(out)
  } catch (error) {
    console.error('GET /api/statistics/leaderboard:', error)
    res.status(500).json({ error: error.message })
  }
})

// -достижения

function normalizeServerAchievementPhotoPath(p) {
  let s = String(p || '').trim()
  if (!s) return ''
  if (/^https?:\/\//i.test(s) || s.startsWith('data:')) return s
  if (s.startsWith('/Resources/')) s = '/resources/' + s.slice('/Resources/'.length)
  else if (s.startsWith('/RESOURCES/')) s = '/resources/' + s.slice('/RESOURCES/'.length)
  if (!s.startsWith('/')) s = `/${s.replace(/^\/+/, '')}`
  return s
}

function achievementToClientRow(achievement, unlocked) {
  const j = toPlain(achievement)
  const rawPhoto = j.PhotoPath ?? j.photoPath ?? ''
  return {
    id: j.Id,
    name: j.Name,
    photoPath: normalizeServerAchievementPhotoPath(rawPhoto),
    unlocked: !!unlocked
  }
}

async function computeAchievementUnlockFlags(userId) {
  const wordsCountSum = await db._unitOfWork.repositoryStatistics.wordsCountSum(userId)
  const taskCountSum = await db._unitOfWork.repositoryStatistics.tasksCountSum(userId)
  const wordsCountDay = await db._unitOfWork.repositoryStatistics.wordsCountTodaySum(userId)
  const tasksCountDay = await db._unitOfWork.repositoryStatistics.tasksCountTodaySum(userId)
  const periodVisit7 = await db._unitOfWork.repositoryStatistics.periodVisitCount(userId, 7)
  const periodVisit15 = await db._unitOfWork.repositoryStatistics.periodVisitCount(userId, 15)
  const periodVisit30 = await db._unitOfWork.repositoryStatistics.periodVisitCount(userId, 30)

  return [
    wordsCountSum >= 100,
    taskCountSum >= 100,
    wordsCountSum >= 1000,
    taskCountSum >= 1000,
    wordsCountSum >= 5000,
    taskCountSum >= 5000,
    wordsCountDay >= 100,
    tasksCountDay >= 100,
    wordsCountDay >= 500,
    tasksCountDay >= 500,
    wordsCountDay >= 1000,
    tasksCountDay >= 1000,
    periodVisit7 === 7,
    periodVisit15 === 15,
    periodVisit30 === 30
  ]
}

app.post('/api/achievements/check', async (req, res) => {
  const { userId, previousUnlockedIds } = req.body
  const prevIds = Array.isArray(previousUnlockedIds) ? previousUnlockedIds : []

  try {
    const allAchievements = await db._unitOfWork.repositoryAchievement.getAll()
    const flags = await computeAchievementUnlockFlags(userId)
    
    const newUnlocked = []
    for (let i = 0; i < allAchievements.length; i++) {
      const isUnlocked = flags[i] === true
      const wasUnlocked = prevIds.includes(allAchievements[i].Id)
      
      if (isUnlocked && !wasUnlocked) {
        newUnlocked.push({
          id: allAchievements[i].Id,
          name: allAchievements[i].Name,
          photoPath: normalizeServerAchievementPhotoPath(allAchievements[i].PhotoPath)
        })
      }
    }
    
    res.json({ newUnlocked })
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})
app.get('/api/achievements/user/:userId', async (req, res) => {
  try {
    const userId = parseInt(req.params.userId, 10)
    if (!userId || Number.isNaN(userId)) {
      return res.status(400).json({ error: 'Некорректный userId' })
    }
    const all = await db._unitOfWork.repositoryAchievement.getAll()
    const flags = await computeAchievementUnlockFlags(userId)
    const sorted = [...all].sort((a, b) => a.Id - b.Id)
    const out = sorted.map((row, i) =>
      achievementToClientRow(row, flags[i] === true)
    )
    res.json(out)
  } catch (error) {
    console.error('GET /api/achievements/user:', error)
    res.status(500).json({ error: error.message })
  }
})

// -лексикон: прогресс

app.get('/api/lexicon/progress/:userId/:dictionaryId', async (req, res) => {
  try {
    const userId = parseInt(req.params.userId, 10)
    const dictionaryId = parseInt(req.params.dictionaryId, 10)
    const words = await db._unitOfWork.repositoryWord.getDictionaryWords(dictionaryId)
    const wordIds = words.map((w) => w.Id)
    const progresses = await db._unitOfWork.repositoryLexiconProgress.findByUserAndWordIds(userId, wordIds)
    const settingsRow = await db._unitOfWork.repositoryUserSettings.getByUserId(userId)
    const learnedThreshold = settingsRow?.CountRepeatWordForLearned ?? 5
    const list = progresses.map((p) => {
      const j = toPlain(p)
      const progressCount = j.ProgressCount ?? 0
      return {
        wordId: j.WordId,
        progressCount,
        isLearned: progressCount >= learnedThreshold,
      }
    })
    res.json(list)
  } catch (error) {
    console.error('GET /api/lexicon/progress:', error)
    res.status(500).json({ error: error.message })
  }
})

app.post('/api/lexicon/clear-dictionary', async (req, res) => {
  try {
    const userId = parseInt(req.body.userId, 10)
    const dictionaryId = parseInt(req.body.dictionaryId, 10)
    if (!userId || !dictionaryId) {
      return res.status(400).json({ success: false })
    }
    await db._unitOfWork.repositoryLexiconProgress.clearDictionarySuccess(userId, dictionaryId)
    res.json({ success: true })
  } catch (error) {
    console.error('POST /api/lexicon/clear-dictionary:', error)
    res.status(500).json({ success: false })
  }
})

app.post('/api/lexicon/clear-all', async (req, res) => {
  try {
    const userId = parseInt(req.body.userId, 10)
    if (!userId) {
      return res.status(400).json({ success: false })
    }
    await db._unitOfWork.repositoryLexiconProgress.clearAllDictionariesSuccess(userId)
    res.json({ success: true })
  } catch (error) {
    console.error('POST /api/lexicon/clear-all:', error)
    res.status(500).json({ success: false })
  }
})
// -голосовой чат
app.get('/api/voice/lessons', async (req, res) => {
  try {
    const [lessons] = await db._unitOfWork._myDbContext.sequelize.query(
      'SELECT Id, Title, Difficulty FROM VoiceLessons ORDER BY Difficulty, Id'
    )
    res.json(lessons)
  } catch (error) {
    console.error('GET /api/voice/lessons:', error)
    res.status(500).json({ error: error.message })
  }
})

app.get('/api/voice/lesson/:id', async (req, res) => {
  try {
    const lessonId = parseInt(req.params.id)
    
    const [lesson] = await db._unitOfWork._myDbContext.sequelize.query(
      `SELECT Id, Title, Text FROM VoiceLessons WHERE Id = ${lessonId}`
    )
    
    const [questions] = await db._unitOfWork._myDbContext.sequelize.query(
      `SELECT TOP 5 Id, Question, QuestionType 
       FROM VoiceQuestions 
       WHERE LessonId = ${lessonId} 
       ORDER BY NEWID()`
    )
    
    for (const q of questions) {
      if (Number(q.QuestionType) === 2) {
        const [options] = await db._unitOfWork._myDbContext.sequelize.query(
          `SELECT Id, OptionText, IsCorrect FROM VoiceQuestionOptions WHERE QuestionId = ${q.Id}`
        )
        q.options = options
      }
    }
    
    res.json({ lesson: lesson[0], questions })
  } catch (error) {
    console.error('GET /api/voice/lesson/:id:', error)
    res.status(500).json({ error: error.message })
  }
})

// -диктовка: текст и сравнение
function cleanText(text) {
  if (!text) return ''
  return String(text)
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function splitIntoSentences(text) {
  const normalized = normalizeText(text)
  const sentences = []
  const regex = /[^.!?]+[.!?]+/g
  let match
  
  while ((match = regex.exec(normalized)) !== null) {
    sentences.push({
      original: match[0].trim(),
      cleaned: match[0].trim().toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}\s]/gu, ''),
      startIndex: match.index,
      endIndex: regex.lastIndex
    })
  }
  
  if (sentences.length === 0 && normalized.trim()) {
    sentences.push({
      original: normalized.trim(),
      cleaned: normalized.trim().toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}\s]/gu, ''),
      startIndex: 0,
      endIndex: normalized.length
    })
  }
  
  return sentences
}

function splitUserByOriginalWordCounts(originalSentences, userText) {
  const userWords = cleanText(userText).split(/\s+/).filter(Boolean)
  if (!userWords.length) return []

  let cursor = 0
  const out = []

  const overlapScore = (origWords, candWords) => {
    if (!origWords.length || !candWords.length) return 0
    let matches = 0
    const used = new Array(candWords.length).fill(false)
    for (const w of origWords) {
      for (let i = 0; i < candWords.length; i++) {
        if (!used[i] && candWords[i] === w) {
          used[i] = true
          matches++
          break
        }
      }
    }
    return matches / Math.max(origWords.length, candWords.length)
  }

  for (let i = 0; i < originalSentences.length; i++) {
    const origWords = cleanText(originalSentences[i].original).split(/\s+/).filter(Boolean)
    const expected = Math.max(1, origWords.length)
    const remaining = userWords.length - cursor
    if (remaining <= 0) break

    const reserveForNext = Math.max(0, originalSentences.length - i - 1)
    const maxForCurrent = Math.max(1, remaining - reserveForNext)
    const minLen = Math.min(maxForCurrent, Math.max(1, expected - 2))
    const maxLen = Math.min(maxForCurrent, Math.max(minLen, expected + 3))

    let best = null
    for (let shift = 0; shift <= 2; shift++) {
      const start = cursor + shift
      if (start >= userWords.length) continue
      const remFromStart = userWords.length - start
      if (remFromStart <= 0) continue
      const localMaxLen = Math.min(maxLen, remFromStart)
      const localMinLen = Math.min(minLen, localMaxLen)
      for (let len = localMinLen; len <= localMaxLen; len++) {
        const cand = userWords.slice(start, start + len)
        const score = overlapScore(origWords, cand)
        if (!best || score > best.score) {
          best = { start, len, score, cand }
        }
      }
    }

    let chunkWords = []
    if (best && best.score >= 0.18) {
      chunkWords = best.cand
      cursor = best.start + best.len
    } else {
      const take = Math.min(expected, maxForCurrent)
      chunkWords = userWords.slice(cursor, cursor + take)
      cursor += take
    }

    const chunk = chunkWords.join(' ').trim()
    if (!chunk) continue

    out.push({
      original: chunk,
      cleaned: chunk,
      startIndex: 0,
      endIndex: 0
    })
  }

  if (cursor < userWords.length) {
    const tail = userWords.slice(cursor).join(' ').trim()
    if (tail) {
      if (out.length) {
        out[out.length - 1].original = `${out[out.length - 1].original} ${tail}`.trim()
        out[out.length - 1].cleaned = out[out.length - 1].original
      } else {
        out.push({ original: tail, cleaned: tail, startIndex: 0, endIndex: 0 })
      }
    }
  }

  return out
}

function alignSentences(originals, users) {
  const alignment = []
  
  let userIndex = 0

  const calculateSimilarity = (orig, user) => {
    if (!orig || !user) return 0
    if (orig.cleaned === user.cleaned) return 100

    const wordsOrig = orig.cleaned.split(/\s+/).filter(Boolean)
    const wordsUser = user.cleaned.split(/\s+/).filter(Boolean)
    if (!wordsOrig.length && !wordsUser.length) return 100
    if (!wordsOrig.length || !wordsUser.length) return 0

    let matches = 0
    for (const w of wordsUser) {
      if (wordsOrig.includes(w)) matches++
    }
    const jaccard = (matches / Math.max(wordsOrig.length, wordsUser.length)) * 100

    const maxLen = Math.max(orig.cleaned.length, user.cleaned.length, 1)
    const lev = levenshteinDistance(orig.cleaned, user.cleaned)
    const levRatio = (1 - lev / maxLen) * 100

    return Math.min(100, Math.max(jaccard, levRatio * 0.95))
  }

  for (let i = 0; i < originals.length; i++) {
    let bestMatch = null
    let bestScore = 0
    let bestIndex = -1

    const windowEnd = Math.min(users.length, userIndex + 6)
    for (let j = userIndex; j < windowEnd; j++) {
      const score = calculateSimilarity(originals[i], users[j])
      if (score > bestScore) {
        bestScore = score
        bestMatch = users[j]
        bestIndex = j
      }
      if (score > 92) break
    }

    if (bestMatch && bestScore > 32) {
      alignment.push({
        original: originals[i],
        user: bestMatch,
        similarity: Math.round(bestScore),
      })
      userIndex = bestIndex + 1
    } else {
      alignment.push({
        original: originals[i],
        user: null,
        similarity: 0,
      })
      if (userIndex < users.length) userIndex += 1
    }
  }

  for (let j = userIndex; j < users.length; j++) {
    alignment.push({
      original: null,
      user: users[j],
      similarity: 0
    })
  }

  return alignment
}

function findDetailedErrors(originalText, userText) {
  const errors = []

  if (!userText) {
    const words = originalText.split(/\s+/)
    return words.map((w, i) => ({
      position: i + 1,
      wrong: '[пропущено]',
      correct: w,
      type: 'missing'
    }))
  }

  const clean = (w) =>
    String(w || '')
      .toLowerCase()
      .normalize('NFC')
      .replace(/[^\p{L}\p{N}']/gu, '')

  const origWords = originalText.split(/\s+/).map(clean)
  const userWords = userText.split(/\s+/).map(clean)

  let i = 0
  let j = 0

  while (i < origWords.length || j < userWords.length) {
    const orig = origWords[i]
    const usr = userWords[j]

    if (orig === usr) {
      i++
      j++
      continue
    }

    if (orig && userWords[j + 1] === orig) {
      errors.push({
        position: i + 1,
        wrong: '[пропущено]',
        correct: orig,
        type: 'missing'
      })
      i++
      continue
    }

    if (usr && origWords[i + 1] === usr) {
      errors.push({
        position: i + 1,
        wrong: usr,
        correct: '[лишнее слово]',
        type: 'extra'
      })
      j++
      continue
    }

    if (orig && usr) {
      const distance = levenshteinDistance(orig, usr)
      const isTypo = distance <= 2

      errors.push({
        position: i + 1,
        wrong: usr,
        correct: orig,
        type: isTypo ? 'typo' : 'word'
      })

      i++
      j++
      continue
    }

    if (orig) {
      errors.push({
        position: i + 1,
        wrong: '[пропущено]',
        correct: orig,
        type: 'missing'
      })
      i++
    } else if (usr) {
      errors.push({
        position: j + 1,
        wrong: usr,
        correct: '[лишнее слово]',
        type: 'extra'
      })
      j++
    }
  }

  return errors
}
function deduplicateSentences(sentences) {
  const seen = new Set()
  return sentences.filter(s => {
    if (seen.has(s.cleaned)) return false
    seen.add(s.cleaned)
    return true
  })
}
function normalizeText(text) {
  if (!text) return ''
  return String(text)
    .toLowerCase()
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .replace(/([.!?])\s*/g, '$1 ')
    .replace(/\s+([.!?])/g, '$1')
    .replace(/[^\p{L}\p{N}\s.!?]/gu, '')
    .trim()
}
function levenshteinDistance(a, b) {
  const matrix = []
  for (let i = 0; i <= b.length; i++) matrix[i] = [i]
  for (let j = 0; j <= a.length; j++) matrix[0][j] = j
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i-1) === a.charAt(j-1)) {
        matrix[i][j] = matrix[i-1][j-1]
      } else {
        matrix[i][j] = Math.min(matrix[i-1][j-1] + 1, matrix[i][j-1] + 1, matrix[i-1][j] + 1)
      }
    }
  }
  return matrix[b.length][a.length]
}

function averageSimilarity(sentenceResults) {
  if (!sentenceResults.length) return 0
  const sum = sentenceResults.reduce((acc, row) => acc + (Number(row.similarity) || 0), 0)
  return Math.round(sum / sentenceResults.length)
}

const retellingStopWords = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'than', 'to', 'of', 'in', 'on', 'at',
  'for', 'from', 'with', 'without', 'by', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'am', 'do', 'does', 'did', 'done', 'have', 'has', 'had', 'having', 'it', 'its', 'this',
  'that', 'these', 'those', 'there', 'their', 'them', 'they', 'he', 'she', 'we', 'you', 'i',
  'my', 'your', 'his', 'her', 'our', 'as', 'so', 'because', 'about', 'into', 'up', 'down',
  'out', 'over', 'under', 'again', 'very', 'can', 'could', 'should', 'would', 'will', 'just',
  'и', 'в', 'во', 'на', 'с', 'со', 'по', 'к', 'ко', 'а', 'но', 'или', 'что', 'это', 'как',
  'он', 'она', 'они', 'мы', 'вы', 'я', 'его', 'ее', 'их', 'для', 'от', 'из', 'за', 'у'
])

function getRetellingKeywords(text) {
  const words = cleanText(text)
    .split(/\s+/)
    .map((w) => w.replace(/^'+|'+$/g, ''))
    .filter((w) => w.length > 2 && !retellingStopWords.has(w))

  const freq = new Map()
  for (const word of words) {
    freq.set(word, (freq.get(word) || 0) + 1)
  }

  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([word]) => word)
}

function calculateRetellingScore(originalText, userText) {
  const originalKeywords = getRetellingKeywords(originalText)
  const userKeywords = new Set(getRetellingKeywords(userText))
  const originalSentences = splitIntoSentences(originalText)
  const userClean = cleanText(userText)

  if (!originalKeywords.length || !userClean) {
    return {
      score: 0,
      matchedKeywords: [],
      missingKeywords: originalKeywords.slice(0, 12),
      coveredSentences: 0,
      totalSentences: originalSentences.length,
    }
  }

  const matchedKeywords = originalKeywords.filter((word) => userKeywords.has(word))
  const missingKeywords = originalKeywords.filter((word) => !userKeywords.has(word))
  const keywordScore = matchedKeywords.length / originalKeywords.length

  const coveredSentences = originalSentences.filter((sentence) => {
    const sentenceKeywords = getRetellingKeywords(sentence.original)
    if (!sentenceKeywords.length) return false
    const matched = sentenceKeywords.filter((word) => userKeywords.has(word)).length
    return matched / sentenceKeywords.length >= 0.35
  }).length
  const sentenceScore = originalSentences.length ? coveredSentences / originalSentences.length : 0

  const userLengthRatio = Math.min(1, cleanText(userText).split(/\s+/).filter(Boolean).length / Math.max(1, originalKeywords.length * 0.6))
  const score = Math.round((keywordScore * 0.6 + sentenceScore * 0.3 + userLengthRatio * 0.1) * 100)

  return {
    score,
    matchedKeywords: matchedKeywords.slice(0, 20),
    missingKeywords: missingKeywords.slice(0, 20),
    coveredSentences,
    totalSentences: originalSentences.length,
  }
}

app.post('/api/voice/check-dictation', async (req, res) => {
  const { originalText, userText } = req.body

  const originalSentences = splitIntoSentences(originalText)
  const rawUserSentences = splitIntoSentences(userText || '')
  let userSentences = deduplicateSentences(rawUserSentences)

  const userWordsCount = cleanText(userText || '').split(/\s+/).filter(Boolean).length
  if (originalSentences.length > 1 && userWordsCount >= 4 && userSentences.length <= 1) {
    userSentences = splitUserByOriginalWordCounts(originalSentences, userText || '')
  }

  const alignment = alignSentences(originalSentences, userSentences)
  
  let correctSentences = 0
  const sentenceResults = []
  
  for (const item of alignment) {
    if (!item.original) {
      sentenceResults.push({
        original: '[лишнее предложение]',
        user: item.user.original,
        correct: false,
        similarity: 0,
        errors: [{
          position: 1,
          wrong: item.user.original,
          correct: '[нет в оригинале]',
          type: 'extra'
        }]
      })
      continue
    }
    
    const isCorrect = item.user && item.similarity >= 72
    if (isCorrect) correctSentences++
    
    const errors = item.user 
      ? findDetailedErrors(item.original.original, item.user.original)
      : findDetailedErrors(item.original.original, '')
    
    sentenceResults.push({
      original: item.original.original,
      user: item.user?.original || '[пропущено]',
      correct: isCorrect,
      similarity: item.similarity,
      errors
    })
  }
  
  const accuracy = averageSimilarity(sentenceResults)

  const grammarErrors = []
  for (let i = 0; i < originalSentences.length; i++) {
    const orig = originalSentences[i].original
    const user = userSentences[i]?.original || ''
    
    if (!user) continue
    
    const origFirstChar = orig.charAt(0)
    const userFirstChar = user.charAt(0)
    if (origFirstChar === origFirstChar.toUpperCase() && 
        userFirstChar !== userFirstChar.toUpperCase() && userFirstChar) {
      grammarErrors.push({
        type: 'capitalization',
        message: `Предложение ${i+1} должно начинаться с заглавной буквы`,
        position: i + 1
      })
    }
    
    const origLastChar = orig.charAt(orig.length - 1)
    const userLastChar = user.charAt(user.length - 1)
    if (origLastChar.match(/[.!?]/) && userLastChar !== origLastChar && userLastChar) {
      grammarErrors.push({
        type: 'punctuation',
        message: `В конце предложения ${i+1} должен быть знак "${origLastChar}"`,
        position: i + 1
      })
    }
  }

  res.json({ 
    accuracy, 
    totalSentences: originalSentences.length,
    correctSentences,
    sentenceResults,
    grammarErrors
  })
})

app.post('/api/voice/check-retelling', async (req, res) => {
  const { originalText, userText } = req.body || {}

  try {
    const result = calculateRetellingScore(originalText || '', userText || '')
    res.json({
      ...result,
      userText: String(userText || '').trim(),
    })
  } catch (error) {
    console.error('POST /api/voice/check-retelling:', error)
    res.status(500).json({ score: 0, userText: String(userText || '').trim(), error: error.message })
  }
})
// -голос: проверка ответов
app.post('/api/voice/check-answer', async (req, res) => {
  const { questionId, userAnswer } = req.body

  try {
    const [question] = await db._unitOfWork._myDbContext.sequelize.query(
      `SELECT Answer FROM VoiceQuestions WHERE Id = ${questionId}`
    )
    
    const correctAnswer = question[0]?.Answer || ''
    const userAnswerLower = userAnswer?.toLowerCase().trim() || ''
    const correctAnswerLower = correctAnswer.toLowerCase().trim()

    const isCorrect = userAnswerLower === correctAnswerLower || 
                      (correctAnswerLower && userAnswerLower.includes(correctAnswerLower)) ||
                      (userAnswerLower && correctAnswerLower.includes(userAnswerLower))

    res.json({ 
      correct: isCorrect, 
      correctAnswer: correctAnswer
    })
  } catch (error) {
    console.error('Ошибка в /api/voice/check-answer:', error)
    res.status(500).json({ correct: false, error: error.message })
  }
})

app.post('/api/voice/check-choice', async (req, res) => {
  const { optionId } = req.body

  try {
    const [option] = await db._unitOfWork._myDbContext.sequelize.query(
      `SELECT IsCorrect FROM VoiceQuestionOptions WHERE Id = ${optionId}`
    )
    
    const isCorrect = option[0]?.IsCorrect === true || option[0]?.IsCorrect === 1

    res.json({ correct: isCorrect })
  } catch (error) {
    console.error('Ошибка в /api/voice/check-choice:', error)
    res.status(500).json({ correct: false, error: error.message })
  }
})
// -голос: сохранение прогресса
app.post('/api/voice/save-progress', async (req, res) => {
  const { userId, lessonId, accuracy, grade } = req.body

  try {
    const [existing] = await db._unitOfWork._myDbContext.sequelize.query(
      `SELECT Id FROM VoiceProgress 
       WHERE UserId = ${userId} AND LessonId = ${lessonId} 
       AND CAST(CompletedAt AS DATE) = CAST(GETDATE() AS DATE)`
    )
    
    if (existing && existing.length > 0) {
      await db._unitOfWork._myDbContext.sequelize.query(
        `UPDATE VoiceProgress 
         SET Accuracy = ${accuracy}, Grade = ${grade}, CompletedAt = GETDATE()
         WHERE Id = ${existing[0].Id}`
      )
    } else {
      await db._unitOfWork._myDbContext.sequelize.query(
        `INSERT INTO VoiceProgress (UserId, LessonId, Accuracy, Grade, CompletedAt) 
         VALUES (${userId}, ${lessonId}, ${accuracy}, ${grade}, GETDATE())`
      )
    }
    
    res.json({ success: true })
  } catch (error) {
    console.error('Ошибка сохранения прогресса:', error)
    res.status(500).json({ success: false, error: error.message })
  }
})
// -админ: голосовые уроки
app.get('/api/admin/voice/lessons', async (req, res) => {
  try {
    const [lessons] = await db._unitOfWork._myDbContext.sequelize.query(
      'SELECT l.*, u.Name as CreatorName FROM VoiceLessons l JOIN Users u ON l.CreatedBy = u.Id ORDER BY l.Id DESC'
    )
    res.json(lessons)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.post('/api/admin/voice/lessons', async (req, res) => {
  const { title, text, difficulty, createdBy } = req.body
  
  await db._unitOfWork._myDbContext.sequelize.query(
    `INSERT INTO VoiceLessons (Title, Text, Difficulty, CreatedBy) 
     VALUES ('${title.replace(/'/g, "''")}', '${text.replace(/'/g, "''")}', ${difficulty}, ${createdBy})`
  )
  
  res.json({ success: true })
})
app.get('/api/admin/voice/questions/:id/options', async (req, res) => {
  const id = parseInt(req.params.id);
  try {
    const [options] = await db._unitOfWork._myDbContext.sequelize.query(
      `SELECT Id, OptionText, IsCorrect FROM VoiceQuestionOptions WHERE QuestionId = ${id}`
    );
    res.json(options);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});
app.put('/api/admin/voice/lessons/:id', async (req, res) => {
  const { title, text, difficulty } = req.body
  const id = parseInt(req.params.id)
  
  await db._unitOfWork._myDbContext.sequelize.query(
    `UPDATE VoiceLessons SET Title = '${title.replace(/'/g, "''")}', Text = '${text.replace(/'/g, "''")}', Difficulty = ${difficulty} WHERE Id = ${id}`
  )
  
  res.json({ success: true })
})

app.delete('/api/admin/voice/lessons/:id', async (req, res) => {
  const id = parseInt(req.params.id)
  
  await db._unitOfWork._myDbContext.sequelize.query(
    `DELETE FROM VoiceLessons WHERE Id = ${id}`
  )
  
  res.json({ success: true })
})

// -админ: вопросы к уроку
app.get('/api/admin/voice/lessons/:id/questions', async (req, res) => {
  const lessonId = parseInt(req.params.id)
  
  const [questions] = await db._unitOfWork._myDbContext.sequelize.query(
    `SELECT q.*, 
      (SELECT COUNT(*) FROM VoiceQuestionOptions WHERE QuestionId = q.Id) as OptionsCount
     FROM VoiceQuestions q WHERE q.LessonId = ${lessonId}`
  )

  for (const q of questions) {
    if (Number(q.QuestionType) === 2) {
      const [options] = await db._unitOfWork._myDbContext.sequelize.query(
        `SELECT Id, OptionText, IsCorrect FROM VoiceQuestionOptions WHERE QuestionId = ${q.Id}`
      )
      q.options = options
    }
  }
  
  res.json(questions)
})

app.post('/api/admin/voice/questions/dictation', async (req, res) => {
  const { lessonId, question, answer } = req.body
  
  await db._unitOfWork._myDbContext.sequelize.query(
    `INSERT INTO VoiceQuestions (LessonId, Question, Answer, QuestionType) 
     VALUES (${lessonId}, '${question.replace(/'/g, "''")}', '${answer.replace(/'/g, "''")}', 1)`
  )
  
  res.json({ success: true })
})

app.post('/api/admin/voice/questions/choice', async (req, res) => {
  const { lessonId, question, options } = req.body
  
  const [result] = await db._unitOfWork._myDbContext.sequelize.query(
    `INSERT INTO VoiceQuestions (LessonId, Question, QuestionType) 
     OUTPUT INSERTED.Id
     VALUES (${lessonId}, '${question.replace(/'/g, "''")}', 2)`
  )
  
  const questionId = result[0].Id
  
  for (const opt of options) {
    if (opt.text.trim()) {
      await db._unitOfWork._myDbContext.sequelize.query(
        `INSERT INTO VoiceQuestionOptions (QuestionId, OptionText, IsCorrect) 
         VALUES (${questionId}, '${opt.text.replace(/'/g, "''")}', ${opt.isCorrect ? 1 : 0})`
      )
    }
  }
  
  res.json({ success: true })
})

app.put('/api/admin/voice/questions/:id', async (req, res) => {
  const id = parseInt(req.params.id)
  const { question, answer, questionType } = req.body
  
  if (questionType === 1) {
    await db._unitOfWork._myDbContext.sequelize.query(
      `UPDATE VoiceQuestions SET Question = '${question.replace(/'/g, "''")}', Answer = '${answer.replace(/'/g, "''")}' WHERE Id = ${id}`
    )
  }
  
  res.json({ success: true })
})

app.delete('/api/admin/voice/questions/:id', async (req, res) => {
  const id = parseInt(req.params.id)

  await db._unitOfWork._myDbContext.sequelize.query(
    `DELETE FROM VoiceQuestionOptions WHERE QuestionId = ${id}`
  )

  await db._unitOfWork._myDbContext.sequelize.query(
    `DELETE FROM VoiceQuestions WHERE Id = ${id}`
  )
  
  res.json({ success: true })
})
// -админ: уроки грамматики
app.get('/api/admin/lessons', async (req, res) => {
  try {
    const lessons = await db._unitOfWork.repositoryLesson.getAll()
    res.json(lessons.map(lessonToClient))
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.post('/api/admin/lessons', async (req, res) => {
  const { name, theory, passingPercent } = req.body
  try {
    await db._unitOfWork.repositoryLesson.add({ Name: name, Theory: theory, PassingPercent: passingPercent })
    await db._unitOfWork.save()
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false, message: error.message })
  }
})

app.put('/api/admin/lessons/:id', async (req, res) => {
  const id = parseInt(req.params.id)
  const { name, theory, passingPercent } = req.body
  try {
    const lesson = await db._unitOfWork.repositoryLesson.getById(id)
    if (!lesson) return res.status(404).json({ success: false })
    lesson.Name = name
    lesson.Theory = theory
    lesson.PassingPercent = passingPercent
    await db._unitOfWork.update(lesson)
    await db._unitOfWork.save()
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false })
  }
})

app.delete('/api/admin/lessons/:id', async (req, res) => {
  const id = parseInt(req.params.id)
  try {
    const lesson = await db._unitOfWork.repositoryLesson.getById(id)
    if (!lesson) return res.status(404).json({ success: false })
    await db._unitOfWork.repositoryTask.removeRange(lesson.Tasks)
    await db._unitOfWork.repositoryLesson.remove(lesson)
    await db._unitOfWork.save()
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false })
  }
})

// -админ: задания урока
app.post('/api/admin/tasks', async (req, res) => {
  const { lessonId, englishSentence, russianSentence } = req.body
  try {
    await db._unitOfWork.repositoryTask.add({ LessonId: lessonId, EnglishSentence: englishSentence, RussianSentence: russianSentence })
    await db._unitOfWork.save()
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false })
  }
})

app.put('/api/admin/tasks/:id', async (req, res) => {
  const id = parseInt(req.params.id)
  const { englishSentence, russianSentence } = req.body
  try {
    const task = await db._unitOfWork.repositoryTask.getById(id)
    if (!task) return res.status(404).json({ success: false })
    task.EnglishSentence = englishSentence
    task.RussianSentence = russianSentence
    await db._unitOfWork.update(task)
    await db._unitOfWork.save()
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false })
  }
})

app.delete('/api/admin/tasks/:id', async (req, res) => {
  const id = parseInt(req.params.id)
  try {
    const task = await db._unitOfWork.repositoryTask.getById(id)
    if (!task) return res.status(404).json({ success: false })
    await db._unitOfWork.repositoryTask.remove(task)
    await db._unitOfWork.save()
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false })
  }
})

// -админ: пользователи и назначения
app.get('/api/admin/users', async (req, res) => {
  try {
    const users = await db._unitOfWork.repositoryUser.getAll()
    const rows = users
      .filter((u) => !u.IsAdmin)
      .map((u) => ({ id: u.Id, username: u.Name, email: u.Email, isAdmin: u.IsAdmin }))
    res.json(rows)
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.get('/api/admin/lessons/:id/users', async (req, res) => {
  const lessonId = parseInt(req.params.id)
  try {
    const lesson = await db._unitOfWork.repositoryLesson.getById(lessonId)
    const users = lesson ? lesson.Users : []
    res.json(users.map(u => ({ id: u.Id, username: u.Name })))
  } catch (error) {
    res.status(500).json({ error: error.message })
  }
})

app.post('/api/admin/lessons/:id/users', async (req, res) => {
  const lessonId = parseInt(req.params.id)
  const { userId } = req.body
  try {
    const lesson = await db._unitOfWork.repositoryLesson.getById(lessonId)
    const user = await db._unitOfWork.repositoryUser.getById(userId)
    if (!lesson || !user) return res.status(404).json({ success: false })
    await lesson.addUser(user)
    await db._unitOfWork.save()
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false })
  }
})

app.delete('/api/admin/lessons/:id/users', async (req, res) => {
  const lessonId = parseInt(req.params.id)
  const { userId } = req.body
  try {
    const lesson = await db._unitOfWork.repositoryLesson.getById(lessonId)
    const user = await db._unitOfWork.repositoryUser.getById(userId)
    if (!lesson || !user) return res.status(404).json({ success: false })
    await lesson.removeUser(user)
    await db._unitOfWork.save()
    res.json({ success: true })
  } catch (error) {
    res.status(500).json({ success: false })
  }
})

// -голос: средний балл
app.get('/api/voice/average/:userId', async (req, res) => {
  const userId = parseInt(req.params.userId)
  try {
    const [result] = await db._unitOfWork._myDbContext.sequelize.query(
      `SELECT AVG(CAST(Grade AS FLOAT)) as avgGrade FROM VoiceProgress WHERE UserId = ${userId}`
    )
    const avg = result[0]?.avgGrade ? Math.round(result[0].avgGrade) : 0
    res.json({ average: avg })
  } catch (error) {
    console.error('Ошибка получения среднего балла:', error)
    res.status(500).json({ average: 0 })
  }
})

// -лексикон: шаг прогресса слова
app.post('/api/lexicon/update-progress', async (req, res) => {
  const { userId, wordId, progressCount } = req.body;
  try {
    let progress = await db._unitOfWork.repositoryLexiconProgress.get(userId, wordId);
    if (!progress) {
      await db._unitOfWork.repositoryLexiconProgress.add({
        UserId: userId,
        WordId: wordId,
        ProgressCount: progressCount ?? 1,
      })
    } else {
      const nextCount = (progress.ProgressCount || 0) + 1
      await progress.update({ ProgressCount: nextCount })
    }
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false });
  }
});

// -статистика: фильтр по периоду
function filterStatisticsByPeriod(statRows, period) {
  const plain = statRows.map((s) => toPlain(s));
  const now = new Date();
  const toLocalKey = (value) => {
    const d = new Date(value)
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  }
  if (period === 'day') {
    const todayStr = toLocalKey(now)
    return plain.filter((s) => {
      const dStr = toLocalKey(s.Date)
      return dStr === todayStr;
    });
  }
   if (period === 'week') {
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    return plain.filter((s) => new Date(s.Date) >= weekAgo);
  }
  return plain;
}
// -настройки обучения
app.get('/api/auth/user/:id/settings', async (req, res) => {
  try {
    const userId = parseInt(req.params.id)

    const [settings] = await db._unitOfWork._myDbContext.sequelize.query(
      'SELECT * FROM UserSettings WHERE UserId = :userId',
      { replacements: { userId } }
    )

    if (settings && settings.length > 0) {
      const row = settings[0]
      res.json({
        success: true,
        settings: {
          modeLearningWords: dbLearningModeToClient(row.ModelLearningWords),
          modeLearningTasks: dbLearningModeToClient(row.ModelLearningTasks),
          countRepeatWordForLearned: row.CountRepeatWordForLearned,
          countLearningWordSimultaneously: row.CountLearningWordSimultaneously,
        },
      })
    } else {
      res.json({
        success: true,
        settings: {
          modeLearningWords: 1,
          modeLearningTasks: 1,
          countRepeatWordForLearned: 5,
          countLearningWordSimultaneously: 10,
        },
      })
    }
  } catch (error) {
    console.error('Ошибка получения настроек:', error)
    res.status(500).json({ success: false })
  }
})

app.put('/api/auth/user/:id/settings', async (req, res) => {
  const { modeLearningWords, modeLearningTasks, countRepeatWordForLearned, countLearningWordSimultaneously } = req.body
  const userId = parseInt(req.params.id, 10)

  try {
    let settings = await db._unitOfWork.repositoryUserSettings.getByUserId(userId)

    const mlw = clientLearningModeToDbString(modeLearningWords)
    const mlt = clientLearningModeToDbString(modeLearningTasks)
    const cr = Number(countRepeatWordForLearned) || 5
    const cs = Number(countLearningWordSimultaneously) || 10

    if (!settings) {
      await db._unitOfWork.repositoryUserSettings.add({
        UserId: userId,
        CountRepeatWordForLearned: cr,
        CountLearningWordSimultaneously: cs,
        ModelLearningWords: mlw,
        ModelLearningTasks: mlt,
      })
    } else {
      await db._unitOfWork._myDbContext.sequelize.query(
        `UPDATE UserSettings
         SET ModelLearningWords = :mlw,
             ModelLearningTasks = :mlt,
             CountRepeatWordForLearned = :cr,
             CountLearningWordSimultaneously = :cs
         WHERE UserId = :userId`,
        { replacements: { mlw, mlt, cr, cs, userId } }
      )
    }
    
    await db._unitOfWork.save()
    res.json({ success: true })
  } catch (error) {
    console.error('Ошибка сохранения настроек:', error)
    res.status(500).json({ success: false, error: error.message })
  }
})