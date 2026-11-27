import UIKit
import WebKit

enum AppConfig {
    /// HTTPS address of the Paper-to-PC server (the same address as PUBLIC_URL), pointing at phone.html.
    static let startURL = URL(string: "https://192.168.0.10:3000/phone.html")!
}

/// Hosts the web app. Nothing is persisted by the web view; the only data kept on the phone is
/// what the doctor explicitly sends to the keyboard, and it expires.
final class WebViewController: UIViewController, WKNavigationDelegate {
    private var webView: WKWebView!
    private var bridge: KeyboardBridge?
    private var scanner: DocumentScannerBridge?

    override func loadView() {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.allowsInlineMediaPlayback = true

        if let container = SharedConfig.containerURL {
            let store = SharedStore(containerURL: container)
            let bridge = KeyboardBridge(store: store, allowedHost: AppConfig.startURL.host)
            configuration.userContentController.add(bridge, name: KeyboardBridge.name)
            self.bridge = bridge
        }

        let scanner = DocumentScannerBridge(presenter: self, allowedHost: AppConfig.startURL.host)
        configuration.userContentController.addScriptMessageHandler(scanner, contentWorld: .page, name: DocumentScannerBridge.name)
        self.scanner = scanner

        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
        view = webView
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        webView.load(URLRequest(url: AppConfig.startURL))
    }

    func webView(_ webView: WKWebView,
                 decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        // Stay on our own server.
        if let url = navigationAction.request.url, url.host == AppConfig.startURL.host {
            decisionHandler(.allow)
        } else {
            decisionHandler(.cancel)
        }
    }
}
