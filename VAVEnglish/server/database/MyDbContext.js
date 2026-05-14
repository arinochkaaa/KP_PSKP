// -контекст бд: sequelize и модели
import { sequelize } from '../config/database.js'
import { initModels } from '../models/index.js'

class MyDbContext {
  constructor() {
    this.sequelize = sequelize

    if (!this.sequelize) {
      throw new Error('Sequelize not initialized. Call initializeDatabase first.')
    }

    const models = initModels(this.sequelize)
    Object.assign(this, models)
  }

  async initialize() {
    await this.sequelize.sync({ alter: false })
  }

  entry(obj) {
    return obj
  }
  saveChanges() {}
  dispose() {}
}

export { MyDbContext }
