import type { On, SessionStartInput } from 'claude-code'
import { describe, expect, mock, test } from 'claude-code/testing'

const SESSION: SessionStartInput = { surface: 'terminal', isInteractive: true, cwd: '/work' }

const engine = (on: On) => {
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 'test-session' }))
  on('tool.register', ($, e) => ({ value: { tool: e.name } }))
  on('fs.read', () => ({ deny: 'ENOENT' }))
}

describe('setup', () => {
  test('the first session suggests /braniac:setup and asks for the editor once', async ($, on) => {
    mock.clock(on)
    mock.store(on)
    mock.env(on, {})
    const toasts: string[] = []
    const suggestions: string[] = []

    engine(on)
    on('ui.toast', ($, e) => {
      toasts.push(e.text)
      return { value: undefined }
    })
    on('prompt.suggest', ($, e) => {
      suggestions.push(e.text)
      return { isShown: true }
    })

    await $.session.start(SESSION)

    expect(suggestions).toEqual(['/braniac:setup'])
    expect(toasts).toHaveLength(1)
    expect(toasts[0]).toContain('which editor')

    await $.session.start(SESSION)

    expect(toasts).toHaveLength(1)
    expect(suggestions).toEqual(['/braniac:setup'])
  })

  test('the setup tool saves the editor and returns its steps', async ($, on) => {
    mock.clock(on)
    mock.store(on)
    mock.env(on, {})

    engine(on)
    on('ui.toast', () => ({ value: undefined }))

    await $.session.start(SESSION)

    const saved = await $.tool.call({ tool: 'mcp__braniac__setup', editor: 'intellij' })
    expect(String(saved.result)).toContain('Saved editor: IntelliJ IDEA')
    expect(String(saved.result)).toContain('Settings > Plugins > Marketplace')

    const read = await $.tool.call({ tool: 'mcp__braniac__setup' })
    expect(String(read.result)).toContain('Saved editor: IntelliJ IDEA')
    expect(String(read.result)).toContain('View > Tool Windows > Braniac')
  })

  test('the setup tool supports the CLI browser sidebar', async ($, on) => {
    mock.clock(on)
    mock.store(on)
    mock.env(on, {})

    engine(on)
    on('ui.toast', () => ({ value: undefined }))

    await $.session.start(SESSION)

    const saved = await $.tool.call({ tool: 'mcp__braniac__setup', editor: 'cli' })
    expect(String(saved.result)).toContain('Saved editor: Claude Code CLI')
    expect(String(saved.result)).toContain('npm run cli')

    const read = await $.tool.call({ tool: 'mcp__braniac__setup' })
    expect(String(read.result)).toContain('Saved editor: Claude Code CLI')
    expect(String(read.result)).toContain('browser window beside the Claude Code terminal')
  })

  test('an editor already saved needs no suggestion', async ($, on) => {
    mock.clock(on)
    mock.store(on, { 'braniac:editor': 'vscode' })
    mock.env(on, {})
    const suggestions: string[] = []

    engine(on)
    on('prompt.suggest', ($, e) => {
      suggestions.push(e.text)
      return { isShown: true }
    })

    await $.session.start(SESSION)

    expect(suggestions).toEqual([])
  })
})
