import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ClientTabs } from './ClientTabs'
import { AGENT_TOOLS, EXAMPLE, FEATURES, RECIPE_GROUPS, clientSetups } from './content'
import { Example } from './Example'
import { Features } from './Features'
import { Recipes } from './Recipes'
import { Setup } from './Setup'


describe('the MCP page', () => {
  it('marks the three tools that can spend as paid', () => {
    expect(AGENT_TOOLS.filter((tool) => tool.paid).map((tool) => tool.name)).toEqual(['generate_image', 'generate_video', 'edit_video'])
  })

  it('gives each agent a tab, numbered steps and one button that copies what it needs', () => {
    const clients = clientSetups()
    expect(clients.map((client) => client.label)).toEqual(['OpenClaw', 'Hermes', 'Cursor', 'Any agent', 'Other'])
    const tabs = renderToStaticMarkup(createElement(ClientTabs, { clients, value: 'hermes', onChange: () => {} }))
    expect(tabs.match(/role="tab"/g)).toHaveLength(clients.length)
    expect(tabs.match(/aria-selected="true"/g)).toHaveLength(1)
    for (const client of clients) {
      const html = renderToStaticMarkup(createElement(Setup, { client }))
      for (const step of client.steps) expect(html).toContain(step.title)
      expect(html.match(/<button/g)).toHaveLength(client.steps.filter((step) => step.code).length + 1)
      expect(html).toContain(client.action.label)
      // The button copies something the steps show.
      expect(client.steps.some((step) => step.code === client.action.copies)).toBe(true)
    }
  })

  it('writes each agent’s config with the server’s path in it', () => {
    const entry = '/home/dana/antseed-studio/mcp/bin/antseed-studio-mcp.mjs'
    const copies = Object.fromEntries(clientSetups(entry).map((client) => [client.value, client.action.copies]))
    expect(copies.openclaw).toBe(`openclaw mcp add antseed-studio --command node --arg "${entry}"`)
    expect(copies.hermes).toBe(`mcp_servers:\n  antseed_studio:\n    command: "node"\n    args: ["${entry}"]`)
    expect(JSON.parse(copies.cursor)).toEqual({ mcpServers: { 'antseed-studio': { command: 'node', args: [entry] } } })
    expect(copies.other).toBe(copies.cursor)
    expect(copies.prompt).toContain('pnpm mcp check')
    // Funds reach the agent only through the link: its own address is never asked for or handed out as a place to send to.
    expect(copies.prompt).toContain('pnpm mcp fund')
    expect(copies.prompt).not.toContain('pnpm mcp wallet')
  })

  it('names only real tools in what it suggests asking for', () => {
    const real = (name: string) => AGENT_TOOLS.some((tool) => tool.name === name)
    expect(FEATURES.every((feature) => real(feature.tool) && (feature.picture !== null || feature.answer.length > 0))).toBe(true)
    expect(RECIPE_GROUPS.flatMap((group) => group.recipes).every((recipe) => recipe.tools.length > 0 && recipe.tools.every(real) && (recipe.picture !== null || recipe.answer.length > 0))).toBe(true)
    const html = renderToStaticMarkup(createElement(Recipes, { client: clientSetups()[0] }))
    for (const group of RECIPE_GROUPS) for (const recipe of group.recipes) expect(html).toContain(recipe.title)
    expect(renderToStaticMarkup(createElement(Features, { client: clientSetups()[0] })).match(/role="tab"/g)).toHaveLength(FEATURES.length)
  })

  it('marks its opening exchange as an example, and uses only real tool names in it', () => {
    expect(renderToStaticMarkup(createElement(Example, { client: clientSetups()[0] }))).toContain('>Example<')
    const called = EXAMPLE.flatMap((turn) => (turn.who === 'tool' ? [turn.name] : []))
    expect(called.every((name) => AGENT_TOOLS.some((tool) => tool.name === name))).toBe(true)
  })
})
