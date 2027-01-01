<template>
  <a-config-provider :theme="siteTheme">
    <router-view />
  </a-config-provider>
</template>

<script setup lang="ts">
import { siteTheme } from '@/constants/theme'
import './assets/main.css'
</script>

<style scoped></style>
