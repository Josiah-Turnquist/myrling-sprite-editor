import Cocoa
import WebKit
import UniformTypeIdentifiers

// What the page may ask of the Mac: files it was given leave for, and PixelLab. mac/bridge.js
// is the other end.
final class BridgeHandler: NSObject, WKScriptMessageHandlerWithReply {
  private var files: [String: URL] = [:]     // handle id -> the file it stands for
  private var dirs: [String: URL] = [:]      // handle id -> a folder the user chose to save into
  private var dropped: [String: [URL]] = [:]  // name -> the files of that name in the last drop
  private var twice = Set<String>()            // names the last drop carried more than once

  // the page sees nothing bigger than a sheet of sprites; far past that is not a picture
  private static let mostBytes = 64 * 1024 * 1024

  // ids are random so nothing can write through a handle it was never given by guessing
  // its number
  private func newId(_ kind: String) -> String { kind + UUID().uuidString }

  // Every file and folder handed out is also written down by its id, so a page loaded again
  // after an update, or the app opened another day, can have the same ones back. The page
  // asks by id and only ever gets what it was given before: it never names a path.
  private struct Link: Codable { let path: String; let folder: Bool; var used: Double }
  private static let mostLinks = 5000
  private let linksFile: URL
  private var links: [String: Link] = [:]
  private var linkIds: [String: String] = [:]   // path -> its id, so a file opened twice is one link
  private var linksWaiting = false
  private let key: KeychainKey
  private let defaults: UserDefaults

  // another key, or another place to note things down, is only ever given by a test
  init(folder: URL, key: KeychainKey = KeychainKey(service: "Myrling PixelLab key"), defaults: UserDefaults = .standard) {
    self.key = key
    self.defaults = defaults
    linksFile = folder.appendingPathComponent("links.json")
    super.init()
    if let data = try? Data(contentsOf: linksFile), let kept = try? JSONDecoder().decode([String: Link].self, from: data) {
      links = kept
      for (id, l) in kept { linkIds[(l.folder ? "d" : "f") + l.path] = id }
    }
  }

  private func grant(_ url: URL, folder: Bool = false) -> String {
    let kind = folder ? "d" : "f"
    let id = linkIds[kind + url.path] ?? newId(kind)
    if folder { dirs[id] = url } else { files[id] = url }
    links[id] = Link(path: url.path, folder: folder, used: Date().timeIntervalSince1970)
    linkIds[kind + url.path] = id
    saveLinksSoon()
    return id
  }

  // opening a folder grants hundreds at once, so they are written together a moment later
  private func saveLinksSoon() {
    guard !linksWaiting else { return }
    linksWaiting = true
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in self?.saveLinks() }
  }
  func saveLinks() {
    guard linksWaiting else { return }
    linksWaiting = false
    if links.count > BridgeHandler.mostLinks {
      for (id, l) in links.sorted(by: { $0.value.used < $1.value.used }).prefix(links.count - BridgeHandler.mostLinks) {
        links[id] = nil
        linkIds[(l.folder ? "d" : "f") + l.path] = nil
      }
    }
    do { try JSONEncoder().encode(links).write(to: linksFile, options: .atomic) }
    catch { NSLog("Myrling: could not write down the file links (%@)", "\(error)") }
  }

  // the same files again, for the ids a page kept. One that is not there now is left out
  // but stays written down: it may be on a disk that is not plugged in today
  private func relink(_ body: [String: Any], _ reply: @escaping (Any?, String?) -> Void) {
    var out: [String: [String: Any]] = [:]
    for id in ((body["ids"] as? [String]) ?? []).prefix(BridgeHandler.mostLinks) {
      guard out[id] == nil, let l = links[id] else { continue }
      let url = URL(fileURLWithPath: l.path)
      var isDir: ObjCBool = false
      guard FileManager.default.fileExists(atPath: l.path, isDirectory: &isDir), isDir.boolValue == l.folder else { continue }
      if l.folder { dirs[id] = url } else { files[id] = url }
      links[id]?.used = Date().timeIntervalSince1970
      out[id] = ["name": url.lastPathComponent, "folder": l.folder,
                 "dir": l.folder ? url.path : url.deletingLastPathComponent().path]
    }
    if !out.isEmpty { saveLinksSoon() }
    reply(["links": out], nil)
  }

  // what a granted file holds now, or a PNG in a granted folder
  private func read(_ body: [String: Any], _ reply: @escaping (Any?, String?) -> Void) {
    var url: URL?
    if let id = body["id"] as? String { url = files[id] }
    else if let d = body["dir"] as? String, let dir = dirs[d], let name = body["name"] as? String,
            BridgeHandler.plainName(name) { url = dir.appendingPathComponent(name) }
    guard let from = url, let v = try? from.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey]),
          v.isRegularFile == true, (v.fileSize ?? 0) <= BridgeHandler.mostBytes, let data = try? Data(contentsOf: from) else {
      reply(nil, "Nothing to read"); return
    }
    reply(["bytes": data.base64EncodedString()], nil)
  }

  // a new page starts with nothing in hand, and gets back only what it asks for by id
  func forget() {
    files = [:]
    dirs = [:]
    dropped = [:]
    twice = []
  }

  // where the work is: every panel opens here, and lands here again next launch
  private let lastDirKey = "myrlingLastDir"
  private var lastDir: URL? {
    get {
      guard let p = defaults.string(forKey: lastDirKey) else { return nil }
      var isDir: ObjCBool = false
      guard FileManager.default.fileExists(atPath: p, isDirectory: &isDir), isDir.boolValue else { return nil }
      return URL(fileURLWithPath: p)
    }
    set { defaults.set(newValue?.path, forKey: lastDirKey) }
  }
  func notePlace(_ url: URL, isDirectory: Bool = false) {
    lastDir = isDirectory ? url : url.deletingLastPathComponent()
  }
  func startPanel(_ panel: NSOpenPanel) {
    if let d = lastDir { panel.directoryURL = d }
  }

  // the native drop layer saw these before the page did; the page claims them by name.
  // Only this drop counts: a name left over from an earlier drop would hand the page a
  // handle onto the wrong file, and Save over would then write into it.
  func noteDrop(_ urls: [URL]) {
    dropped = [:]
    twice = []
    for u in urls {
      if dropped[u.lastPathComponent] != nil { twice.insert(u.lastPathComponent) }
      dropped[u.lastPathComponent, default: []].append(u)
    }
    if let first = urls.first { notePlace(first) }
  }

  // Two files of one name from two folders: the page's File says which it is by its size
  // and its modification time. One that still cannot be told apart gets no handle at all.
  private static func same(_ url: URL, _ body: [String: Any]) -> Bool {
    guard let v = try? url.resourceValues(forKeys: [.fileSizeKey, .contentModificationDateKey]) else { return false }
    if let size = body["size"] as? Double, Double(v.fileSize ?? -1) != size { return false }
    if let ms = body["modified"] as? Double, let date = v.contentModificationDate,
       abs(date.timeIntervalSince1970 * 1000 - ms) >= 1000 { return false }
    return true
  }

  // one plain .png name for a file inside a chosen folder: nothing that climbs out of it,
  // hides in it, or carries characters no one would type
  static func plainName(_ name: String) -> Bool {
    return !name.isEmpty && name.utf8.count <= 255 && !name.hasPrefix(".")
      && name.lowercased().hasSuffix(".png") && !name.contains("/")
      && !name.unicodeScalars.contains(where: { CharacterSet.controlCharacters.contains($0) })
  }

  private static func bytes(_ body: [String: Any]) -> Data? {
    guard let b64 = body["bytes"] as? String, b64.utf8.count <= mostBytes / 3 * 4 + 4 else { return nil }
    return Data(base64Encoded: b64)
  }

  func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage,
                             replyHandler: @escaping (Any?, String?) -> Void) {
    // only the editor page itself drives the bridge: not a frame inside it, and not
    // anything the window might have been led away to
    guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == "file" else {
      replyHandler(nil, "Only the editor page can do that"); return
    }
    guard let body = message.body as? [String: Any], let op = body["op"] as? String else {
      replyHandler(nil, "The message from the page made no sense"); return
    }
    switch op {
    case "pick": pick(replyHandler)
    case "write": write(body, replyHandler)
    case "claim": claim(body, replyHandler)
    case "claimin": claimIn(body, replyHandler)
    case "pickdir": pickDir(replyHandler)
    case "writeto": writeTo(body, replyHandler)
    case "relink": relink(body, replyHandler)
    case "read": read(body, replyHandler)
    case "pixellab": pixellab(body, replyHandler)
    case "keyhas": keyed(replyHandler) { ["there": try self.key.there()] }
    case "keyset":
      guard let key = body["key"] as? String, !key.isEmpty, key.count < 1000 else { replyHandler(nil, "That is not a key"); return }
      keyed(replyHandler) { try self.key.set(key); return ["ok": true] }
    case "keyforget": keyed(replyHandler) { try self.key.forget(); return ["ok": true] }
    default: replyHandler(nil, "Unknown op " + op)
    }
  }

  private func pick(_ reply: @escaping (Any?, String?) -> Void) {
    let panel = NSOpenPanel()
    panel.allowsMultipleSelection = true
    panel.canChooseDirectories = true
    panel.allowedContentTypes = [.png, .zip]
    startPanel(panel)
    panel.begin { resp in
      guard resp == .OK, !panel.urls.isEmpty else { reply(["cancelled": true], nil); return }
      self.notePlace(panel.urls[0])
      var out: [[String: Any]] = []
      var total = 0
      for (url, path) in panel.urls.flatMap(BridgeHandler.pictures) {
        guard total < BridgeHandler.mostPicked, let data = try? Data(contentsOf: url) else { continue }
        total += data.count
        let id = self.grant(url)
        out.append(["id": id, "name": url.lastPathComponent, "bytes": data.base64EncodedString(),
                    "dir": url.deletingLastPathComponent().path, "path": path])
      }
      if out.isEmpty { reply(["cancelled": true, "empty": true], nil); return }
      reply(["files": out], nil)
    }
  }

  // a chosen file as it is; a chosen folder as every PNG and zip in it, each with the
  // folders it sits in counted from the one chosen, which is how the page groups them
  private static let mostPicked = 256 * 1024 * 1024
  private static func pictures(_ url: URL) -> [(URL, String)] {
    guard isFolder(url) else { return [(url, "")] }
    guard let walk = FileManager.default.enumerator(at: url, includingPropertiesForKeys: [.isRegularFileKey],
        options: [.skipsHiddenFiles, .skipsPackageDescendants]) else { return [] }
    let root = url.standardizedFileURL.pathComponents.count - 1
    var out: [(URL, String)] = []
    for case let f as URL in walk where out.count < 2000 {
      guard ["png", "zip"].contains(f.pathExtension.lowercased()),
            (try? f.resourceValues(forKeys: [.isRegularFileKey]))?.isRegularFile == true else { continue }
      out.append((f, f.standardizedFileURL.deletingLastPathComponent().pathComponents.dropFirst(root).joined(separator: "/")))
    }
    return out
  }
  private static func isFolder(_ url: URL) -> Bool {
    var dir: ObjCBool = false
    return FileManager.default.fileExists(atPath: url.path, isDirectory: &dir) && dir.boolValue
  }

  // A PNG inside a folder from the last drop, named by its way down from that folder. The
  // drop is the leave to write there, and it goes no further than the folder: no climbing
  // out with .., and no link inside it that leads somewhere else.
  private func claimIn(_ body: [String: Any], _ reply: @escaping (Any?, String?) -> Void) {
    let way = ((body["path"] as? String) ?? "").components(separatedBy: "/")
    guard way.count > 1, let name = way.last, BridgeHandler.plainName(name),
          !way.contains(where: { $0.isEmpty || $0 == "." || $0 == ".." }),
          let tops = dropped[way[0]], tops.count == 1, !twice.contains(way[0]),
          BridgeHandler.isFolder(tops[0]) else { reply([:], nil); return }
    let top = tops[0].resolvingSymlinksInPath()
    let url = way.dropFirst().reduce(top) { $0.appendingPathComponent($1) }
    guard url.resolvingSymlinksInPath().path == url.path, url.path.hasPrefix(top.path + "/"),
          (try? url.resourceValues(forKeys: [.isRegularFileKey]))?.isRegularFile == true else { reply([:], nil); return }
    let id = grant(url)
    reply(["id": id, "dir": url.deletingLastPathComponent().path], nil)
  }

  private func claim(_ body: [String: Any], _ reply: @escaping (Any?, String?) -> Void) {
    guard let name = body["name"] as? String, var list = dropped[name] else { reply([:], nil); return }
    if twice.contains(name) { list = list.filter { BridgeHandler.same($0, body) } }
    guard list.count == 1, let url = list.first, !BridgeHandler.isFolder(url) else { reply([:], nil); return }
    // each file is handed out once
    dropped[name]?.removeAll { $0 == url }
    let id = grant(url)
    reply(["id": id, "dir": url.deletingLastPathComponent().path], nil)
  }

  private func pickDir(_ reply: @escaping (Any?, String?) -> Void) {
    let panel = NSOpenPanel()
    panel.canChooseDirectories = true
    panel.canChooseFiles = false
    panel.canCreateDirectories = true
    panel.prompt = "Save here"
    startPanel(panel)
    panel.begin { resp in
      guard resp == .OK, let url = panel.urls.first else { reply(["cancelled": true], nil); return }
      self.notePlace(url, isDirectory: true)
      let id = self.grant(url, folder: true)
      reply(["id": id, "name": url.lastPathComponent, "path": url.path], nil)
    }
  }

  private func writeTo(_ body: [String: Any], _ reply: @escaping (Any?, String?) -> Void) {
    guard let dirId = body["dir"] as? String, let dir = dirs[dirId],
          let name = body["name"] as? String, BridgeHandler.plainName(name),
          let data = BridgeHandler.bytes(body) else {
      reply(nil, "Nothing to write"); return
    }
    do {
      try data.write(to: dir.appendingPathComponent(name), options: .atomic)
      notePlace(dir, isDirectory: true)
      reply(["ok": true], nil)
    }
    catch { reply(nil, error.localizedDescription) }
  }

  // the page's PixelLab calls travel natively so WebKit's cross-origin wall never
  // matters. Pinned to api.pixellab.ai and its generate paths; this is not a proxy. The
  // path is plain letters and dashes, so no escaped dots or query can steer it to another
  // endpoint with the key, and a redirect is never followed, so the prompt and the pictures
  // sent with it go to PixelLab or nowhere.
  // the Keychain may stop to ask the person at the Mac, so it is never waited for on the
  // main thread; one at a time, so a key set and then used is the one that is used
  private let keyQueue = DispatchQueue(label: "myrling.key")
  private func keyed(_ reply: @escaping (Any?, String?) -> Void, _ work: @escaping () throws -> [String: Any]) {
    keyQueue.async {
      let answer = Result { try work() }
      DispatchQueue.main.async {
        switch answer {
        case .success(let r): reply(r, nil)
        case .failure(let e): reply(nil, e.localizedDescription)
        }
      }
    }
  }
  private lazy var pixellabSession = URLSession(configuration: .ephemeral, delegate: NoRedirects(), delegateQueue: nil)
  private func pixellab(_ body: [String: Any], _ reply: @escaping (Any?, String?) -> Void) {
    // no key means the one in the Keychain
    if (body["key"] as? String ?? "").isEmpty {
      keyQueue.async {
        let kept = Result { try self.key.get() }
        DispatchQueue.main.async {
          switch kept {
          case .success(let key?): self.pixellab(body.merging(["key": key]) { $1 }, reply)
          case .success(nil): reply(nil, "There is no PixelLab key in the Keychain")
          case .failure(let e): reply(nil, e.localizedDescription)
          }
        }
      }
      return
    }
    guard let path = body["path"] as? String,
          path.range(of: "^/generate-image[a-z0-9-]*$", options: .regularExpression) != nil,
          let key = body["key"] as? String, !key.isEmpty,
          let json = body["body"] as? String,
          let url = URL(string: "https://api.pixellab.ai/v1" + path) else {
      reply(nil, "Nothing to ask PixelLab"); return
    }
    var req = URLRequest(url: url)
    req.httpMethod = "POST"
    req.timeoutInterval = 120
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    req.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
    req.httpBody = json.data(using: .utf8)
    pixellabSession.dataTask(with: req) { data, resp, err in
      DispatchQueue.main.async {
        if let err = err { reply(nil, err.localizedDescription); return }
        guard let data = data, let text = String(data: data, encoding: .utf8) else {
          reply(nil, "An empty answer came back"); return
        }
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        if code < 200 || code >= 300 { reply(nil, "PixelLab said \(code): " + String(text.prefix(300))); return }
        reply(["json": text], nil)
      }
    }.resume()
  }

  private func write(_ body: [String: Any], _ reply: @escaping (Any?, String?) -> Void) {
    guard let id = body["id"] as? String, let url = files[id],
          let data = BridgeHandler.bytes(body) else {
      reply(nil, "Nothing to write"); return
    }
    do { try data.write(to: url, options: .atomic); reply(["ok": true], nil) }
    catch { reply(nil, error.localizedDescription) }
  }
}

// a redirect answered with nothing: the task finishes on the 3xx itself
final class NoRedirects: NSObject, URLSessionTaskDelegate {
  func urlSession(_ s: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                  newRequest: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
    completionHandler(nil)
  }
}
