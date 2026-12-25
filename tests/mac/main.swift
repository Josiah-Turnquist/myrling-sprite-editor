// Tests of the Mac app's own code: everything in mac/ but the window. `make test-mac`.
//
// The web view, the server, the signatures and the swapped app are all real; only the
// places are not. Nothing here touches Myrling's own folder, key, links or settings.
import Cocoa
import WebKit
import CryptoKit

struct Failed: Error { let why: String }
func expect(_ ok: Bool, _ why: @autoclosure () -> String) throws { if !ok { throw Failed(why: why()) } }
func same<T: Equatable>(_ got: T, _ want: T, _ what: String = "") throws { try expect(got == want, "\(what) expected \(want), got \(got)") }

let fm = FileManager.default
// resolved, as the panels and drops hand files over: /var is a link on a Mac
let room = URL(fileURLWithPath: NSTemporaryDirectory()).resolvingSymlinksInPath().appendingPathComponent("myrling-test-" + UUID().uuidString)
func folder(_ name: String) throws -> URL {
  let url = room.appendingPathComponent(name + "-" + UUID().uuidString.prefix(6), isDirectory: true)
  try fm.createDirectory(at: url, withIntermediateDirectories: true)
  return url
}
func run(_ tool: String, _ args: [String]) throws {
  let p = Process()
  p.executableURL = URL(fileURLWithPath: tool); p.arguments = args
  p.standardOutput = FileHandle.nullDevice; p.standardError = FileHandle.nullDevice
  try p.run(); p.waitUntilExit()
  try expect(p.terminationStatus == 0, "\(tool) \(args.joined(separator: " ")) failed")
}

// ---------- a server ----------
// Serves a folder, and sends /away/... to another host, which must not be followed.
final class Server {
  let root: URL, port: Int
  private let process = Process()
  init(_ root: URL) throws {
    self.root = root
    let out = Pipe()
    process.executableURL = URL(fileURLWithPath: "/usr/bin/env")
    process.arguments = ["python3", "-c", """
      import http.server, socketserver, sys, functools
      # the usual one looks its own name up as it starts, which can take half a minute
      class S(http.server.ThreadingHTTPServer):
          def server_bind(self):
              socketserver.TCPServer.server_bind(self); self.server_name, self.server_port = self.server_address
      class H(http.server.SimpleHTTPRequestHandler):
          def log_message(self, *a): pass
          def do_GET(self):
              if self.path.startswith('/away/'):
                  self.send_response(302); self.send_header('Location', 'http://localhost:%d/%s' % (self.server.server_port, self.path[6:])); self.end_headers()
              else: super().do_GET()
      s = S(('127.0.0.1', 0), functools.partial(H, directory=sys.argv[1]))
      print(s.server_port, flush=True); s.serve_forever()
      """, root.path]
    process.standardOutput = out
    try process.run()
    guard let n = Int(String(decoding: out.fileHandleForReading.availableData, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)) else { throw Failed(why: "no server") }
    port = n
  }
  func url(_ path: String) -> URL { URL(string: "http://127.0.0.1:\(port)/" + path)! }
  deinit { process.terminate() }
}

// ---------- a published page ----------
let key = Curve25519.Signing.PrivateKey(), spare = Curve25519.Signing.PrivateKey(), stranger = Curve25519.Signing.PrivateKey()
func pub(_ k: Curve25519.Signing.PrivateKey) -> String { k.publicKey.rawRepresentation.base64EncodedString() }
func page(_ version: String, _ words: String = "") -> Data { Data("<html><head><meta name=\"myrling-version\" content=\"\(version)\"></head>\(words)</html>".utf8) }
func hex(_ d: Data) -> String { SHA256.hash(data: d).map { String(format: "%02x", $0) }.joined() }
struct Published {
  var version = "2026.2.1", body = page("2026.2.1"), by = key, at = "editor.html"
  var sha: String?, signedAs: String?, app: [String: Any]?
}
@MainActor func check(_ p: Published, cached: String = "2026.1.1", keys: [String]? = nil, mine: String = "1.0") async throws -> (news: PageNews, app: AppNews?, store: PageStore) {
  let server = try Server(try folder("site")), sha = p.sha ?? hex(p.body)
  try p.body.write(to: server.root.appendingPathComponent("editor.html"))
  let signature = try p.by.signature(for: Data("myrling-page\n\(p.signedAs ?? p.version)\n\(sha)".utf8)).base64EncodedString()
  var all: [String: Any] = ["page": ["version": p.version, "url": p.at.contains("://") ? p.at : server.url(p.at).absoluteString, "sha256": sha, "signature": signature]]
  all["app"] = p.app
  try JSONSerialization.data(withJSONObject: all).write(to: server.root.appendingPathComponent("update.json"))
  let store = PageStore(folder: try folder("page"), bundled: nil)
  try store.replace(with: page(cached))
  let updater = Updater(store: store, source: UpdateSource(manifest: server.url("update.json")), keys: keys ?? [pub(key), pub(spare)], mine: mine)
  let (news, app) = await withCheckedContinuation { c in updater.check { c.resume(returning: ($0, $1)) } }
  return (news, app, store)
}
func refused(_ r: (news: PageNews, app: AppNews?, store: PageStore), _ why: String) throws {
  guard case .failed(let said) = r.news else { throw Failed(why: "it was taken: \(r.news)") }
  try expect(said.contains(why), "refused, but for: " + said)
  try same(r.store.version, "2026.1.1", "the page in hand")
}

// ---------- a page with the bridge ----------
// settings that are never written down
final class Settings: UserDefaults {
  private var kept: [String: Any] = [:]
  override func string(forKey k: String) -> String? { kept[k] as? String }
  override func set(_ v: Any?, forKey k: String) { kept[k] = v }
}
// The bridge as the app sets it up: a web view on a file: page with bridge.js in it.
@MainActor final class Page: NSObject, WKNavigationDelegate {
  let bridge: BridgeHandler, web: WKWebView, at: URL
  private var loaded: CheckedContinuation<Void, Never>?
  init(links: URL, key: KeychainKey = KeychainKey(service: "myrling-test-unused"), body: String = "", html: Data? = nil) async throws {
    bridge = BridgeHandler(folder: links, key: key, defaults: Settings())
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.userContentController.addUserScript(WKUserScript(source: try String(contentsOfFile: ProcessInfo.processInfo.environment["BRIDGE"] ?? "mac/bridge.js", encoding: .utf8), injectionTime: .atDocumentStart, forMainFrameOnly: true))
    config.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "eldermyr")
    web = WKWebView(frame: NSRect(x: 0, y: 0, width: 100, height: 100), configuration: config)
    at = try folder("web").appendingPathComponent("index.html")
    super.init()
    try (html ?? Data(("<!DOCTYPE html><body>" + body).utf8)).write(to: at)
    web.navigationDelegate = self
    await withCheckedContinuation { c in loaded = c; web.loadFileURL(at, allowingReadAccessTo: at.deletingLastPathComponent()) }
  }
  func webView(_ w: WKWebView, didFinish n: WKNavigation!) { loaded?.resume(); loaded = nil }
  // what the script answers, or "no: " and why it was refused
  func js(_ script: String, _ args: [String: Any] = [:]) async throws -> String {
    let body = "const ask = (op, more) => webkit.messageHandlers.eldermyr.postMessage(Object.assign({ op }, more)); try { return String(await (async () => { \(script) })()); } catch (e) { return 'no: ' + (e.message || e); }"
    return (try await web.callAsyncJavaScript(body, arguments: args, in: nil, contentWorld: .page)) as? String ?? "nothing"
  }
  func drop(_ urls: [URL]) { bridge.noteDrop(urls) }
}
let b64 = Data("new".utf8).base64EncodedString()
func holds(_ url: URL) -> String { (try? String(contentsOf: url, encoding: .utf8)) ?? "nothing" }
func write(_ words: String, _ url: URL) throws -> URL { try fm.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true); try Data(words.utf8).write(to: url); return url }

// ---------- an app to install ----------
let need = "identifier \"com.myrling.editor\""   // what any copy signed here can meet
func makeApp(_ version: String, in dir: URL, id: String = "com.myrling.editor") throws -> URL {
  let app = dir.appendingPathComponent("Myrling.app"), inside = app.appendingPathComponent("Contents")
  try fm.createDirectory(at: inside.appendingPathComponent("MacOS"), withIntermediateDirectories: true)
  try fm.copyItem(atPath: "/usr/bin/true", toPath: inside.appendingPathComponent("MacOS/Myrling").path)
  let plist: NSDictionary = ["CFBundleIdentifier": id, "CFBundleExecutable": "Myrling", "CFBundlePackageType": "APPL", "CFBundleShortVersionString": version]
  try plist.write(to: inside.appendingPathComponent("Info.plist"))
  try run("/usr/bin/codesign", ["--force", "--sign", "-", app.path])
  return app
}
func appVersion(_ app: URL) -> String { NSDictionary(contentsOf: app.appendingPathComponent("Contents/Info.plist"))?["CFBundleShortVersionString"] as? String ?? "nothing" }
@MainActor func install(_ version: String, _ fresh: URL?, over old: URL, need: String = need, from path: String = "app.zip") async throws -> Result<URL, AppInstaller.Trouble> {
  let server = try Server(try folder("releases")), zip = server.root.appendingPathComponent("app.zip")
  if let fresh = fresh { try run("/usr/bin/ditto", ["-c", "-k", "--keepParent", fresh.path, zip.path]) } else { try Data("not a zip".utf8).write(to: zip) }
  return await withCheckedContinuation { c in AppInstaller(need: need).install(version, at: old, from: server.url(path)) { c.resume(returning: $0) } }
}
func stays(_ r: Result<URL, AppInstaller.Trouble>, _ old: URL, _ why: String) throws {
  guard case .failure(let t) = r else { throw Failed(why: "it was installed") }
  try expect(t.why.contains(why), "refused, but for: " + t.why)
  try same(appVersion(old), "1.0", "the old app")
}

@MainActor let tests: [(String, @MainActor () async throws -> Void)] = [
  ("versions are compared as numbers", {
    for (a, b, newer) in [("2026.9.22.10", "2026.9.22.9", true), ("1.2", "1.2.0", false), ("1.10", "1.9", true), ("1.2", "1.2", false), ("1", "2", false), ("2026..1", "2026.0.1", false)] {
      try same(versionIsNewer(a, than: b), newer, "\(a) over \(b)")
    }
  }),
  ("the page this builds says its version where every app looks for it", {
    let html = try String(contentsOfFile: "index.html", encoding: .utf8)
    try expect(pageVersion(inHTML: html)?.hasPrefix("20") == true, "no version in index.html")
    try expect(pageVersion(inHTML: "<html>nothing</html>") == nil, "a version out of nowhere")
  }),
  ("a new page signed by us is taken", {
    let r = try await check(Published())
    guard case .updated("2026.2.1") = r.news else { throw Failed(why: "\(r.news)") }
    try same(r.store.version, "2026.2.1"); try expect(try Data(contentsOf: r.store.file) == page("2026.2.1"), "not the same bytes")
  }),
  ("a page signed with the spare key is taken too", {
    let r = try await check(Published(by: spare)); guard case .updated = r.news else { throw Failed(why: "\(r.news)") }
    try same(Set(Updater.ours).count, 2, "keys in the app")
  }),
  ("a page signed by anybody else is refused", { try refused(try await check(Published(by: stranger)), "signature did not check out") }),
  ("a page changed on the way is refused", {
    try refused(try await check(Published(body: page("2026.2.1", "changed"), sha: hex(page("2026.2.1")))), "did not match the sha256")
  }),
  ("an old signed page cannot be passed off as a new one", {
    try refused(try await check(Published(body: page("2025.1.1"), signedAs: "2025.1.1")), "signature did not check out")
    try refused(try await check(Published(body: page("2025.1.1"))), "calls itself a different version")
  }),
  ("an older or equal page is left alone", {
    for v in ["2026.1.1", "2025.12.31"] { let r = try await check(Published(version: v, body: page(v))); guard case .current = r.news else { throw Failed(why: "\(r.news)") } }
  }),
  ("a page on another host is refused, named or sent there", {
    try refused(try await check(Published(at: "http://localhost:1/editor.html")), "is not on")
    try refused(try await check(Published(at: "away/editor.html")), "302")
  }),
  ("a broken key in the app refuses everything", { try refused(try await check(Published(), keys: [pub(key), "nonsense"]), "keys built into this app") }),
  ("a new app is only offered from our own releases", {
    let ours = "https://github.com/Josiah-Turnquist/myrling-sprite-editor/releases/tag/v1.1"
    let cases: [(String, String, Bool)] = [("1.1", ours, true), ("1.0", ours, false), ("0.9", ours, false), ("1.1; rm", ours, false), ("1.1", "http" + ours.dropFirst(5), false),
      ("1.1", "https://github.com/somebody/else/releases", false), ("1.1", "https://github.com.example.com/josiah-turnquist/myrling-sprite-editor/releases", false),
      ("1.1", "https://github.com/josiah-turnquist/myrling-sprite-editor/releases-of-mine", false)]
    for (v, url, offered) in cases { try same(try await check(Published(app: ["version": v, "url": url])).app != nil, offered, "\(v) at \(url)") }
  }),
  ("a fresh install's page beats an older one kept, and only then", {
    let dir = try folder("page"), bundled = dir.appendingPathComponent("bundled.html")
    try page("2026.3.1").write(to: bundled)
    let store = PageStore(folder: dir, bundled: bundled)
    try same(store.livePage(), store.file); try same(store.version, "2026.3.1")
    try store.replace(with: page("2026.4.1")); _ = store.livePage(); try same(store.version, "2026.4.1")
    try store.replace(with: page("2026.2.1")); _ = store.livePage(); try same(store.version, "2026.3.1")
  }),

  ("a new app takes the old one's place", {
    let old = try makeApp("1.0", in: try folder("apps")), r = try await install("1.1", try makeApp("1.1", in: try folder("new")), over: old)
    let work = try r.get(); try same(appVersion(old), "1.1"); try same(appVersion(work.appendingPathComponent("old.app")), "1.0", "the old one, put aside")
  }),
  ("an app not signed by us is refused and the old one stays", {
    let old = try makeApp("1.0", in: try folder("apps"))
    try stays(try await install("1.1", try makeApp("1.1", in: try folder("new")), over: old, need: AppInstaller.ours), old, "signature did not check out")
  }),
  ("an app changed since it was signed is refused", {
    let old = try makeApp("1.0", in: try folder("apps")), fresh = try makeApp("1.1", in: try folder("new"))
    try fm.createDirectory(at: fresh.appendingPathComponent("Contents/Resources"), withIntermediateDirectories: true)
    try Data("extra".utf8).write(to: fresh.appendingPathComponent("Contents/Resources/extra.js"))
    try stays(try await install("1.1", fresh, over: old), old, "signature did not check out")
  }),
  ("an app of another version, no app at all, or one from elsewhere is refused", {
    let old = try makeApp("1.0", in: try folder("apps"))
    try stays(try await install("1.2", try makeApp("1.1", in: try folder("new")), over: old), old, "it was not version 1.2")
    try stays(try await install("1.1", nil, over: old), old, "would not unpack")
    try stays(try await install("1.1", try makeApp("1.1", in: try folder("new")), over: old, from: "away/app.zip"), old, "302")
    try stays(try await install("1.1", try makeApp("1.1", in: try folder("new")), over: old, from: "missing.zip"), old, "404")
  }),
  ("something that is not Myrling is never replaced", {
    let other = try makeApp("1.0", in: try folder("apps"), id: "com.example.other")
    try stays(try await install("1.1", try makeApp("1.1", in: try folder("new")), over: other), other, "something else is at")
  }),
  ("an app run out of a hidden copy is put in Applications", {
    try same(AppInstaller.place(for: URL(fileURLWithPath: "/private/var/folders/x/AppTranslocation/y/Myrling.app")).path, "/Applications/Myrling.app")
    let here = try folder("apps").appendingPathComponent("Myrling.app"); try same(AppInstaller.place(for: here), here)
  }),

  ("a dropped file can be read and written, and nothing else can", {
    let art = try folder("art"), file = try write("old", art.appendingPathComponent("a.png")), other = try write("safe", art.appendingPathComponent("b.png"))
    let p = try await Page(links: try folder("links")); p.drop([file])
    let id = try await p.js("return (await ask('claim', { name: 'a.png' })).id"); try expect(id.hasPrefix("f"), id)
    try same(try await p.js("return atob((await ask('read', { id })).bytes)", ["id": id]), "old")
    try same(try await p.js("return (await ask('write', { id, bytes })).ok", ["id": id, "bytes": b64]), "true"); try same(holds(file), "new")
    try same(try await p.js("return (await ask('claim', { name: 'a.png' })).id"), "undefined", "a second claim")
    try same(try await p.js("return (await ask('claim', { name: 'b.png' })).id"), "undefined", "one that was not dropped")
    for bad in ["f" + UUID().uuidString, other.path, ""] { try same(try await p.js("return (await ask('write', { id, bytes })).ok", ["id": bad, "bytes": b64]), "no: Nothing to write", bad) }
    try same(holds(other), "safe")
  }),
  ("a name cannot lead out of a folder", {
    let art = try folder("art"), dir = art.appendingPathComponent("creatures"); _ = try write("x", dir.appendingPathComponent("a.png")); let out = try write("safe", art.appendingPathComponent("b.png"))
    // a folder chosen before, handed back by its id, is a folder to write in
    let links = try folder("links"), id = "d" + UUID().uuidString
    try JSONSerialization.data(withJSONObject: [id: ["path": dir.path, "folder": true, "used": 1.0]]).write(to: links.appendingPathComponent("links.json"))
    let p = try await Page(links: links); try same(try await p.js("return Object.keys((await ask('relink', { ids: [id] })).links).length", ["id": id]), "1")
    for bad in ["../b.png", "/tmp/b.png", "x/../../b.png", ".hidden.png", "notes.txt", "a.png\n", "", String(repeating: "a", count: 300) + ".png"] {
      try same(try await p.js("return (await ask('writeto', { dir, name, bytes })).ok", ["dir": id, "name": bad, "bytes": b64]), "no: Nothing to write", bad)
      try same(try await p.js("return (await ask('read', { dir, name })).bytes", ["dir": id, "name": bad]), "no: Nothing to read", bad)
    }
    try same(holds(out), "safe"); try same(try await p.js("return (await ask('writeto', { dir, name: 'c.png', bytes })).ok", ["dir": id, "bytes": b64]), "true"); try same(holds(dir.appendingPathComponent("c.png")), "new")
    try same(try fm.contentsOfDirectory(atPath: dir.path).sorted(), ["a.png", "c.png"])
  }),
  ("a dropped folder gives what is in it and nothing past it", {
    let art = try folder("art"), top = art.appendingPathComponent("creatures"); _ = try write("in", top.appendingPathComponent("rat/a.png")); let out = try write("safe", art.appendingPathComponent("b.png"))
    try fm.createSymbolicLink(at: top.appendingPathComponent("way-out"), withDestinationURL: art); try fm.createSymbolicLink(at: top.appendingPathComponent("link.png"), withDestinationURL: out)
    let p = try await Page(links: try folder("links")); p.drop([top])
    let claim = "const h = await myrlingClaimIn(path); return h ? h.name : 'none'"
    try same(try await p.js(claim, ["path": "creatures/rat/a.png"]), "a.png")
    for bad in ["creatures/../b.png", "creatures/way-out/b.png", "creatures/link.png", "creatures/rat/../../b.png", "other/a.png", "creatures", "creatures//a.png"] { try same(try await p.js(claim, ["path": bad]), "none", bad) }
  }),
  ("links outlast the page but have to be asked for by id, and a file is not a folder", {
    let links = try folder("links"), file = try write("old", try folder("art").appendingPathComponent("a.png")), one = try await Page(links: links); one.drop([file])
    let id = try await one.js("return (await ask('claim', { name: 'a.png' })).id"); one.bridge.saveLinks()
    let two = try await Page(links: links), ask = "return (await ask('write', { id, bytes })).ok"
    try same(try await two.js(ask, ["id": id, "bytes": b64]), "no: Nothing to write", "before it is asked for")
    try same(try await two.js("return Object.keys((await ask('relink', { ids: ['f' + '0'.repeat(36), id] })).links).join()", ["id": id]), id)
    try same(try await two.js(ask, ["id": id, "bytes": b64]), "true"); two.bridge.forget(); try same(try await two.js(ask, ["id": id, "bytes": b64]), "no: Nothing to write", "after a new page")
    try fm.removeItem(at: file); try fm.createDirectory(at: file, withIntermediateDirectories: true)
    try same(try await two.js("return Object.keys((await ask('relink', { ids: [id] })).links).length", ["id": id]), "0", "a folder where the file was")
  }),
  ("the real page opens, compares and saves a file through the bridge", {
    let dir = try folder("creatures"), file = dir.appendingPathComponent("rat-0.png"), links = try folder("links"), html = try Data(contentsOf: URL(fileURLWithPath: "index.html"))
    let p = try await Page(links: links, html: html)
    let made = try await p.js("const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d'); x.fillStyle = '#5aa046'; x.fillRect(3, 3, 10, 13); return c.toDataURL().split(',')[1]")
    guard let png = Data(base64Encoded: made) else { throw Failed(why: made) }
    try png.write(to: file); p.drop([file])
    let draw = "const s = spr(); s.frames[0] = s.frames[0].slice(); s.frames[0].set([200, 40, 40, 255], (5 * 16 + n) * 4); commit(s, true); await saveNow(s); await new Promise(r => setTimeout(r, 300)); return !dialogOpen('clashModal') + ' ' + document.getElementById('status').textContent"
    _ = try await p.js("const f = new File([Uint8Array.from(atob(png), c => c.charCodeAt(0))], 'rat-0.png', { type: 'image/png' }), h = await DataTransferItem.prototype.getAsFileSystemHandle.call({ getAsFile: () => f }); f.handle = h; openFiles([f], 'names'); await new Promise(r => setTimeout(r, 800)); return 1", ["png": made])
    try same(try await p.js("return S.sprites.map(s => s.key).join()"), "rat")
    let said = try await p.js(draw, ["n": 4]); try expect(said.hasPrefix("true Saved"), said)
    let saved = try Data(contentsOf: file); try expect(saved != png, "the file was not written")
    try png.write(to: file)   // something else puts the old picture back
    let asked = try await p.js(draw, ["n": 5]); try expect(asked.hasPrefix("false"), "it did not ask: " + asked)
    try expect(try Data(contentsOf: file) == png, "it wrote before asking")
    _ = try await p.js("document.getElementById('bClMine').click(); await new Promise(r => setTimeout(r, 600)); return 1")
    try expect(try Data(contentsOf: file) != png, "saving mine did not write")
  }),
  ("a handle reads what the file holds now", {
    let file = try write("one", try folder("art").appendingPathComponent("a.png")), p = try await Page(links: try folder("links")); p.drop([file])
    // as a pick hands it over: with the bytes it had then
    _ = try await p.js("const real = webkit.messageHandlers.eldermyr, id = (await ask('claim', { name: 'a.png' })).id; window.rec = { id, name: 'a.png', bytes: btoa('one') }; return id")
    let id = try await p.js("return window.rec.id")
    let src = try String(contentsOfFile: "mac/bridge.js", encoding: .utf8).replacingOccurrences(of: "if (!port || window.showOpenFilePicker) return;", with: "port = { postMessage: m => m.op === 'pick' ? Promise.resolve({ files: [window.rec] }) : window.webkit.messageHandlers.eldermyr.postMessage(m) };")
    let reads = "\(src); const h = (await window.showOpenFilePicker())[0]; const first = await (await h.getFile()).text(); window.h = h; return first"
    _ = try await p.js("delete window.showOpenFilePicker; return 1"); try same(try await p.js(reads), "one"); _ = try write("two", file)
    try same(try await p.js("return await (await window.h.getFile()).text()"), "two", id)
  }),
  ("only the page itself may ask, not a frame inside it", {
    let p = try await Page(links: try folder("links"), body: "<iframe srcdoc=\"<script>webkit.messageHandlers.eldermyr.postMessage({op:'keyhas'}).then(r => parent.postMessage('let in', '*'), e => parent.postMessage('no: ' + (e.message || e), '*'))</script>\"></iframe>")
    let heard = try await p.js("return await new Promise(r => { addEventListener('message', e => r(e.data)); const f = document.querySelector('iframe'); f.srcdoc = f.srcdoc; setTimeout(() => r('silence'), 3000); })")
    try same(heard, "no: Only the editor page can do that")
  }),
  ("the PixelLab key goes in and never comes out", {
    let key = KeychainKey(service: "myrling-test-" + UUID().uuidString); defer { try? key.forget() }
    let p = try await Page(links: try folder("links"), key: key)
    try same(try await p.js("return await myrlingKey.has()"), "false"); _ = try await p.js("await myrlingKey.set('secret-1')"); _ = try await p.js("await myrlingKey.set('secret-2')")
    try same(try await p.js("return await myrlingKey.has()"), "true"); try same(try key.get(), "secret-2")
    for op in ["keyhas", "keyget", "key", "read", "relink"] { let said = try await p.js("return JSON.stringify(await ask(op, {}))", ["op": op]); try expect(!said.contains("secret"), op + " gave " + said) }
    _ = try await p.js("await myrlingKey.forget()"); try same(try await p.js("return await myrlingKey.has()"), "false")
  }),
  ("PixelLab is the only place a prompt can go", {
    let p = try await Page(links: try folder("links"))
    for path in ["/account", "/generate-image/../account", "/generate-image?x=1", "@example.com/generate-image", "/generate-image%2f..", "https://example.com/generate-image", ""] {
      try same(try await p.js("return JSON.stringify(await ask('pixellab', { path, key: 'k', body: '{}' }))", ["path": path]), "no: Nothing to ask PixelLab", path)
    }
  }),
]

let words = CommandLine.arguments.dropFirst().joined(separator: " ").lowercased()
let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
setvbuf(stdout, nil, _IOLBF, 0)   // each line as it happens, into a log as well
var now = "", since = Date()
Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { _ in
  if Date().timeIntervalSince(since) > 60 { print("  FAIL  " + now + "\n          no answer in a minute; stopped"); exit(1) }
}
Task { @MainActor in
  var failed = 0, ran = 0
  for (name, test) in tests where words.isEmpty || name.lowercased().contains(words) {
    ran += 1; now = name; since = Date()
    func took() -> String { let s = Date().timeIntervalSince(since); return s < 2 ? "" : String(format: "  (%.0f s)", s) }
    do { try await test(); print("  ok    " + name + took()) }
    catch { failed += 1; print("  FAIL  " + name + "\n          " + ((error as? Failed)?.why ?? "\(error)")) }
  }
  try? fm.removeItem(at: room)
  print("\n\(ran) tests of the Mac code, \(failed) failed")
  exit(failed == 0 && ran > 0 ? 0 : 1)
}
app.run()
