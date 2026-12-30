#!/usr/bin/env node
// The server is TypeScript that shares its network code with the studio's pages; tsx loads it as it is.
import { register } from 'tsx/esm/api'

register()
await import('../src/main.ts')
