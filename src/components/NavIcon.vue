<script setup lang="ts">
// 导航图标：描边为默认状态，选中时填充为实心（Material 3 的 filled 图标行为）
defineProps<{ name: 'monitor' | 'history' | 'settings' }>()
</script>

<template>
  <svg class="nav-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <template v-if="name === 'monitor'">
      <rect class="fillable" x="3" y="3.5" width="18" height="13.5" rx="4" />
      <path class="knockout" d="M6.5 10.2h2.6l1.4-2.8 2.4 5.4 1.5-2.6h3.1" />
      <path d="M12 17v3.5M8.5 20.5h7" />
    </template>
    <template v-else-if="name === 'history'">
      <rect class="fillable" x="3.8" y="12" width="4.4" height="8" rx="1.6" />
      <rect class="fillable" x="9.8" y="4" width="4.4" height="16" rx="1.6" />
      <rect class="fillable" x="15.8" y="8.5" width="4.4" height="11.5" rx="1.6" />
    </template>
    <template v-else>
      <path d="M3.5 7h8.4M18.1 7h2.4M3.5 17h2.4M12.1 17h8.4" />
      <circle class="fillable" cx="15" cy="7" r="3" />
      <circle class="fillable" cx="9" cy="17" r="3" />
    </template>
  </svg>
</template>
