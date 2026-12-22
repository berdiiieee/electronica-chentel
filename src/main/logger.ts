import path from 'path'
import log from 'electron-log/main'

/** Registro en archivo (logs/main.log, máx. 5 MB y se rota) para saber qué pasó si algo falla. */
export function setupLogger(logsDir: string): typeof log {
  log.transports.file.resolvePathFn = () => path.join(logsDir, 'main.log')
  log.transports.file.maxSize = 5 * 1024 * 1024
  log.transports.file.format = '[{y}-{m}-{d} {h}:{i}:{s}] [{level}] {text}'
  log.transports.console.level = 'info'
  log.errorHandler.startCatching({ showDialog: false })
  return log
}

export default log
