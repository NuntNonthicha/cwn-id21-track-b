// Test-only resolve hook: lets Node's type stripping load the app's extensionless relative imports
// ('./g5', '../lib/rules') by trying `.ts` and `/index.ts`. Next.js resolves these itself at build time.
import { register } from 'node:module';

if (!globalThis.__b06ResolveRegistered) {
  globalThis.__b06ResolveRegistered = true;
  register(new URL(import.meta.url));
}

export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (err) {
    const relative = specifier.startsWith('./') || specifier.startsWith('../');
    if (!relative || err?.code !== 'ERR_MODULE_NOT_FOUND' || /\.[cm]?[jt]s$/.test(specifier)) throw err;
    for (const suffix of ['.ts', '/index.ts']) {
      try {
        return await next(specifier + suffix, context);
      } catch {}
    }
    throw err;
  }
}
