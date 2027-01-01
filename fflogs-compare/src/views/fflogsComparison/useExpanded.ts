// Which cards of a list are expanded, at first those with the given keys. A click anywhere on a card toggles it, except on a link or button in it.
import { ref } from 'vue'

export function useExpanded(initial: string[] = []) {
  const expanded = ref(new Set(initial))
  const isExpanded = (key: string) => expanded.value.has(key)
  function toggle(key: string) {
    if (!expanded.value.delete(key)) expanded.value.add(key)
  }
  function toggleByClick(event: MouseEvent, key: string) {
    if (!(event.target as Element).closest('a, button')) toggle(key)
  }
  return { isExpanded, toggle, toggleByClick }
}
