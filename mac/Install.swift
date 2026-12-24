import Foundation
import Security

// Puts a newer Myrling where the old one is. The zip comes from this project's releases,
// but that is not what it is trusted for: whatever arrives has to be signed with our own
// Apple Developer ID and be Myrling, at the version asked for, or it is thrown away.
final class AppInstaller: NSObject, URLSessionTaskDelegate {
  struct Trouble: Error { let why: String }
  static let mostBytes: Int64 = 200 * 1024 * 1024
  // what a new app has to satisfy; another is only ever given by a test
  private let need: String
  init(need: String = AppInstaller.ours) { self.need = need }
  static let ours = """
    anchor apple generic and identifier "com.myrling.editor" \
    and certificate 1[field.1.2.840.113635.100.6.2.6] exists \
    and certificate leaf[field.1.2.840.113635.100.6.1.13] exists \
    and certificate leaf[subject.OU] = "75QAYJX7AZ"
    """

  // macOS runs an app opened straight from Downloads out of a hidden read-only copy, which
  // cannot be replaced. From there, or anywhere else that cannot be written, the new one
  // goes where apps live.
  static func place(for here: URL) -> URL {
    let shut = here.path.contains("/AppTranslocation/")
      || !FileManager.default.isWritableFile(atPath: here.deletingLastPathComponent().path)
    return shut ? URL(fileURLWithPath: "/Applications/Myrling.app") : here
  }

  // nil when the bundle really is Myrling at that version, signed by us and untouched
  func trouble(with app: URL, version: String) -> String? {
    var code: SecStaticCode?
    var requirement: SecRequirement?
    guard SecStaticCodeCreateWithPath(app as CFURL, [], &code) == errSecSuccess, let code = code,
          SecRequirementCreateWithString(need as CFString, [], &requirement) == errSecSuccess, let requirement = requirement else {
      return "the download was not an app"
    }
    let flags = SecCSFlags(rawValue: kSecCSCheckAllArchitectures | kSecCSCheckNestedCode | kSecCSStrictValidate)
    guard SecStaticCodeCheckValidity(code, flags, requirement) == errSecSuccess else { return "its signature did not check out" }
    let plist = NSDictionary(contentsOf: app.appendingPathComponent("Contents/Info.plist"))
    guard plist?["CFBundleShortVersionString"] as? String == version else { return "it was not version " + version }
    return nil
  }

  static func download(_ version: String) -> URL {
    URL(string: "https://github.com/Josiah-Turnquist/myrling-sprite-editor/releases/download/v\(version)/Myrling-\(version).zip")!
  }
  // GitHub hands a release file over from its own file hosts; nowhere else will do
  func urlSession(_ s: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                  newRequest: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
    let host = newRequest.url?.host ?? ""
    let fine = newRequest.url?.scheme == "https" && (host == "github.com" || host.hasSuffix(".githubusercontent.com"))
    completionHandler(fine ? newRequest : nil)
  }

  // Fetches, checks and swaps, then answers on the main thread with a folder to clear away
  // once the old app has quit, or with what went wrong, the old app still in its place.
  func install(_ version: String, at target: URL, from: URL? = nil, done: @escaping (Result<URL, Trouble>) -> Void) {
    let answer: (Result<URL, Trouble>) -> Void = { r in DispatchQueue.main.async { done(r) } }
    let session = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: nil)
    session.downloadTask(with: from ?? AppInstaller.download(version)) { file, resp, err in
      // the file is only there until this returns, so everything happens in here
      defer { session.finishTasksAndInvalidate() }
      let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
      guard let file = file, err == nil else { answer(.failure(Trouble(why: err?.localizedDescription ?? "nothing came back"))); return }
      guard code == 200 else { answer(.failure(Trouble(why: "the server said \(code)"))); return }
      do { answer(.success(try self.swap(in: file, version: version, at: target))) }
      catch let t as Trouble { answer(.failure(t)) }
      catch { answer(.failure(Trouble(why: error.localizedDescription))) }
    }.resume()
  }

  private func swap(in zip: URL, version: String, at target: URL) throws -> URL {
    let fm = FileManager.default
    let size = (try fm.attributesOfItem(atPath: zip.path)[.size] as? NSNumber)?.int64Value ?? 0
    guard size > 0, size <= AppInstaller.mostBytes else { throw Trouble(why: "the download was not an app") }
    // beside the target, on its disk, so the swap is two renames and not a copy
    let work = try fm.url(for: .itemReplacementDirectory, in: .userDomainMask, appropriateFor: target.deletingLastPathComponent(), create: true)
    do {
      let unpack = Process()
      unpack.executableURL = URL(fileURLWithPath: "/usr/bin/ditto")
      unpack.arguments = ["-x", "-k", zip.path, work.appendingPathComponent("new").path]
      try unpack.run()
      unpack.waitUntilExit()
      let fresh = work.appendingPathComponent("new/Myrling.app")
      guard unpack.terminationStatus == 0 else { throw Trouble(why: "the download would not unpack") }
      if let why = trouble(with: fresh, version: version) { throw Trouble(why: why) }
      let old = work.appendingPathComponent("old.app")
      let had = fm.fileExists(atPath: target.path)
      if had {
        guard Bundle(url: target)?.bundleIdentifier == "com.myrling.editor" else {
          throw Trouble(why: "something else is at " + target.path)
        }
        try fm.moveItem(at: target, to: old)
      }
      do { try fm.moveItem(at: fresh, to: target) }
      catch {
        if had { try? fm.moveItem(at: old, to: target) }
        throw error
      }
      return work
    } catch {
      // never with the old app still inside it
      if !fm.fileExists(atPath: work.appendingPathComponent("old.app").path) { try? fm.removeItem(at: work) }
      throw error
    }
  }

  // a small shell outlives this process, waits for it to go, and opens the new one
  static func reopen(_ app: URL, clearing work: URL) throws {
    let sh = Process()
    sh.executableURL = URL(fileURLWithPath: "/bin/sh")
    sh.arguments = ["-c", "while /bin/kill -0 \"$1\" 2>/dev/null; do /bin/sleep 0.2; done; /usr/bin/open \"$2\"; /bin/rm -rf \"$3\"",
                    "myrling", String(ProcessInfo.processInfo.processIdentifier), app.path, work.path]
    try sh.run()
  }
}
