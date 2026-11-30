import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises'
const read = (file) => readFile(new URL(file, import.meta.url), 'utf8')
const corpus = [...JSON.parse(await read('homepage.json')), ...JSON.parse(await read('curated.json'))]
const worker = (await read('worker.mjs')).replace("import corpus from './corpus.json' with { type: 'json' }", () => 'const corpus = ' + JSON.stringify(corpus))
await mkdir('dist/server', { recursive: true })
await mkdir('dist/.openai', { recursive: true })
await writeFile('dist/server/index.js', worker)
await copyFile('.openai/hosting.json', 'dist/.openai/hosting.json')
