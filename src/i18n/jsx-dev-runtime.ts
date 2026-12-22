/** Versão usada pelo `npm run dev`. */
import { Fragment, jsx, jsxs, type JSX } from './jsx-runtime'

export { Fragment }
export type { JSX }
export const jsxDEV = (type: Parameters<typeof jsx>[0], props: unknown, key: Parameters<typeof jsx>[2], many: boolean) => (many ? jsxs : jsx)(type, props, key)
