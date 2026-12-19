import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const TIMEOUT_MS = 15_000
const COLD_START_BUDGET_MS = 2500

function hasCommand(cmd) {
  try {
    execFileSync('which', [cmd], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

async function runSmokeTest() {
  const cwd = process.cwd()
  const electronBin = path.join(cwd, 'node_modules', '.bin', 'electron')
  const mainEntry = path.join(cwd, 'out', 'main', 'index.js')

  if (!fs.existsSync(mainEntry)) {
    throw new Error(`Missing built main entry: ${mainEntry}. Run "pnpm build" first.`)
  }

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lithedesk-test-'))
  const env = {
    ...process.env,
    LITHEDESK_USER_DATA_DIR: userDataDir,
    LITHEDESK_SMOKE_TEST: '1'
  }
  if (process.env.LITHEDESK_SMOKE_SCREENSHOT_DIR) {
    env.LITHEDESK_SMOKE_SCREENSHOT_DIR = process.env.LITHEDESK_SMOKE_SCREENSHOT_DIR
  }

  const needsXvfb = !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY && hasCommand('xvfb-run')
  const electronArgs = ['--disable-gpu', '--disable-features=Vulkan', cwd]
  const cmd = needsXvfb ? 'xvfb-run' : electronBin
  const args = needsXvfb ? ['-a', electronBin, ...electronArgs] : electronArgs

  try {
    const { stdout, stderr, exitCode } = await new Promise((resolve, reject) => {
      const child = spawn(cmd, args, {
        cwd,
        env,
        stdio: ['ignore', 'pipe', 'pipe']
      })

      let out = ''
      let err = ''
      let settled = false

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true
          child.kill('SIGKILL')
          reject(new Error(`Electron smoke test timed out after ${TIMEOUT_MS}ms.\nSTDOUT:\n${out}\nSTDERR:\n${err}`))
        }
      }, TIMEOUT_MS)

      child.stdout.on('data', (chunk) => {
        out += chunk.toString('utf8')
      })
      child.stderr.on('data', (chunk) => {
        err += chunk.toString('utf8')
      })

      child.on('error', (error) => {
        if (!settled) {
          settled = true
          clearTimeout(timer)
          reject(error)
        }
      })

      child.on('close', (code) => {
        if (!settled) {
          settled = true
          clearTimeout(timer)
          resolve({ stdout: out, stderr: err, exitCode: code ?? 1 })
        }
      })
    })

    const match = stdout.match(/LITHEDESK_SMOKE_OK\s+(\{.*\})/)
    if (!match) {
      throw new Error(
        `Did not find LITHEDESK_SMOKE_OK JSON in stdout (exitCode=${exitCode}).\nSTDOUT:\n${stdout}\nSTDERR:\n${stderr}`
      )
    }

    const payload = JSON.parse(match[1])
    if (payload.offlineLock !== true) {
      throw new Error(`Expected offlineLock === true, got: ${JSON.stringify(payload.offlineLock)}`)
    }
    if (typeof payload.coldStartMs !== 'number' || Number.isNaN(payload.coldStartMs)) {
      throw new Error(`Expected numeric coldStartMs, got: ${JSON.stringify(payload.coldStartMs)}`)
    }

    const rssMb = typeof payload.rssBytes === 'number'
      ? (payload.rssBytes / (1024 * 1024)).toFixed(1)
      : 'n/a'
    const budgetStatus = payload.coldStartMs <= COLD_START_BUDGET_MS ? 'PASS' : 'OVER_BUDGET'

    console.log(
      `Electron smoke test OK: coldStartMs=${payload.coldStartMs}ms (budget ${COLD_START_BUDGET_MS}ms: ${budgetStatus}), rss=${rssMb}MB, offlineLock=${payload.offlineLock}`
    )
    if (Array.isArray(payload.screenshots) && payload.screenshots.length > 0) {
      console.log(`Screenshots: ${payload.screenshots.join(', ')}`)
    }
  } finally {
    fs.rmSync(userDataDir, { recursive: true, force: true })
  }
}

runSmokeTest().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err))
  process.exit(1)
})
