import { Op } from 'sequelize'

class RepositoryStatistics {
  constructor(context) {
    this._context = context
    this.disposed = false
  }

  static get PERIOD() { return 14 }

  async getAll() {
    const stats = await this._context.Statistics.findAll()
    return stats
  }

  async getById(id) {
    const stat = await this._context.Statistics.findByPk(id)
    return stat
  }

  async getUserToday(userId) {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    
    const stat = await this._context.Statistics.findOne({
      where: {
        UserId: userId,
        Date: {
          [Op.gte]: today,
          [Op.lt]: new Date(today.getTime() + 24 * 60 * 60 * 1000)
        }
      }
    })
    return stat
  }

  async add(statistics) {
    const newStat = await this._context.Statistics.create(statistics)
    return newStat
  }

  async update(id, data) {
    const stat = await this.getById(id)
    if (stat) {
      await stat.update(data)
      return stat
    }
    return null
  }

  async countWordsForGraph(userId) {
    const countWords = new Array(RepositoryStatistics.PERIOD).fill(0)
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    for (let i = 0; i < RepositoryStatistics.PERIOD; i++) {
      const targetDate = new Date(today)
      targetDate.setDate(today.getDate() - (RepositoryStatistics.PERIOD - i - 1))
      targetDate.setHours(0, 0, 0, 0)
      
      const nextDate = new Date(targetDate)
      nextDate.setDate(targetDate.getDate() + 1)
      
      const stat = await this._context.Statistics.findOne({
        where: {
          UserId: userId,
          Date: {
            [Op.gte]: targetDate,
            [Op.lt]: nextDate
          }
        }
      })
      
      if (stat) {
        countWords[i] = stat.WordCount
      }
    }
    return countWords
  }

  async countTasksForGraph(userId) {
    const countTasks = new Array(RepositoryStatistics.PERIOD).fill(0)
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    for (let i = 0; i < RepositoryStatistics.PERIOD; i++) {
      const targetDate = new Date(today)
      targetDate.setDate(today.getDate() - (RepositoryStatistics.PERIOD - i - 1))
      targetDate.setHours(0, 0, 0, 0)
      
      const nextDate = new Date(targetDate)
      nextDate.setDate(targetDate.getDate() + 1)
      
      const stat = await this._context.Statistics.findOne({
        where: {
          UserId: userId,
          Date: {
            [Op.gte]: targetDate,
            [Op.lt]: nextDate
          }
        }
      })
      
      if (stat) {
        countTasks[i] = stat.TasksCount
      }
    }
    return countTasks
  }

  async wordsCountSum(userId) {
    const result = await this._context.Statistics.sum('WordCount', {
      where: { UserId: userId }
    })
    return result || 0
  }

  async tasksCountSum(userId) {
    const result = await this._context.Statistics.sum('TasksCount', {
      where: { UserId: userId }
    })
    return result || 0
  }

  async wordsCountTodaySum(userId) {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const tomorrow = new Date(today)
    tomorrow.setDate(today.getDate() + 1)
    
    const result = await this._context.Statistics.sum('WordCount', {
      where: {
        UserId: userId,
        Date: {
          [Op.gte]: today,
          [Op.lt]: tomorrow
        }
      }
    })
    return result || 0
  }

  async tasksCountTodaySum(userId) {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const tomorrow = new Date(today)
    tomorrow.setDate(today.getDate() + 1)
    
    const result = await this._context.Statistics.sum('TasksCount', {
      where: {
        UserId: userId,
        Date: {
          [Op.gte]: today,
          [Op.lt]: tomorrow
        }
      }
    })
    return result || 0
  }

  async periodVisitCount(userId, countDays) {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const pastDate = new Date(today)
    pastDate.setDate(today.getDate() - countDays)
    
    const count = await this._context.Statistics.count({
      where: {
        UserId: userId,
        Date: {
          [Op.gte]: pastDate,
          [Op.lt]: today
        }
      }
    })
    return count
  }

  dispose(disposing) {
    if (!this.disposed && disposing) {
      this.disposed = true
    }
  }
}

export { RepositoryStatistics }