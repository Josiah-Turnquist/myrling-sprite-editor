import Cocoa
import WebKit
import UniformTypeIdentifiers

// WebKit gives the page the dropped files but never their places on disk, so this
// subclass notes the real URLs on the way past and the bridge hands them to the page.
// Every drop is reported, even one with no files on disk in it (a picture dragged out
// of a browser), so the names from an earlier drop never stand in for it.
final class DropCatchingWebView: WKWebView {
  var onFileDrop: (([URL]) -> Void)?
  override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
    let urls = sender.draggingPasteboard.readObjects(forClasses: [NSURL.self],
        options: [.urlReadingFileURLsOnly: true]) as? [URL]
    onFileDrop?(urls ?? [])
    return super.performDragOperation(sender)
  }
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, NSToolbarDelegate {
  var window: NSWindow!
  var webView: DropCatchingWebView!
  let store = PageStore()
  lazy var updater = Updater(store: store)
  lazy var bridge = BridgeHandler(folder: store.file.deletingLastPathComponent().deletingLastPathComponent())
  // the one page this window is for; set by load(), and the only place it may navigate
  private var page: URL?
  private let autoKey = "myrlingAutoUpdate"
  private let installer = AppInstaller()
  // the Update button in the title bar: there only while something is waiting
  private let updateButton = NSButton(title: "Update", target: nil, action: nil)
  private let updateBar = NSTitlebarAccessoryViewController()
  private var waitingApp: AppNews?

  // the title bar toolbar: each button presses one of the page's own image operations,
  // so the toolbar and the Image menu in the page can never disagree
  struct Tool { let id: String; let label: String; let symbol: String; let tip: String; let js: String }
  let tools: [Tool] = [
    Tool(id: "undo", label: "Undo", symbol: "arrow.uturn.backward", tip: "Undo (Cmd+Z)", js: "EDITOR.undo()"),
    Tool(id: "redo", label: "Redo", symbol: "arrow.uturn.forward", tip: "Redo (Shift+Z)", js: "EDITOR.redo()"),
    Tool(id: "size", label: "Canvas size", symbol: "arrow.up.left.and.arrow.down.right", tip: "Grow, shrink or scale the canvas", js: "EDITOR.image.size()"),
    Tool(id: "crop", label: "Crop", symbol: "crop", tip: "Crop to the selected box", js: "EDITOR.image.crop()"),
    Tool(id: "trim", label: "Trim", symbol: "rectangle.dashed", tip: "Trim away the empty edges", js: "EDITOR.image.trim()"),
    Tool(id: "flipH", label: "Flip", symbol: "arrow.left.and.right", tip: "Flip left to right", js: "EDITOR.image.flipH()"),
    Tool(id: "flipV", label: "Flip vertical", symbol: "arrow.up.and.down", tip: "Flip top to bottom", js: "EDITOR.image.flipV()"),
    Tool(id: "rotate", label: "Rotate", symbol: "rotate.right", tip: "Rotate a quarter turn clockwise", js: "EDITOR.image.rotate()"),
    Tool(id: "grid", label: "Grid", symbol: "grid", tip: "Show or hide the pixel grid (G)", js: "document.getElementById('bGrid').click()"),
    Tool(id: "guides", label: "Guides", symbol: "ruler", tip: "Show or hide the centre lines", js: "document.getElementById('bGuides').click()")
  ]
  func toolbarDefaultItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
    var ids: [NSToolbarItem.Identifier] = []
    for (i, t) in tools.enumerated() {
      if i == 2 || i == 5 { ids.append(.space) }
      ids.append(NSToolbarItem.Identifier(t.id))
    }
    return ids
  }
  func toolbarAllowedItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
    return tools.map { NSToolbarItem.Identifier($0.id) } + [.space, .flexibleSpace]
  }
  func toolbar(_ toolbar: NSToolbar, itemForItemIdentifier id: NSToolbarItem.Identifier, willBeInsertedIntoToolbar: Bool) -> NSToolbarItem? {
    guard let t = tools.first(where: { $0.id == id.rawValue }) else { return nil }
    let item = NSToolbarItem(itemIdentifier: id)
    item.label = t.label
    item.paletteLabel = t.label
    item.toolTip = t.tip
    item.image = NSImage(systemSymbolName: t.symbol, accessibilityDescription: t.label)
    item.target = self
    item.action = #selector(toolbarAction(_:))
    item.isBordered = true
    return item
  }
  @objc func toolbarAction(_ sender: NSToolbarItem) {
    if let t = tools.first(where: { $0.id == sender.itemIdentifier.rawValue }) { webView.evaluateJavaScript(t.js) }
  }

  func applicationDidFinishLaunching(_ note: Notification) {
    let config = WKWebViewConfiguration()
    let ucc = config.userContentController
    if let bridge = Bundle.main.url(forResource: "bridge", withExtension: "js"),
       let src = try? String(contentsOf: bridge, encoding: .utf8) {
      ucc.addUserScript(WKUserScript(source: src, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }
    ucc.addScriptMessageHandler(bridge, contentWorld: .page, name: "eldermyr")

    webView = DropCatchingWebView(frame: .zero, configuration: config)
    webView.onFileDrop = { [bridge] in bridge.noteDrop($0) }
    webView.navigationDelegate = self
    webView.uiDelegate = self

    window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1240, height: 800),
                      styleMask: [.titled, .closable, .miniaturizable, .resizable],
                      backing: .buffered, defer: false)
    window.title = "Myrling"
    window.minSize = NSSize(width: 900, height: 620)
    let bar = NSToolbar(identifier: "myrling-main")
    bar.delegate = self
    bar.displayMode = .iconOnly
    bar.allowsUserCustomization = true
    bar.autosavesConfiguration = true
    window.toolbar = bar
    window.toolbarStyle = .unified
    window.titleVisibility = .hidden
    updateButton.target = self
    updateButton.action = #selector(updateNow(_:))
    updateButton.bezelStyle = .rounded
    updateButton.bezelColor = .controlAccentColor
    // the title bar takes an accessory's width from its frame, not from what is in it, and
    // gave a stack view none at all; wide enough here for "Updating…"
    let holder = NSView(frame: NSRect(x: 0, y: 0, width: 112, height: 32))
    updateButton.frame = NSRect(x: 4, y: 2, width: 96, height: 28)
    updateButton.autoresizingMask = [.minYMargin, .maxYMargin]
    holder.addSubview(updateButton)
    updateBar.view = holder
    updateBar.layoutAttribute = .trailing
    window.contentView = webView
    window.center()
    window.setFrameAutosaveName("Myrling")
    window.makeKeyAndOrderFront(nil)

    // always the copy in Application Support, never the one sealed inside the bundle
    load(store.livePage())
    NSApp.activate(ignoringOtherApps: true)

    // the update can wait: the window is up and drawable first, and nothing about
    // launching depends on the network being there at all
    DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in
      guard let self = self, UserDefaults.standard.bool(forKey: self.autoKey) else { return }
      self.runCheck(quiet: true)
    }
    // and again every few hours, so an app left open for days still hears about fixes.
    // The check is quiet and cheap: it downloads the page only when there is a new one.
    Timer.scheduledTimer(withTimeInterval: 6 * 60 * 60, repeats: true) { [weak self] _ in
      guard let self = self, UserDefaults.standard.bool(forKey: self.autoKey) else { return }
      self.runCheck(quiet: true)
    }
  }

  // a second ask while the first is still out would only get the same answer twice,
  // and with it a second Reload Now
  private var manualCheckOut = false
  @objc func checkForUpdates(_ sender: Any?) {
    guard !manualCheckOut else { return }
    manualCheckOut = true
    runCheck(quiet: false)
  }

  @objc func toggleAutoUpdate(_ sender: NSMenuItem) {
    let on = !UserDefaults.standard.bool(forKey: autoKey)
    UserDefaults.standard.set(on, forKey: autoKey)
    sender.state = on ? .on : .off
  }

  // A quiet check is the one that runs itself at launch: it keeps to the log unless it
  // has something to say. A check the user asked for answers either way.
  private func runCheck(quiet: Bool) {
    updater.check { [weak self] news, app in
      guard let self = self else { return }
      if !quiet { self.manualCheckOut = false }
      if case .failed(let why) = news { NSLog("Myrling: nothing updated (%@)", why) }
      if case .updated(let version) = news { NSLog("Myrling: page %@ is in place for next launch", version) }
      // a new app brings the newest page with it, so it is the one to offer
      if let app = app {
        self.showUpdate("Myrling " + app.version + " is ready. This puts it in place and reopens it; your sprites are kept.", app)
        if !quiet { self.offer(app) }
        return
      }
      switch news {
      case .current:
        if !quiet { self.tell("Myrling is up to date.", "This is page version " + self.store.version + ".") }
      case .updated(let version):
        self.showUpdate("A newer editor is ready. This loads it now; your sprites are kept.", nil)
        if quiet { self.sayInPage("A newer Myrling is ready. Press Update at the top right, or it will be there next time you open it.") }
        else { self.offerReload(version) }
      case .failed(let why):
        if !quiet { self.tell("Myrling could not check for updates.", why) }
      }
    }
  }

  private func showUpdate(_ tip: String, _ app: AppNews?) {
    if let app = app { waitingApp = app }
    updateButton.toolTip = tip
    if updateBar.parent == nil { window.addTitlebarAccessoryViewController(updateBar) }
  }
  private func hideUpdate() { if updateBar.parent != nil { updateBar.removeFromParent() } }

  // the one press: the new app if there is one, or the page already waiting in the cache
  @objc func updateNow(_ sender: Any?) {
    guard let app = waitingApp else { hideUpdate(); load(store.file); return }
    guard updateButton.isEnabled else { return }
    updateButton.isEnabled = false
    updateButton.title = "Updating…"
    let here = Bundle.main.bundleURL
    let target = AppInstaller.place(for: here)
    installer.install(app.version, at: target) { [weak self] result in
      guard let self = self else { return }
      do {
        let work = try result.get()
        if target != here {
          self.tell("Myrling " + app.version + " is in your Applications folder.",
                    "Open it from there from now on. The copy you were using is the old one and can go in the Trash.")
        }
        try AppInstaller.reopen(target, clearing: work)
        NSApp.terminate(nil)
      } catch {
        let why = (error as? AppInstaller.Trouble)?.why ?? error.localizedDescription
        NSLog("Myrling: could not install %@ (%@)", app.version, why)
        self.updateButton.isEnabled = true
        self.updateButton.title = "Update"
        let alert = NSAlert()
        alert.messageText = "Myrling could not update itself."
        alert.informativeText = "The reason given was: " + why + ". The copy you have is untouched. You can try again, or download it by hand."
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Open Download Page")
        if alert.runModal() == .alertSecondButtonReturn { NSWorkspace.shared.open(app.url) }
      }
    }
  }

  // the page has a status line of its own, so a quiet check speaks through that and
  // nowhere else. An older page that has no say() must not throw here. The words go in
  // as an argument, never pasted into the script, so nothing in them can run.
  private func sayInPage(_ words: String) {
    webView.callAsyncJavaScript("if (typeof say === 'function') say(words, 'good')",
                                arguments: ["words": words], in: nil, in: .page, completionHandler: nil)
  }

  private func tell(_ head: String, _ body: String) {
    let alert = NSAlert()
    alert.messageText = head
    alert.informativeText = body
    alert.addButton(withTitle: "OK")
    alert.runModal()
  }

  // updates wait for the next launch, because the user may be halfway through a drawing;
  // having asked for the check, though, they can have it now if they want it
  private func offerReload(_ version: String) {
    let alert = NSAlert()
    alert.messageText = "Myrling updated to " + version + "."
    alert.informativeText = "It will be ready next time you open it, or you can pick it up now. Your sprites are kept either way."
    alert.addButton(withTitle: "Reload Now")
    alert.addButton(withTitle: "Later")
    guard alert.runModal() == .alertFirstButtonReturn else { return }
    hideUpdate()
    load(store.file)
  }

  private func load(_ url: URL) {
    page = url
    webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
  }

  // asked for from the menu, so it answers; unasked, the Update button is all there is
  private func offer(_ app: AppNews) {
    let mine = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "?"
    let alert = NSAlert()
    alert.messageText = "Myrling " + app.version + " is out."
    alert.informativeText = "This copy is version " + mine + ". Myrling will close, put the new one in place and open again. Your sprites are kept."
    alert.addButton(withTitle: "Update Now")
    alert.addButton(withTitle: "Later")
    if alert.runModal() == .alertFirstButtonReturn { updateNow(nil) }
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { true }
  func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }

  // The page writes its kept work half a second after each change, and quitting takes
  // WebKit down without the beforeunload a browser tab would get, so a stroke made just
  // before Cmd+Q, or before the window was closed, was lost. Hand the page that event
  // first: its own handler writes only when something is waiting to be written.
  func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
    guard let webView = webView else { return .terminateNow }
    bridge.saveLinks()
    var answered = false
    // run loop timers, not the main queue: AppKit waits for the answer in a modal run
    // loop, and when the quit began inside a main-queue block that queue cannot drain
    func after(_ seconds: TimeInterval) {
      RunLoop.main.add(Timer(timeInterval: seconds, repeats: false) { _ in
        guard !answered else { return }
        answered = true
        sender.reply(toApplicationShouldTerminate: true)
      }, forMode: .common)
    }
    // and a moment after the page answers, for WebKit to carry what was written to disk
    webView.evaluateJavaScript("window.dispatchEvent(new Event('beforeunload')); true") { _, _ in after(0.3) }
    // a page that never answers must not keep the app from quitting
    after(3)
    return .terminateLater
  }

  // a fresh page starts without the old page's file grants, and asks for its own back
  func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) { bridge.forget() }

  // if WebKit's page process dies (memory, a crash), the window would sit blank until
  // relaunched; the kept work is in the page's store, so loading it again brings it back
  // (once in a while: a page that takes its process down as it loads must not loop)
  private var lastRevival = Date.distantPast
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    NSLog("Myrling: the page's process ended")
    guard let page = page, Date().timeIntervalSince(lastRevival) > 30 else { return }
    lastRevival = Date()
    load(page)
  }

  // the plain <input type=file>, the page's fallback when the bridge is missing
  func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
               initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
    let panel = NSOpenPanel()
    panel.allowsMultipleSelection = parameters.allowsMultipleSelection
    panel.canChooseDirectories = parameters.allowsDirectories
    panel.allowedContentTypes = [.png, .zip]
    if let d = UserDefaults.standard.string(forKey: "myrlingLastDir") { panel.directoryURL = URL(fileURLWithPath: d) }
    panel.begin { resp in
      if resp == .OK, let first = panel.urls.first {
        UserDefaults.standard.set(first.deletingLastPathComponent().path, forKey: "myrlingLastDir")
      }
      completionHandler(resp == .OK ? panel.urls : nil)
    }
  }

  // Export frames clicks <a download> links; WebKit hands those over as downloads.
  // Otherwise the window only ever shows the editor page: anywhere else a link or a
  // stray drop might lead would get the bridge and every file the page was granted, so
  // web links open in the browser instead and anything else goes nowhere.
  func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
               decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    if navigationAction.shouldPerformDownload { decisionHandler(.download); return }
    guard navigationAction.targetFrame?.isMainFrame ?? true, let url = navigationAction.request.url else {
      decisionHandler(.allow); return
    }
    if url.isFileURL, let page = page, url.standardizedFileURL.path == page.standardizedFileURL.path {
      decisionHandler(.allow); return
    }
    if ["https", "http", "mailto"].contains(url.scheme?.lowercased() ?? "") { NSWorkspace.shared.open(url) }
    decisionHandler(.cancel)
  }
  func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
    download.delegate = self
  }
  func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
    let dir = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first!
    var url = dir.appendingPathComponent(suggestedFilename)
    let base = url.deletingPathExtension().lastPathComponent
    let ext = url.pathExtension.isEmpty ? "" : "." + url.pathExtension
    var n = 1
    while FileManager.default.fileExists(atPath: url.path) {
      url = dir.appendingPathComponent("\(base) (\(n))\(ext)")
      n += 1
    }
    completionHandler(url)
  }

  // the menu bar drives the page: each item just presses the page's own controls
  private func pageItem(_ menu: NSMenu, _ title: String, _ js: String, _ key: String = "",
                        pageHasKey: Bool = false) {
    let item = NSMenuItem(title: title, action: #selector(runPageAction(_:)), keyEquivalent: key)
    item.target = self
    item.representedObject = js
    item.tag = pageHasKey ? 1 : 0
    menu.addItem(item)
  }
  // The page takes Cmd with =, - and 0 itself, from anywhere, text boxes included, so a
  // key press must never zoom here as well; a page that let the key go on past it used
  // to zoom two steps. For those items the menu stands aside when its own key equivalent
  // is what chose it, and acts when it was chosen any other way (clicked).
  @objc func runPageAction(_ sender: NSMenuItem) {
    if sender.tag == 1, let ev = NSApp.currentEvent, ev.type == .keyDown, ev.modifierFlags.contains(.command),
       ev.charactersIgnoringModifiers == sender.keyEquivalent { return }
    if let js = sender.representedObject as? String { webView.evaluateJavaScript(js) }
  }

  func buildMenu() -> NSMenu {
    let main = NSMenu()
    let appItem = NSMenuItem(); main.addItem(appItem)
    let appMenu = NSMenu()
    appMenu.addItem(withTitle: "About Myrling",
                    action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
    appMenu.addItem(.separator())
    let check = NSMenuItem(title: "Check for Updates…", action: #selector(checkForUpdates(_:)), keyEquivalent: "")
    check.target = self
    appMenu.addItem(check)
    let auto = NSMenuItem(title: "Check for Updates Automatically",
                          action: #selector(toggleAutoUpdate(_:)), keyEquivalent: "")
    auto.target = self
    auto.state = UserDefaults.standard.bool(forKey: autoKey) ? .on : .off
    appMenu.addItem(auto)
    appMenu.addItem(.separator())
    pageItem(appMenu, "Settings…", "EDITOR.showKeys()", ",")
    appMenu.addItem(.separator())
    appMenu.addItem(withTitle: "Hide Myrling", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
    let others = appMenu.addItem(withTitle: "Hide Others",
                                 action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
    others.keyEquivalentModifierMask = [.command, .option]
    appMenu.addItem(withTitle: "Show All",
                    action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
    appMenu.addItem(.separator())
    appMenu.addItem(withTitle: "Quit Myrling",
                    action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
    appItem.submenu = appMenu
    // cut, copy, paste for the name boxes. No Undo item: Cmd+Z belongs to the page.
    let editItem = NSMenuItem(); main.addItem(editItem)
    let edit = NSMenu(title: "Edit")
    edit.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
    edit.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
    edit.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
    edit.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
    editItem.submenu = edit
    let imageItem = NSMenuItem(); main.addItem(imageItem)
    let image = NSMenu(title: "Image")
    pageItem(image, "Canvas Size…", "EDITOR.image.size()")
    pageItem(image, "Crop to Selection", "EDITOR.image.crop()")
    pageItem(image, "Trim Empty Edges", "EDITOR.image.trim()")
    image.addItem(.separator())
    pageItem(image, "Flip Left–Right", "EDITOR.image.flipH()")
    pageItem(image, "Flip Top–Bottom", "EDITOR.image.flipV()")
    pageItem(image, "Rotate 90° Clockwise", "EDITOR.image.rotate()")
    pageItem(image, "Change Colours…", "EDITOR.image.colours()")
    image.addItem(.separator())
    pageItem(image, "Tilesheet Grid…", "EDITOR.image.sheet()")
    pageItem(image, "Split Sheet into Sprites…", "EDITOR.image.split()")
    pageItem(image, "Add Sprites to a Sheet…", "EDITOR.image.add()")
    imageItem.submenu = image
    let viewItem = NSMenuItem(); main.addItem(viewItem)
    let view = NSMenu(title: "View")
    pageItem(view, "Grid", "document.getElementById('bGrid').click()")
    pageItem(view, "Guides", "document.getElementById('bGuides').click()")
    pageItem(view, "Onion Skin", "document.getElementById('bOnion').click()")
    view.addItem(.separator())
    pageItem(view, "Zoom In", "document.getElementById('zIn').click()", "=", pageHasKey: true)
    pageItem(view, "Zoom Out", "document.getElementById('zOut').click()", "-", pageHasKey: true)
    pageItem(view, "Fit", "EDITOR.fitView()", "0", pageHasKey: true)
    viewItem.submenu = view
    // Close is Cmd+W as everywhere else; with one window it quits, which saves first
    let windowItem = NSMenuItem(); main.addItem(windowItem)
    let window = NSMenu(title: "Window")
    window.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
    window.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
    window.addItem(.separator())
    window.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
    windowItem.submenu = window
    NSApp.windowsMenu = window
    return main
  }
}
