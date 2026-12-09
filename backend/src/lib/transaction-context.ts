import { AsyncLocalStorage } from "node:async_hooks"
import type { DatabaseTransaction } from "../db/index.js"
export const transactionContext = new AsyncLocalStorage<DatabaseTransaction>()
