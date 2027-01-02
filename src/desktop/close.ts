// webview-bun runs the platform event loop on Bun's main thread. A DOM
// beforeunload handler alone cannot veto destruction of the containing window.
import { dlopen, JSCallback, ptr, type Pointer } from "bun:ffi";
import type { Webview } from "webview-bun";
import { lib } from "webview-bun/src/ffi";

const cString = (value: string) => Buffer.from(value + "\0");

/** Keep the callbacks alive until run() has destroyed the native window. */
export function guardClose(view: Webview, token: string): () => void {
  let ready = false;
  let done = false;
  function preventClose() {
    if (!ready || done) return false;
    view.eval('window.dispatchEvent(new Event("studio-close"))');
    return true;
  }

  const handle = view.unsafeWindowHandle;
  if (!handle) throw new Error("Cannot access the studio window.");
  const release = process.platform === "win32" ? windows(handle as Pointer, preventClose)
    : process.platform === "darwin" ? mac(preventClose)
    : gtk(handle as Pointer, preventClose);

  view.bind("studioTitle", (key, title) => {
    if (key === token && typeof title === "string") {
      view.title = title;
      ready = true;
    }
    return null;
  });
  view.bind("studioQuit", (key) => {
    if (key === token && !done) {
      done = true;
      lib.symbols.webview_terminate(view.unsafeHandle);
    }
    return null;
  });
  return release;
}

function gtk(window: Pointer, prevent: () => boolean) {
  const gobject = dlopen("libgobject-2.0.so.0", {
    g_signal_connect_data: { args: ["ptr", "ptr", "ptr", "ptr", "ptr", "u32"], returns: "u64" },
  });
  const callback = new JSCallback(() => Number(prevent()), { args: ["ptr", "ptr"], returns: "i32" });
  if (!gobject.symbols.g_signal_connect_data(window, cString("close-request"), callback.ptr, null, null, 0)) {
    throw new Error("Cannot monitor GTK window close requests.");
  }
  return () => { callback.close(); gobject.close(); };
}

function windows(window: Pointer, prevent: () => boolean) {
  const common = dlopen("comctl32.dll", {
    SetWindowSubclass: { args: ["ptr", "ptr", "u64", "u64"], returns: "i32" },
    DefSubclassProc: { args: ["ptr", "u32", "u64", "i64"], returns: "i64" },
  });
  const WM_CLOSE = 0x0010;
  const callback = new JSCallback((hwnd, message, w, l) => {
    if (message === WM_CLOSE && prevent()) return 0n;
    return common.symbols.DefSubclassProc(hwnd, message, w, l);
  }, { args: ["ptr", "u32", "u64", "i64", "u64", "u64"], returns: "i64" });
  if (!common.symbols.SetWindowSubclass(window, callback.ptr, 1n, 0n)) {
    throw new Error("Cannot monitor Windows close requests.");
  }
  return () => { callback.close(); common.close(); };
}

// The binding owns both delegates. Add the optional veto methods without
// replacing its windowWillClose or application shutdown implementation.
function mac(prevent: () => boolean) {
  const objc = dlopen("/usr/lib/libobjc.A.dylib", {
    objc_getClass: { args: ["ptr"], returns: "ptr" },
    sel_registerName: { args: ["ptr"], returns: "ptr" },
    class_addMethod: { args: ["ptr", "ptr", "ptr", "ptr"], returns: "bool" },
  });
  const { objc_getClass, sel_registerName, class_addMethod } = objc.symbols;
  function veto(name: string, selector: string, encoding: string) {
    const cls = objc_getClass(cString(name));
    const method = sel_registerName(cString(selector));
    const callback = new JSCallback(() => Number(!prevent()), {
      args: ["ptr", "ptr", "ptr"], returns: "i32",
    });
    if (!cls || !class_addMethod(cls, method, callback.ptr, ptr(cString(encoding)))) {
      throw new Error("Cannot monitor " + selector);
    }
    return callback;
  }
  const close = veto("WebviewNSWindowDelegate", "windowShouldClose:", process.arch === "arm64" ? "B@:@" : "c@:@");
  const quit = veto("WebviewAppDelegate", "applicationShouldTerminate:", "Q@:@");
  // Objective-C retains the method pointers for the lifetime of this process.
  return () => { void close; void quit; };
}
