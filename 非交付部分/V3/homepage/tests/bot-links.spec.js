import { describe, expect, it, vi, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import ChatBot from '../src/components/ChatBot.vue'

afterEach(() => vi.unstubAllGlobals())
async function openChat() {
  const w = mount(ChatBot, {global: {stubs: {
    RouterLink: {props: ['to'], template: '<a :href="to"><slot /></a>'},
  }}})
  await w.find('.bot-fab').trigger('click')
  return w
}
async function ask(w, question) {
  await w.find('form input').setValue(question)
  await w.find('form').trigger('submit')
  await flushPromises()
}
const ok = {ok:true, json:async()=>({answer:'我做了《为官一方》。',links:[{label:'游戏',to:'/project/weiguan-yifang'}]})}

describe('云端分身', () => {
  it('把自由提问和最近的完整轮次送到模型，来源卡去重', async () => {
    const api = vi.fn().mockResolvedValue(ok)
    vi.stubGlobal('fetch',api)
    const w = await openChat()
    await ask(w,'一个新问题')
    await ask(w,'其中你负责什么？')
    expect(JSON.parse(api.mock.calls[1][1].body).messages.map(m=>m.content))
      .toEqual(['一个新问题','我做了《为官一方》。','其中你负责什么？'])
    expect(w.findAll('.bot-link-btn')).toHaveLength(2)
    expect(w.find('.bot-link-btn').attributes('href')).toBe('/project/weiguan-yifang')
    w.unmount()
  })
  it('接口失败可以重试，失败不进入后续上下文', async () => {
    const api = vi.fn().mockResolvedValueOnce({ok:false,status:503}).mockResolvedValue(ok)
    vi.stubGlobal('fetch',api)
    const w = await openChat()
    await ask(w,'希望了解你的游戏')
    expect(w.text()).toContain('问答服务暂时无法生成回复')
    await w.find('.bot-msg button').trigger('click')
    await flushPromises()
    expect(JSON.parse(api.mock.calls[1][1].body).messages).toHaveLength(1)
    expect(w.text()).toContain('我做了《为官一方》')
    w.unmount()
  })
  it('主入口连接中断时自动换路，并复用已接通的入口', async () => {
    const api = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(ok)
    vi.stubGlobal('fetch',api)
    const w = await openChat()
    await ask(w,'你为什么喜欢萝卜？')
    expect(api.mock.calls[0][0]).toContain('.ms.show/')
    expect(api.mock.calls[1][0]).toContain('.chatgpt.site/')
    expect(api.mock.calls[1][1].body).toBe(api.mock.calls[0][1].body)
    expect(w.findAll('.from-me')).toHaveLength(1)
    await ask(w,'这是什么外号？')
    expect(api.mock.calls[2][0]).toBe(api.mock.calls[1][0])
    w.unmount()
  })
  it('推荐问题也调用模型', async () => {
    const api = vi.fn().mockResolvedValue(ok)
    vi.stubGlobal('fetch',api)
    const w = await openChat()
    await w.find('.bot-quick-chip').trigger('click')
    await flushPromises()
    expect(api).toHaveBeenCalledOnce()
    w.unmount()
  })
})
