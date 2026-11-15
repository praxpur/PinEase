<script setup lang="ts">
import { computed } from 'vue'
const props = withDefaults(defineProps<{ value: number | null; grade?: string | null; label?: string }>(), { grade: null, label: '健康评分' })
const radius = 52
const circumference = 2 * Math.PI * radius
const progress = computed(() => props.value === null ? 0 : Math.max(0, Math.min(100, props.value)))
const tone = computed(() => props.value === null ? 'empty' : props.value >= 85 ? 'good' : props.value >= 70 ? 'steady' : 'warn')
</script>

<template>
  <div class="score-ring" :class="'tone-' + tone" role="img" :aria-label="label + '：' + (value === null ? '暂无数据' : value + ' 分' + (grade ? '，' + grade : ''))">
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <circle class="ring-track" cx="60" cy="60" :r="radius" />
      <circle class="ring-bar" cx="60" cy="60" :r="radius" :stroke-dasharray="`${(progress / 100) * circumference} ${circumference}`" />
    </svg>
    <div class="score-ring-center">
      <strong>{{ value === null ? '—' : value }}</strong>
      <span>{{ value === null ? label : grade || label }}</span>
    </div>
  </div>
</template>
