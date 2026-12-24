import Foundation
import CryptoKit

// The page carries its own version in one meta tag in its head, so the app can ask any
// copy of index.html how old it is without keeping a note of it somewhere else.
func pageVersion(inHTML html: String) -> String? {
  let head = String(html.prefix(20000))
  guard let tag = head.range(of: "<meta[^>]*myrling-version[^>]*>",
                             options: [.regularExpression, .caseInsensitive]) else { return nil }
  let inside = String(head[tag])
  guard let content = inside.range(of: "content=[\"'][^\"']*[\"']",
                                   options: [.regularExpression, .caseInsensitive]) else { return nil }
  let quoted = String(inside[content]).dropFirst("content=".count)
  let text = String(quoted.dropFirst().dropLast())
  return text.isEmpty ? nil : text
}
func pageVersion(of file: URL) -> String? {
  guard let html = try? String(contentsOf: file, encoding: .utf8) else { return nil }
  return pageVersion(inHTML: html)
}

// Versions are dotted numbers. Compare them piece by piece as numbers, so 2026.9.22.10
// beats 2026.9.22.9 the way a plain string compare would not; a missing piece is zero,
// an empty one too, so 2026..1 is 2026.0.1 and not 2026.1.
func versionIsNewer(_ a: String, than b: String) -> Bool {
  let mine = a.split(separator: ".", omittingEmptySubsequences: false).map { Int($0) ?? 0 }
  let theirs = b.split(separator: ".", omittingEmptySubsequences: false).map { Int($0) ?? 0 }
  for i in 0..<max(mine.count, theirs.count) {
    let x = i < mine.count ? mine[i] : 0
    let y = i < theirs.count ? theirs[i] : 0
    if x != y { return x > y }
  }
  return false
}

// Where the live page lives. The app bundle is code-signed, so nothing may ever be
// written inside it; the page the window actually loads sits in Application Support at
// the same path every launch, and that one file is what an update replaces. The page's
// kept sprites are safe across the move: WebKit gives every file:// page the single
// origin "file://", so localStorage does not care which folder the page came from.
final class PageStore {
  let file: URL
  private let bundled: URL?

  // a folder of its own, for a test
  init(folder: URL, bundled: URL?) {
    file = folder.appendingPathComponent("index.html")
    self.bundled = bundled
  }
  init() {
    let support = (try? FileManager.default.url(for: .applicationSupportDirectory,
                                                in: .userDomainMask, appropriateFor: nil, create: true))
      ?? URL(fileURLWithPath: NSHomeDirectory() + "/Library/Application Support")
    let dir = support.appendingPathComponent("Myrling/page", isDirectory: true)
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    file = dir.appendingPathComponent("index.html")
    bundled = Bundle.main.url(forResource: "index", withExtension: "html")
  }

  var version: String { pageVersion(of: file) ?? "0" }

  // The page to load. A freshly installed app has to beat a stale cached page, so the
  // bundled copy wins whenever it is newer, or whenever there is nothing cached yet.
  func livePage() -> URL {
    guard let bundled = bundled else { return file }
    let there = FileManager.default.fileExists(atPath: file.path)
    if there && !versionIsNewer(pageVersion(of: bundled) ?? "0", than: pageVersion(of: file) ?? "") {
      return file
    }
    do {
      try Data(contentsOf: bundled).write(to: file, options: .atomic)
      return file
    } catch {
      NSLog("Myrling: could not put the page in place (%@); running from the bundle", "\(error)")
      return bundled
    }
  }

  // An update lands whole or not at all, so a half-written page can never be loaded
  func replace(with data: Data) throws { try data.write(to: file, options: .atomic) }
}

// Where an update may come from. The app only ever builds `live`, so the host is fixed
// at the one that publishes Myrling; it is a field rather than a constant so a test can
// point the very same code at a server of its own.
struct UpdateSource {
  let manifest: URL
  var host: String { manifest.host ?? "" }
  var scheme: String { manifest.scheme ?? "" }
  static let live = UpdateSource(
    manifest: URL(string: "https://josiah-turnquist.github.io/myrling-sprite-editor/update.json")!)
}

// What one check found out about the page
enum PageNews {
  case current             // what is in hand is the newest there is
  case updated(String)     // a page that checked out is in the cache, ready next launch
  case failed(String)      // nothing was written; the reason is for the log
}
// ...and about the app around it, which cannot replace itself
struct AppNews { let version: String; let url: URL; let notes: String? }

final class Updater: NSObject, URLSessionTaskDelegate {
  // The keys that say a page is really ours: Ed25519, raw 32 bytes, base64. The first signs
  // every page. The second is a spare whose private half is kept off the machine that
  // publishes, so losing the first does not mean nobody can be updated again.
  static let ours = ["TSNuDQVNl3TLwrxYe4mkB+nThjF9lBbhX32niIRnXgs=", "UVBg4oTtigplmmyTmiB/GnvIZpDf/66va8YF32zVaOM="]
  // the page is a few hundred kilobytes; anything near this is not the page
  private static let mostBytes = 32 * 1024 * 1024

  let source: UpdateSource
  let store: PageStore
  private let keys: [String]
  private let mine: String
  private var busy = false
  // a second ask while a check is out (Check for Updates… just as the quiet launch
  // check runs) waits for that check's answer rather than being told it failed
  private var waiting: [(PageNews, AppNews?) -> Void] = []
  // ephemeral: a check keeps no cache and no cookies of its own between runs
  private lazy var session = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: nil)

  // everything but the store is only ever given by a test
  init(store: PageStore, source: UpdateSource = .live, keys: [String] = Updater.ours,
       mine: String = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "") {
    self.store = store
    self.source = source
    self.keys = keys
    self.mine = mine
  }

  // the manifest and the page it names both have to come from the one host, over the one
  // scheme; a redirect off it is a different publisher, so it is refused, not followed
  private func allowed(_ url: URL) -> Bool { url.scheme == source.scheme && url.host == source.host }
  func urlSession(_ s: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                  newRequest: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
    completionHandler(newRequest.url.map(allowed) == true ? newRequest : nil)
  }

  // The whole check, from the manifest to a page sitting in the cache. It answers on the
  // main thread and never blocks the caller; every way it can go wrong ends in .failed.
  func check(done: @escaping (PageNews, AppNews?) -> Void) {
    if busy { waiting.append(done); return }
    busy = true
    let finish: (PageNews, AppNews?) -> Void = { news, app in
      DispatchQueue.main.async {
        self.busy = false
        let others = self.waiting
        self.waiting = []
        done(news, app)
        others.forEach { $0(news, app) }
      }
    }
    fetch(source.manifest) { data, why in
      guard let data = data else { finish(.failed(why ?? "no answer"), nil); return }
      guard let all = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
        finish(.failed("the manifest was not JSON"), nil); return
      }
      let app = self.appNews(from: all["app"] as? [String: Any])
      guard let page = all["page"] as? [String: Any],
            let want = page["version"] as? String,
            let text = page["url"] as? String, let url = URL(string: text),
            let sha = (page["sha256"] as? String)?.lowercased(),
            let signature = page["signature"] as? String else {
        finish(.failed("the manifest said nothing usable about the page"), app); return
      }
      guard versionIsNewer(want, than: self.store.version) else { finish(.current, app); return }
      self.fetch(url) { body, why in
        guard let body = body else { finish(.failed(why ?? "the page did not arrive"), app); return }
        if let trouble = self.trouble(with: body, version: want, sha: sha, signature: signature) {
          finish(.failed(trouble), app); return
        }
        do { try self.store.replace(with: body) }
        catch { finish(.failed("could not keep the new page: \(error)"), app); return }
        finish(.updated(want), app)
      }
    }
  }

  private func fetch(_ url: URL, done: @escaping (Data?, String?) -> Void) {
    guard allowed(url) else { done(nil, "\(url.absoluteString) is not on " + source.host); return }
    var req = URLRequest(url: url)
    req.timeoutInterval = 10
    req.cachePolicy = .reloadIgnoringLocalCacheData
    session.dataTask(with: req) { data, resp, err in
      if let err = err { done(nil, err.localizedDescription); return }
      let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
      guard code >= 200, code < 300 else { done(nil, "the server said \(code)"); return }
      guard let data = data, !data.isEmpty else { done(nil, "nothing came back"); return }
      guard data.count <= Updater.mostBytes else { done(nil, "that was far too big to be the page"); return }
      done(data, nil)
    }.resume()
  }

  // The point of the whole exercise. The page drives a bridge that opens panels and
  // writes real files, so a page is only ever kept when it is byte for byte the page the
  // signature covers and the signature is ours; nil here means there is no trouble.
  private func trouble(with body: Data, version: String, sha: String, signature: String) -> String? {
    let got = SHA256.hash(data: body).map { String(format: "%02x", $0) }.joined()
    guard got == sha else { return "the page did not match the sha256 the manifest claimed" }
    let good = keys.compactMap { Data(base64Encoded: $0) }.compactMap { try? Curve25519.Signing.PublicKey(rawRepresentation: $0) }
    guard !good.isEmpty, good.count == keys.count else { return "the keys built into this app are broken" }
    guard let sig = Data(base64Encoded: signature) else { return "the signature was not base64" }
    let signed = Data(("myrling-page\n" + version + "\n" + sha).utf8)
    guard good.contains(where: { $0.isValidSignature(sig, for: signed) }) else { return "the signature did not check out" }
    // and it has to admit to being the version the manifest sold, or the app would keep
    // fetching the same page forever without ever counting as up to date
    guard let html = String(data: body, encoding: .utf8) else { return "the page was not text" }
    guard pageVersion(inHTML: html) == version else { return "the page calls itself a different version" }
    return nil
  }

  // Pinned to https and this project's own releases on GitHub, which is the only place
  // Myrling is released: this half of the manifest is not signed, so it must not be able
  // to send anyone to somebody else's download.
  private static let releases = "/josiah-turnquist/myrling-sprite-editor/releases"
  private func appNews(from app: [String: Any]?) -> AppNews? {
    guard let app = app, let version = app["version"] as? String,
          let text = app["url"] as? String, let url = URL(string: text),
          url.scheme == "https", url.host == "github.com", url.port == nil,
          url.path.lowercased() == Updater.releases || url.path.lowercased().hasPrefix(Updater.releases + "/"),
          !mine.isEmpty,
          version.range(of: "^[0-9]+(\\.[0-9]+)*$", options: .regularExpression) != nil,
          versionIsNewer(version, than: mine) else { return nil }
    return AppNews(version: version, url: url, notes: app["notes"] as? String)
  }
}
