import { readFile, writeFile, readdir } from 'node:fs/promises'
import { site, skills, projects, experiences, education } from '../src/data/site.js'

const docs = []
function add(title, to, body) {
  const plain = body.replace(/<[^>]+>/g, '').replace(/\*\*|^#{1,6} /gm, '').trim()
  docs.push({ title, to, body: plain })
}
add('关于刘博康 · 学校、兴趣、技能和经历', '/about', [
  site.bio, skills.join('、'), ...education.map(e => e.school + ' ' + e.desc),
  ...experiences.map(e => e.org + ' ' + e.role + ' ' + e.desc),
].join('\n'))
add('我的项目一览', '/', projects.map(p => p.title + '：' + p.short + '。我的职责：' + p.role).join('\n'))
for (const p of projects) {
  const route = '/project/' + p.id
  const sections = p.long.split(/\n(?=### )/)
  const details = sections.filter(s => /^### [^\n]*(?:职责|分工|局限|边界)/.test(s)).join('\n')
  add(p.title, route, [p.short, p.role, p.desc, details].filter(Boolean).join('\n'))
  for (const section of sections) add(p.title, route, section)
}
const notesDir = new URL('../src/content/notes/', import.meta.url)
for (const file of (await readdir(notesDir)).filter(f => f.endsWith('.md')).sort()) {
  const md = await readFile(new URL(file, notesDir), 'utf8')
  const [, front, body] = md.split(/^---\s*$/m)
  const title = front.match(/^title:\s*(.+)$/m)?.[1]
  if (!title || !body) throw Error('Invalid note: ' + file)
  const route = '/knowledge/note/' + file.slice(0,-3)
  for (const section of body.replace(/```[\s\S]*?```/g, '').split(/\n(?=## )/)) {
    if (section.trim()) add(title, route, section)
  }
}
await writeFile(new URL('../server/twin/homepage.json', import.meta.url), JSON.stringify(docs, null, 2) + '\n')
