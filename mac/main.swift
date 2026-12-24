import Cocoa

// The Mac shell around Myrling. One window, one WKWebView, and the
// same index.html that runs in a browser, unchanged. The only native work is the part
// WebKit cannot do itself:
//
//  - Save over. WebKit has no File System Access API, so mac/bridge.js fills in
//    showOpenFilePicker and the handles it returns, and talks to BridgeHandler here to
//    show the real open panel and write the real files.
//  - Export frames. The page saves through <a download> links, which WebKit hands over
//    as WKDownloads; they land in ~/Downloads like a browser would put them.
//  - The plain file input, used when the bridge is not there, needs runOpenPanelWith.
//  - Keeping up to date. Nearly everything Myrling ships is a change to index.html, so
//    the app keeps its own copy of that one file and refreshes it from GitHub Pages.
//
// Bridge.swift    what the page may ask for: files, folders, PixelLab
// Keychain.swift  the PixelLab key
// Update.swift    a newer page, and whether it is really ours
// Install.swift   a newer app, and whether it is really ours
// Window.swift    the window, the menus and the toolbar

let app = NSApplication.shared
// the app looks after its own page unless the user says otherwise; the menu is built
// below and reads this, so it has to be settled first
UserDefaults.standard.register(defaults: ["myrlingAutoUpdate": true])
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.mainMenu = delegate.buildMenu()
app.run()
