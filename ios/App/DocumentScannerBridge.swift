import UIKit
import VisionKit
import WebKit

/// Lets the web app open Apple's document scanner (automatic capture, edge detection, perspective
/// correction, multi-page) and get the pages back as JPEGs.
///
/// JavaScript: `await window.webkit.messageHandlers.documentScanner.postMessage({type: "scan", maxEdge: 2000})`
/// resolves with `[{mediaType: "image/jpeg", data: "<base64>"}]` (empty when the user cancels) and rejects
/// with a message when scanning is not possible. Every request is answered exactly once.
final class DocumentScannerBridge: NSObject, WKScriptMessageHandlerWithReply, VNDocumentCameraViewControllerDelegate {
    static let name = "documentScanner"
    private static let maxPages = 20
    private static let defaultMaxEdge = 2000

    private weak var presenter: UIViewController?
    private let allowedHost: String?
    private var pendingReply: ((Any?, String?) -> Void)?
    private var maxEdge = DocumentScannerBridge.defaultMaxEdge

    init(presenter: UIViewController, allowedHost: String?) {
        self.presenter = presenter
        self.allowedHost = allowedHost
    }

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        // Only our own server may open the scanner.
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.host == allowedHost else {
            replyHandler(nil, "Not allowed")
            return
        }
        guard let body = message.body as? [String: Any], body["type"] as? String == "scan" else {
            replyHandler(nil, "Unknown request")
            return
        }
        guard pendingReply == nil else {
            replyHandler(nil, "A scan is already in progress")
            return
        }
        guard VNDocumentCameraViewController.isSupported, let presenter = presenter else {
            replyHandler(nil, "Scanning is not supported on this device")
            return
        }
        let requested = (body["maxEdge"] as? Int) ?? Self.defaultMaxEdge
        maxEdge = min(max(requested, 500), 4000)
        pendingReply = replyHandler

        let scanner = VNDocumentCameraViewController()
        scanner.delegate = self
        presenter.present(scanner, animated: true)
    }

    // MARK: - VNDocumentCameraViewControllerDelegate

    func documentCameraViewController(_ controller: VNDocumentCameraViewController,
                                      didFinishWith scan: VNDocumentCameraScan) {
        controller.dismiss(animated: true)
        var pages: [[String: String]] = []
        for index in 0..<min(scan.pageCount, Self.maxPages) {
            guard let data = Self.jpegData(scan.imageOfPage(at: index), maxEdge: maxEdge) else { continue }
            pages.append(["mediaType": "image/jpeg", "data": data.base64EncodedString()])
        }
        reply(pages, nil)
    }

    func documentCameraViewControllerDidCancel(_ controller: VNDocumentCameraViewController) {
        controller.dismiss(animated: true)
        reply([[String: String]](), nil)
    }

    func documentCameraViewController(_ controller: VNDocumentCameraViewController,
                                      didFailWithError error: Error) {
        controller.dismiss(animated: true)
        reply(nil, "The scanner failed: \(error.localizedDescription)")
    }

    // MARK: - Helpers

    private func reply(_ value: Any?, _ error: String?) {
        let handler = pendingReply
        pendingReply = nil
        handler?(value, error)
    }

    static func jpegData(_ image: UIImage, maxEdge: Int) -> Data? {
        let pixelWidth = Int(image.size.width * image.scale)
        let pixelHeight = Int(image.size.height * image.scale)
        let target = ScanGeometry.scaledSize(width: pixelWidth, height: pixelHeight, maxEdge: maxEdge)
        let size = CGSize(width: target.width, height: target.height)
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        let resized = UIGraphicsImageRenderer(size: size, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: size))
        }
        return resized.jpegData(compressionQuality: 0.85)
    }
}
