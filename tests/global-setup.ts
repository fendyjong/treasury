import { createDatabase, dropDatabase } from '../scripts/db-admin.mjs'
import { migrate } from '../scripts/migrate.mjs'

export default async function setup() {
  const address = await createDatabase('treasury_test')
  try {
    await migrate(address)
  } catch (error) {
    await dropDatabase(address)
    throw error
  }
  process.env.DATABASE_URL = address

  return () => dropDatabase(address)
}
