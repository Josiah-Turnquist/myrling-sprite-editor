// Runs the page's tests in WebKit, the engine the Mac app runs it in. `make test`.
//
// Every test gets a page of its own with a store of its own, so nothing one test keeps can
// reach the next, and none of it goes near the sprites Myrling itself is keeping. A test
// written as several steps has the page loaded again between them, on the same store:
// that is how "it comes back next time" is checked.
//
//   myrling-test index.html tests              every tests/*.test.js
//   myrling-test index.html tests save         only tests with "save" in the name
//   myrling-test index.html dist/build/game    another folder of them; the harness is
//                                              always the one in tests/, beside the page
import AppKit
import WebKit

let args = CommandLine.arguments
guard args.count >= 3 else { print("usage: myrling-test index.html tests [words]"); exit(2) }
let page = URL(fileURLWithPath: args[1]).absoluteURL
let folder = URL(fileURLWithPath: args[2], isDirectory: true)
let harness = URL(fileURLWithPath: "tests/harness.js")
let only = args.count > 3 ? args[3].lowercased() : ""

func read(_ url: URL) -> String {
  guard let text = try? String(contentsOf: url, encoding: .utf8) else { print("cannot read \(url.path)"); exit(2) }
  return text
}
let names = ((try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []).filter { $0.hasSuffix(".test.js") }.sorted()
// each file in braces of its own, so two of them can use the same name for something
let scripts = [read(harness)] + names.map { "{\n" + read(folder.appendingPathComponent($0)) + "\n}" }

// what the page throws while nobody is looking is a failure too
let watch = """
window.__errors = [];
window.addEventListener('error', function (e) { window.__errors.push(String(e.message) + ' (line ' + e.lineno + ')'); });
window.addEventListener('unhandledrejection', function (e) { window.__errors.push('unhandled: ' + (e.reason && e.reason.message || e.reason)); });
"""

@MainActor final class Runner: NSObject, WKNavigationDelegate {
  private var window: NSWindow!
  private var web: WKWebView!
  private var loaded: CheckedContinuation<Void, Error>?

  private func open(_ store: WKWebsiteDataStore) async throws {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = store
    // nobody is looking at this window, and WebKit slows a page nobody looks at to a tick a second
    if #available(macOS 14.0, *) { config.preferences.inactiveSchedulingPolicy = .none }
    for key in ["hiddenPageDOMTimerThrottlingEnabled", "pageVisibilityBasedProcessSuppressionEnabled"]
    where config.preferences.responds(to: NSSelectorFromString("_" + key)) { config.preferences.setValue(false, forKey: key) }
    config.userContentController.addUserScript(WKUserScript(source: watch, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    web?.navigationDelegate = nil
    web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1240, height: 800), configuration: config)
    web.navigationDelegate = self
    // the same again for being covered up: private to WebKit, and this tool is never shipped
    let covered = NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")
    if web.responds(to: covered) {
      typealias Set = @convention(c) (AnyObject, Selector, Bool) -> Void
      unsafeBitCast(web.method(for: covered), to: Set.self)(web, covered, false)
    }
    window.contentView = web
    try await load()
  }
  private func load(again: Bool = false) async throws {
    try await withCheckedThrowingContinuation { (c: CheckedContinuation<Void, Error>) in
      loaded = c
      if again { web.reload() } else { web.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent()) }
    }
    for s in scripts { _ = try await web.evaluateJavaScript(s + "\n;true") }
  }
  func webView(_ w: WKWebView, didFinish n: WKNavigation!) { loaded?.resume(); loaded = nil }
  func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: Error) { loaded?.resume(throwing: e); loaded = nil }
  func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { loaded?.resume(throwing: e); loaded = nil }

  // JSON both ways, so what one step hands the next is only ever plain data
  private func call(_ body: String, _ a: [String: Any]) async throws -> String {
    (try await web.callAsyncJavaScript(body, arguments: a, in: nil, contentWorld: .page)) as? String ?? "null"
  }

  func run() async -> Int32 {
    // far off the screen and never in front: the tests must not take the keyboard
    window = NSWindow(contentRect: NSRect(x: -4000, y: -4000, width: 1240, height: 800), styleMask: [.borderless], backing: .buffered, defer: false)
    window.orderBack(nil)
    struct Test: Decodable { let name: String; let steps: Int }
    var tests: [Test] = []
    do {
      try await open(.nonPersistent())
      tests = try JSONDecoder().decode([Test].self, from: Data(try await call("return JSON.stringify(T.list())", [:]).utf8))
    } catch { print("the page would not load: \(error)"); return 2 }

    var failed = 0, ran = 0
    let began = Date()
    for (i, t) in tests.enumerated() where only.isEmpty || t.name.lowercased().contains(only) {
      ran += 1
      do {
        var carry = "null"
        // $MYRLING_TEST_STORE names a store on disk instead, for what has to outlast the process
        var store = WKWebsiteDataStore.nonPersistent()
        if #available(macOS 14.0, *), let id = ProcessInfo.processInfo.environment["MYRLING_TEST_STORE"].flatMap(UUID.init) { store = WKWebsiteDataStore(forIdentifier: id) }
        for step in 0..<t.steps {
          if step == 0 { try await open(store) } else { try await load(again: true) }
          carry = try await call("return await T.run(i, step, carry)", ["i": i, "step": step, "carry": carry])
        }
        print("  ok    " + t.name)
      } catch {
        failed += 1
        let why = (error as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String ?? "\(error)"
        print("  FAIL  " + t.name + "\n          " + why.replacingOccurrences(of: "\n", with: "\n          "))
      }
    }
    print(String(format: "\n%d tests, %d failed, %.1f s", ran, failed, Date().timeIntervalSince(began)))
    if ran == 0 { print("nothing was run"); return 2 }
    return failed == 0 ? 0 : 1
  }
}

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
// a page that hangs must fail the run, not hold it for ever
DispatchQueue.main.asyncAfter(deadline: .now() + 300) { print("the tests took over five minutes; stopped"); exit(1) }
Task { @MainActor in exit(await Runner().run()) }
app.run()
