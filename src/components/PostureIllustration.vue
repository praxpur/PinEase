<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{ bad?: boolean; compact?: boolean; view?: 'front' | 'side' }>(), { bad: false, compact: false, view: 'side' })

type Point = [number, number]

// 与应用实际识别的关键点一致：鼻、双耳、双肩（正面）；耳、肩（侧面）。
// 坐标已按人物在“偏离”状态下的位移预先算好，示意图与叠加的关键点保持对齐。
const front = computed<{ nose: Point; earL: Point; earR: Point; shL: Point; shR: Point }>(() => props.bad
  ? { nose: [262, 163], earL: [230, 149], earR: [296, 156], shL: [196, 205], shR: [324, 205] }
  : { nose: [260, 143], earL: [227, 132], earR: [293, 132], shL: [196, 214], shR: [324, 214] })
const side = computed<{ ear: Point; sh: Point }>(() => props.bad
  ? { ear: [229, 108], sh: [209, 141] }
  : { ear: [196, 88], sh: [196, 140] })

const tone = computed(() => props.bad ? 'var(--illustration-warn, #d38f4e)' : 'var(--illustration-ok, #6f9f5a)')
const frontLine = computed(() => `M${front.value.earL.join(' ')}L${front.value.shL.join(' ')}L${front.value.shR.join(' ')}L${front.value.earR.join(' ')}`)
const frontDots = computed(() => Object.values(front.value))
const sideLine = computed(() => `M${side.value.ear.join(' ')}L${side.value.sh.join(' ')}`)
const sideDots = computed(() => Object.values(side.value))
</script>

<template>
  <svg viewBox="0 0 520 360" fill="none" class="posture-illustration" role="img" :aria-label="(view === 'front' ? '正面' : '侧面') + (bad ? '低头坐姿示意' : '舒适坐姿示意')">
    <!-- 柔和的背景光晕：让人物从画面底色中浮出来 -->
    <circle v-if="view === 'front'" cx="260" cy="178" r="132" fill="var(--illustration-halo, #e5e7d8)" />
    <circle v-else cx="240" cy="178" r="138" fill="var(--illustration-halo, #e5e7d8)" />

    <!-- 取景角标：提示“画面里需要出现什么” -->
    <path v-if="view === 'front'" d="M112 58V34H136M384 34H408V58M112 302V326H136M384 326H408V302" stroke="var(--illustration-line, #899688)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity=".55" />
    <path v-else d="M64 58V34H88M432 34H456V58M64 302V326H88M432 326H456V302" stroke="var(--illustration-line, #899688)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity=".55" />

    <!-- ============ 正面：摄像头视角下的头部与双肩 ============ -->
    <g v-if="view === 'front'">
      <g :key="'front-' + bad" class="illustration-person">
        <!-- 颈部 -->
        <path d="M247 130H273V202Q273 212 260 214Q247 212 247 202Z" fill="var(--illustration-skin-shade, #c9a584)" />
        <!-- 上身：降低时整体上耸，形成含胸缩颈 -->
        <g :transform="bad ? 'translate(0 -9)' : undefined">
          <path d="M176 300L178 242Q180 214 208 208L246 198Q260 207 274 198L312 208Q340 214 342 242L344 300Z" fill="var(--illustration-top, #56755c)" />
          <path d="M204 236L202 296M316 236L318 296" stroke="var(--illustration-top-light, #6e8b72)" stroke-width="2.5" stroke-linecap="round" opacity=".7" />
          <path d="M246 198Q260 207 274 198" stroke="var(--illustration-top-light, #6e8b72)" stroke-width="3" stroke-linecap="round" />
        </g>
        <!-- 头部：低头时下沉并轻微歪斜 -->
        <g :transform="bad ? 'translate(0 30) rotate(6 260 150)' : 'translate(0 10)'">
          <ellipse cx="227" cy="122" rx="5.5" ry="9" fill="var(--illustration-skin-shade, #c9a584)" />
          <ellipse cx="293" cy="122" rx="5.5" ry="9" fill="var(--illustration-skin-shade, #c9a584)" />
          <ellipse cx="260" cy="120" rx="33" ry="40" fill="var(--illustration-skin, #dcbfa4)" />
          <path v-if="!bad" d="M227 112C224 82 242 74 260 74C280 74 296 82 293 112C286 98 276 92 262 92C246 92 234 98 227 112Z" fill="var(--illustration-hair, #44503f)" />
          <path v-else d="M226 118C220 80 242 72 260 72C282 72 300 80 294 118C288 108 278 104 262 104C246 104 234 108 226 118Z" fill="var(--illustration-hair, #44503f)" />
          <path v-if="!bad" d="M242 123Q247 119 252 123M268 123Q273 119 278 123M252 142Q260 147 268 142" stroke="var(--illustration-hair, #44503f)" stroke-width="2" stroke-linecap="round" />
          <path v-else d="M242 128Q247 132 252 128M268 128Q273 132 278 128M254 145H266" stroke="var(--illustration-hair, #44503f)" stroke-width="2" stroke-linecap="round" />
        </g>
      </g>
      <!-- 桌沿 -->
      <rect x="116" y="286" width="288" height="14" rx="7" fill="var(--illustration-line, #899688)" />
      <rect x="142" y="300" width="236" height="26" fill="var(--illustration-line, #899688)" opacity=".22" />
      <!-- 关键点叠加：与摄像头预览里的骨架一致 -->
      <g :key="'front-overlay-' + bad" class="illustration-overlay">
        <path d="M260 48V284" stroke="var(--illustration-line, #899688)" stroke-width="1.5" stroke-dasharray="3 7" stroke-linecap="round" opacity=".5" />
        <path :d="frontLine" :stroke="tone" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity=".9" />
        <circle v-for="(p, i) in frontDots" :key="i" :cx="p[0]" :cy="p[1]" r="5" :fill="tone" stroke="var(--illustration-halo, #e5e7d8)" stroke-width="2.5" />
      </g>
    </g>

    <!-- ============ 侧面：耳与肩应落在同一条铅垂线上 ============ -->
    <g v-else>
      <ellipse cx="240" cy="313" rx="168" ry="5" fill="var(--illustration-floor, #d5d6ca)" opacity=".6" />
      <path d="M72 312H448" stroke="var(--illustration-line, #899688)" stroke-width="2" stroke-linecap="round" opacity=".5" />
      <!-- 椅子 -->
      <path d="M164 240L156 128" stroke="var(--illustration-line, #899688)" stroke-width="12" stroke-linecap="round" opacity=".85" />
      <rect x="150" y="236" width="96" height="11" rx="5.5" fill="var(--illustration-line, #899688)" />
      <rect x="194" y="247" width="5" height="50" fill="var(--illustration-line, #899688)" />
      <path d="M158 298H236" stroke="var(--illustration-line, #899688)" stroke-width="5" stroke-linecap="round" />
      <circle cx="164" cy="304" r="4" fill="var(--illustration-line, #899688)" />
      <circle cx="230" cy="304" r="4" fill="var(--illustration-line, #899688)" />
      <!-- 桌子、键盘与显示器（显示器上沿与视线齐平） -->
      <rect x="262" y="196" width="196" height="8" rx="4" fill="var(--illustration-line, #899688)" />
      <path d="M340 204V312M446 204V312" stroke="var(--illustration-line, #899688)" stroke-width="5" stroke-linecap="round" />
      <rect x="262" y="190" width="58" height="6" rx="3" fill="var(--illustration-line, #899688)" opacity=".5" />
      <rect x="366" y="152" width="8" height="40" fill="var(--illustration-line, #899688)" />
      <rect x="350" y="192" width="40" height="4" rx="2" fill="var(--illustration-line, #899688)" />
      <rect x="364" y="76" width="12" height="76" rx="5" fill="var(--illustration-screen, #cfd3c3)" stroke="var(--illustration-line, #899688)" stroke-width="2.5" />

      <g :key="'side-' + bad" class="illustration-person">
        <!-- 颈部与头部 -->
        <path v-if="!bad" d="M188 108H212V142H188Z" fill="var(--illustration-skin-shade, #c9a584)" />
        <path v-else d="M204 142L230 116" stroke="var(--illustration-skin-shade, #c9a584)" stroke-width="22" stroke-linecap="round" />
        <g :transform="bad ? 'translate(30 20) rotate(14 196 100)' : undefined">
          <path d="M174 84C174 60 190 50 206 50C224 50 232 66 231 82L238 94C239 97 236 99 233 99L231 99L231 106C231 116 223 121 212 121L200 121C184 121 174 104 174 84Z" fill="var(--illustration-skin, #dcbfa4)" />
          <path d="M172 88C168 58 188 44 208 47C224 49 232 60 231 72C214 64 196 66 186 78C182 84 181 92 182 100C176 98 173 94 172 88Z" fill="var(--illustration-hair, #44503f)" />
          <ellipse cx="196" cy="88" rx="5.5" ry="8.5" fill="var(--illustration-skin-shade, #c9a584)" />
          <circle cx="222" cy="86" r="2.2" fill="var(--illustration-hair, #44503f)" />
        </g>
        <!-- 躯干：偏离时以髋为轴前倾 -->
        <g :transform="bad ? 'rotate(9 196 222)' : undefined">
          <path d="M184 134Q168 140 168 168L170 226L222 226L224 186Q226 150 214 138Q202 130 184 134Z" fill="var(--illustration-top, #56755c)" />
        </g>
        <!-- 腿 -->
        <path d="M196 222H282" stroke="var(--illustration-pants, #6b7568)" stroke-width="26" stroke-linecap="round" />
        <path d="M282 222L286 296" stroke="var(--illustration-pants, #6b7568)" stroke-width="20" stroke-linecap="round" />
        <rect x="272" y="298" width="52" height="14" rx="7" fill="var(--illustration-shoe, #3c4b40)" />
        <!-- 手臂与手 -->
        <path :d="bad ? 'M208 152L210 190L254 192' : 'M197 148L201 190L254 192'" stroke="var(--illustration-top-light, #6e8b72)" stroke-width="15" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M254 192H270" stroke="var(--illustration-skin, #dcbfa4)" stroke-width="10" stroke-linecap="round" />
      </g>

      <!-- 视线与关键点叠加 -->
      <g :key="'side-overlay-' + bad" class="illustration-overlay">
        <path d="M196 44V200" stroke="var(--illustration-line, #899688)" stroke-width="1.5" stroke-dasharray="3 7" stroke-linecap="round" opacity=".55" />
        <path :d="bad ? 'M256 113L360 138' : 'M226 87H360'" :stroke="tone" stroke-width="1.8" stroke-dasharray="2 6" stroke-linecap="round" opacity=".8" />
        <path :d="sideLine" :stroke="tone" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity=".9" />
        <circle v-for="(p, i) in sideDots" :key="i" :cx="p[0]" :cy="p[1]" r="5" :fill="tone" stroke="var(--illustration-halo, #e5e7d8)" stroke-width="2.5" />
      </g>
    </g>
  </svg>
</template>
