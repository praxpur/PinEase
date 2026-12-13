import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import ts from 'typescript'
import { parse, compileScript } from '@vue/compiler-sfc'
import { createSSRApp } from 'vue'
import { renderToString } from '@vue/server-renderer'

async function sourceModule(path) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText
  return import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
}
const { BlinkTracker, readBlinkScore } = await sourceModule('../src/domain/blink.ts')
const { cuePlan, playReminder } = await sourceModule('../src/lib/audio.ts')

test('blink: counts close/reopen cycles; rate remains unknown until 20 seconds of observation', () => {
  const tracker = new BlinkTracker()
  assert.equal(tracker.update(.1, 0).rate, null)
  let result
  for (let t = 50; t <= 21000; t += 50) {
    result = tracker.update(t % 3000 >= 1000 && t % 3000 <= 1100 ? .9 : .1, t)
    if (t < 20000) assert.equal(result.rate, null)
  }
  assert.equal(result.count, 7)
  assert.equal(result.seconds, 21)
  assert.equal(result.rate, 20)
})

test('blink: no blink or observation time is invented across loss of face or slow samples', () => {
  const tracker = new BlinkTracker()
  tracker.update(.1, 0); tracker.update(.9, 50); tracker.update(null, 100)
  assert.equal(tracker.update(.1, 5000).count, 0)
  assert.equal(tracker.snapshot(5000).seconds, .05)
  tracker.reset()
  for (let t = 0; t <= 21000; t += 50) tracker.update(.1, t)
  assert.equal(tracker.snapshot(21000).rate, 0)
  assert.equal(tracker.update(.1, 23000).rate, null)
  assert.equal(tracker.snapshot(85000).seconds, 0)
  assert.equal(tracker.snapshot(85000).rate, null)
})

test('blink: sustained closure, invalid scores and slow capture do not create a plausible rate', () => {
  const tracker = new BlinkTracker()
  for (let t = 0; t <= 2000; t += 50) tracker.update(.9, t)
  assert.equal(tracker.update(.1, 2050).count, 0)
  tracker.reset()
  for (let t = 0; t <= 30000; t += 200) assert.equal(tracker.update(t % 400 ? .1 : .9, t).rate, null)
  assert.equal(tracker.update(NaN, 31000).fresh, false)
  tracker.reset(); assert.equal(tracker.snapshot(32000).count, 0)
})

test('blink: requires bilateral finite scores and visible, separated eyes', () => {
  const points = Array.from({length: 478}, () => ({x: .5, y: .5}))
  points[33].x = .4; points[263].x = .6
  const categories = [{categoryName:'eyeBlinkLeft',score:.8},{categoryName:'eyeBlinkRight',score:.9}]
  assert.ok(Math.abs(readBlinkScore(points,categories) - .85) < .0001)
  assert.equal(readBlinkScore(undefined,categories),null)
  assert.equal(readBlinkScore(points,categories.slice(0,1)),null)
  points[263].x = 1.1; assert.equal(readBlinkScore(points,categories),null)
  points[263].x = .41; assert.equal(readBlinkScore(points,categories),null)
})

test('audio: configurable strength, repeat bounds, envelopes and cleanup', () => {
  assert.ok(cuePlan(80,2).gain > cuePlan(30,2).gain)
  assert.equal(cuePlan(0,1).gain,0)
  assert.equal(cuePlan(1000,10).count,3)
  const tones = [], gains = []
  const context = {currentTime:10,destination:{},createOscillator:()=>{
    const node={frequency:{setValueAtTime:()=>{}},connect:()=>{},disconnect:()=>{node.cleaned=true},start:time=>node.startAt=time,stop:time=>node.stopAt=time}
    tones.push(node);return node
  },createGain:()=>{const values=[];const node={gain:{setValueAtTime:v=>values.push(v),linearRampToValueAtTime:v=>values.push(v),exponentialRampToValueAtTime:v=>values.push(v)},connect:()=>{},disconnect:()=>{node.cleaned=true},values};gains.push(node);return node}}
  playReminder(context,70,3)
  assert.equal(tones.length,3)
  assert.ok(tones[1].startAt > tones[0].stopAt)
  for (let i=0;i<tones.length;i++) {assert.ok(Math.max(...gains[i].values)<=.6);tones[i].onended();assert.equal(tones[i].cleaned,true);assert.equal(gains[i].cleaned,true)}
})

const require = createRequire(import.meta.url)
function component(path, mocks={}) {
  const source = readFileSync(new URL(path, import.meta.url),'utf8')
  const { descriptor } = parse(source)
  const code = compileScript(descriptor,{id:'test-component',inlineTemplate:true}).content
  const compiled = ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  const exports={}
  vm.runInNewContext(compiled,{exports,require:name=>mocks[name]??require(name),console})
  return exports.default
}
const Illustration=component('../src/components/PostureIllustration.vue')
test('illustration: front and side render different SVG drawings and accessible labels',async()=>{
  const front=await renderToString(createSSRApp(Illustration,{view:'front'}))
  const side=await renderToString(createSSRApp(Illustration,{view:'side'}))
  assert.match(front,/正面舒适坐姿示意/);assert.match(side,/侧面舒适坐姿示意/)
  assert.notEqual(front,side)
  assert.match(await renderToString(createSSRApp(Illustration,{view:'front',bad:true})),/正面低头坐姿示意/)
})
test('camera: mode selector remains present with idle, live and calibrating controls',async()=>{
  for(const phase of ['idle','monitoring','calibrating']) {
    const store={settings:{view:'side',showPreview:true,showSkeleton:true},phase,running:phase!=='idle',busy:false,demo:false,stream:null,landmarks:[],calibrationProgress:0}
    const Camera=component('../src/components/CameraPreview.vue',{'@/stores/monitor':{useMonitorStore:()=>store},'./PostureIllustration.vue':{default:Illustration,__esModule:true}})
    const html=await renderToString(createSSRApp(Camera))
    assert.match(html,/aria-label="监测模式"/)
    if(phase==='calibrating')assert.match(html,/<select[^>]*disabled/)
    else assert.doesNotMatch(html,/<select[^>]*disabled/)
    if(phase==='monitoring') {assert.match(html,/暂停/);assert.match(html,/结束/)}
    if(phase==='idle')assert.match(html,/侧面舒适坐姿示意/)
  }
})


test('legacy sound preferences receive defaults and imported values are bounded', () => {
  function cjs(path, mocks={}) {
    const code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
    const exports={};vm.runInNewContext(code,{exports,require:name=>mocks[name]??require(name)});return exports
  }
  const types=cjs('../src/domain/types.ts')
  const {sanitizeSettings}=cjs('../src/lib/storage.ts',{'@/domain/types':types})
  const old=sanitizeSettings({soundEnabled:true})
  assert.equal(old.soundVolume,70);assert.equal(old.soundRepeats,2);assert.equal(old.soundEnabled,true)
  const invalid=sanitizeSettings({soundVolume:500,soundRepeats:-5})
  assert.equal(invalid.soundVolume,100);assert.equal(invalid.soundRepeats,1)
  assert.equal(sanitizeSettings({soundVolume:NaN}).soundVolume,70)
  assert.equal(Object.hasOwn(sanitizeSettings({funEnabled:false}), 'funEnabled'),false)
})

const { YawnTracker, readYawnSignal } = await sourceModule('../src/domain/yawn.ts')

test('yawn: requires mouth width, usable points and a finite jaw score', () => {
  const lips = []
  lips[61] = { x: .45, y: .45 }; lips[291] = { x: .55, y: .45 }
  lips[13] = { x: .5, y: .42 }; lips[14] = { x: .5, y: .48 }
  const categories = [{ categoryName: 'jawOpen', score: .72 }]
  assert.ok(Math.abs(readYawnSignal(lips, categories, 640, 480).lipRatio - .45) < 1e-10)
  assert.equal(readYawnSignal(lips, [], 640, 480), null)
  lips[291].x = .46
  assert.equal(readYawnSignal(lips, categories, 640, 480), null)
})

test('yawn: rejects short, interrupted and unarmed opening, counts one full cycle and expires it', () => {
  const tracker = new YawnTracker()
  const closed = { jawOpen: .1, lipRatio: .1 }
  const open = { jawOpen: .8, lipRatio: .4 }
  tracker.update(closed, 0)
  tracker.update(open, 100)
  assert.equal(tracker.update(closed, 250), false)
  tracker.update(open, 400)
  tracker.update(null, 800)
  for (const time of [1000, 1200, 1400, 1600, 1800, 2000]) tracker.update(open, time)
  assert.equal(tracker.update(closed, 2100), false)
  for (const time of [2300, 2500, 2700, 2900, 3100, 3300]) tracker.update(open, time)
  assert.equal(tracker.update(closed, 3400), true)
  assert.equal(tracker.update(closed, 3600), false)
  assert.equal(tracker.recentCount(3600), 1)
  assert.equal(tracker.recentCount(303400), 0)
})

const { FatigueTracker } = await sourceModule('../src/domain/fatigue.ts')
const { readBilateralClosure } = await sourceModule('../src/domain/blink.ts')

test('fatigue: bilateral closure uses the lesser eye score so a wink is not strong closure', () => {
  const points = []
  points[33] = { x: .4, y: .5 }; points[263] = { x: .6, y: .5 }
  const categories = [
    { categoryName: 'eyeBlinkLeft', score: .96 },
    { categoryName: 'eyeBlinkRight', score: .2 },
  ]
  assert.equal(readBilateralClosure(points, categories), .2)
})

test('fatigue: requires visible eyes and mouth, combines long closures with yawns, and expires stale evidence', () => {
  const tracker = new FatigueTracker()
  const closeStarts = [54_000, 56_000, 58_000]
  for (let now = 0; now <= 60_000; now += 100) {
    const longClosure = closeStarts.some(start => now >= start && now < start + 800)
    tracker.update(longClosure ? .95 : .15, true, now)
    if (now === 20_000) assert.equal(tracker.snapshot(now, 0).score, null)
  }
  let estimate = tracker.snapshot(60_000, 0)
  assert.equal(estimate.longClosures, 3)
  assert.equal(estimate.closedShare, .04)
  assert.equal(estimate.level, 'moderate')
  estimate = tracker.snapshot(60_000, 3)
  assert.equal(estimate.level, 'high')
  assert.equal(estimate.eyeSeconds, 60)
  assert.equal(estimate.mouthSeconds, 60)
  assert.equal(tracker.snapshot(61_000, 3).score, null)
  tracker.reset()
  assert.equal(tracker.snapshot(61_000, 0).score, null)
})

test('fatigue: short blinks and closure interrupted by occlusion give no long closure evidence', () => {
  const tracker = new FatigueTracker()
  for (let now = 0; now <= 60_500; now += 100) {
    if (now === 56_400) tracker.update(null, true, now)
    else tracker.update(now === 55_000 || now >= 56_000 && now < 56_900 ? .95 : .15, true, now)
  }
  assert.equal(tracker.snapshot(60_500, 0).score, 0)
  assert.equal(tracker.snapshot(60_500, 0).longClosures, 0)
  tracker.update(.1, false, 60_600)
  assert.equal(tracker.snapshot(60_600, 0).score, null)
})
