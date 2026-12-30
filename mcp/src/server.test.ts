import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it } from 'vitest'
import { AGENT_TOOLS, clientSetups } from '../../src/components/mcp/content.ts'
import { INSTRUCTIONS, SERVER_NAME, createServer, type Local } from './server.ts'
import type { Studio } from './studio.ts'

async function connected(studio: Partial<Studio>, local: Partial<Local> = {}) {
  const [client, server] = InMemoryTransport.createLinkedPair()
  await createServer(studio as Studio, local as Local, '0.0.0').connect(server)
  const agent = new Client({ name: 'test-agent', version: '0' })
  await agent.connect(client)
  return agent
}

const text = (result: Awaited<ReturnType<Client['callTool']>>) => JSON.parse((result.content as { text: string }[])[0].text) as Record<string, unknown>

describe('the server an agent connects to', () => {
  it('says what it is and lists its tools, marking the ones that cost nothing', async () => {
    const agent = await connected({})
    expect(agent.getServerVersion()).toMatchObject({ name: 'antseed-studio' })
    expect(agent.getInstructions()).toBe(INSTRUCTIONS)
    const { tools } = await agent.listTools()
    expect(tools.map((tool) => tool.name)).toEqual(['list_models', 'generate_image', 'generate_video', 'edit_video', 'check_video', 'forget_video', 'trim_video', 'cut_video', 'join_videos', 'set_sound', 'grab_frame', 'change_speed', 'resize_video', 'add_captions', 'make_gif', 'wallet'])
    expect(tools.filter((tool) => tool.annotations?.readOnlyHint).map((tool) => tool.name)).toEqual(['list_models', 'wallet'])
    expect(tools.find((tool) => tool.name === 'generate_image')?.inputSchema.required).toEqual(['prompt'])
    // The studio's MCP page lists the same tools, and marks the same ones as free.
    expect(AGENT_TOOLS.map((tool) => tool.name)).toEqual(tools.map((tool) => tool.name))
    expect(clientSetups('/x').at(-1)?.action.copies).toContain(`"${SERVER_NAME}"`)
    // No tool takes a spending limit: an agent cannot raise its own.
    expect(JSON.stringify(tools)).not.toMatch(/max_usdc|limit_usdc|budget/i)
  })

  it('passes arguments through and answers as readable text', async () => {
    const seen: unknown[] = []
    const agent = await connected({
      generateImage: async (args) => {
        seen.push(args)
        return { ok: true, files: ['/results/fox.jpg'], cost: '0.03 USDC' }
      },
    })
    const result = await agent.callTool({ name: 'generate_image', arguments: { prompt: 'A red fox', count: 2 } })
    expect(seen).toEqual([{ prompt: 'A red fox', count: 2 }])
    expect(result.isError).toBeFalsy()
    expect(text(result)).toEqual({ files: ['/results/fox.jpg'], cost: '0.03 USDC' })
  })

  it('passes a local edit to ffmpeg\'s side, never to the studio that needs the network', async () => {
    const seen: unknown[] = []
    const agent = await connected(
      {},
      {
        cutVideo: async (args) => {
          seen.push(args)
          return { ok: true, file: '/results/march-cut.mp4' }
        },
      },
    )
    const result = await agent.callTool({ name: 'cut_video', arguments: { video_path: '/clips/march.mp4', remove: [{ start: 2, end: 3.5 }] } })
    expect(seen).toEqual([{ video_path: '/clips/march.mp4', remove: [{ start: 2, end: 3.5 }] }])
    expect(text(result)).toEqual({ file: '/results/march-cut.mp4' })
    const alone = await agent.callTool({ name: 'join_videos', arguments: { clips: [{ video_path: '/clips/march.mp4' }] } }).catch(() => ({ isError: true }))
    expect(alone.isError).toBe(true)
  })

  it('answers a refusal as an error the agent can read, and survives a tool that throws', async () => {
    const agent = await connected({
      wallet: async () => ({ ok: false, reason: 'Base could not be read' }),
      listModels: async () => Promise.reject(new Error('Another server is already running with this agent wallet')),
    })
    const refused = await agent.callTool({ name: 'wallet', arguments: {} })
    expect(refused.isError).toBe(true)
    expect(text(refused)).toEqual({ reason: 'Base could not be read' })
    const thrown = await agent.callTool({ name: 'list_models', arguments: {} })
    expect(thrown.isError).toBe(true)
    expect(text(thrown).reason).toMatch(/already running/)
  })

  it('turns away arguments of the wrong shape before the tool runs', async () => {
    let ran = false
    const agent = await connected({
      generateImage: async () => {
        ran = true
        return { ok: true }
      },
    })
    const result = await agent.callTool({ name: 'generate_image', arguments: { prompt: 'A red fox', count: 9 } }).catch((cause: unknown) => ({ isError: true, content: [{ text: JSON.stringify({ reason: String(cause) }) }] }))
    expect(result.isError).toBe(true)
    expect(ran).toBe(false)
  })
})
