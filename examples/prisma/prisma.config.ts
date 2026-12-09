import 'dotenv/config'
import { defineConfig, postgres18, postgresDriver } from '@prisma/orm-postgres/config'
import { definePrismaConfig } from 'prisma/config'

export default definePrismaConfig({
  orm: defineConfig({
    contract: {
      path: './prisma/contract.prisma',
      requiredCapabilities: [...postgres18, ...postgresDriver]
    },
    db: {
      connection: process.env.DATABASE_URL
    }
  })
})
