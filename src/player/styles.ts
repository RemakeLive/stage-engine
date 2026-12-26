import type { StageBundle } from '../core/types.ts'

const base = `:host{all:initial;position:absolute;display:block;pointer-events:inherit}
*,::before,::after{box-sizing:border-box}
.stage-root{display:grid;width:100%;height:100%;font:16px/1.35 system-ui,sans-serif;color:#fff}`

function sheet(css: string) {
  const result = new CSSStyleSheet()
  result.replaceSync(css)
  return result
}

/** Style sheets shared by every instance of a component. */
export function createStyles(bundle: StageBundle, nonce?: string) {
  const common = [sheet(base), sheet(bundle.document.styles ?? '')]
  const components = new Map(Object.entries(bundle.components).map(([id, { css }]) => [id, sheet(css)]))
  // Fonts and registered properties only take effect at the document level.
  const global = [common[1]!, ...components.values()].flatMap(({ cssRules }) => [...cssRules]
    .filter(rule => rule instanceof CSSFontFaceRule || rule instanceof CSSPropertyRule).map(rule => rule.cssText))
  const element = document.createElement('style')
  if (nonce) element.nonce = nonce
  element.textContent = [...new Set(global)].join('\n')
  document.head.append(element)
  return {
    of: (component: string) => [...common, components.get(component)!],
    dispose: () => element.remove(),
  }
}
