import WebKit

/// Receives `window.webkit.messageHandlers.keyboardBridge.postMessage(...)` from the web app
/// and keeps the keyboard's shared store in sync. Anything malformed is ignored.
final class KeyboardBridge: NSObject, WKScriptMessageHandler {
    static let name = "keyboardBridge"

    private let store: SharedStore
    private let allowedHost: String?

    init(store: SharedStore, allowedHost: String?) {
        self.store = store
        self.allowedHost = allowedHost
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        // Only our own server may talk to the keyboard.
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.host == allowedHost else { return }
        switch BridgeMessage.parse(message.body) {
        case .some(.set(let items, let expiresAt)):
            try? store.save(items, expiresAt: expiresAt)
        case .some(.clear):
            store.clear()
        case .none:
            break
        }
    }
}
