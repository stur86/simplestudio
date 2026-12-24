// Gives the tests a browser-like page, and can put it away for a time.
import { GlobalRegistrator } from "@happy-dom/global-registrator";

type Globals = Map<PropertyKey, PropertyDescriptor>;

/** Read all global properties. */
function readGlobals(): Globals {
  return new Map(
    Reflect.ownKeys(globalThis).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)!]),
  );
}

const withoutPage = readGlobals();
GlobalRegistrator.register();
const pageKeys = [...readGlobals()]
  .filter(([key, { value, get }]) => {
    const before = withoutPage.get(key);
    return !before || before.value !== value || before.get !== get;
  })
  .map(([key]) => key);

/**
 * Put the page away, so that the global functions are those of Bun. Call the result to put the
 * same page back. A new page would not do: React and the testing library keep the first one, and
 * all test files of one run share them.
 */
export function hidePage(): () => void {
  const page = readGlobals();
  for (const key of pageKeys) {
    const before = withoutPage.get(key);
    if (before) Object.defineProperty(globalThis, key, before);
    else Reflect.deleteProperty(globalThis, key);
  }
  return () => {
    for (const key of pageKeys) {
      const descriptor = page.get(key);
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    }
  };
}
