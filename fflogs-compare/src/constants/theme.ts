// The site's theme: Ant's dark one, and the colours from it that are needed outside Ant's components
import { theme } from 'ant-design-vue'

export const siteTheme = { algorithm: theme.darkAlgorithm }

const token = theme.darkAlgorithm(theme.defaultSeed)

// What an <a-card> looks like. Ant doesn't put its colours in CSS, so main.css gets them from here for its card-surface class.
export const cardBackground = token.colorBgContainer
export const cardBorder = token.colorBorderSecondary

export function applyTheme() {
  const { style } = document.documentElement
  style.setProperty('--card-background', cardBackground)
  style.setProperty('--card-border', cardBorder)
}
