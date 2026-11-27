import Foundation

enum BridgeCommand: Equatable {
    case set(items: [KeyboardItem], expiresAt: Date)
    case clear
}

/// Parses and validates what the web page posts to the `keyboardBridge` handler.
/// Pure Foundation so it can be tested without WebKit.
enum BridgeMessage {
    static let maxItems = 200
    static let maxTextLength = 2000
    /// The web page asks for 15 minutes; never keep data on the phone longer than an hour.
    static let maxTTL: TimeInterval = 3600

    static func parse(_ body: Any, now: Date = Date()) -> BridgeCommand? {
        guard let dict = body as? [String: Any], let type = dict["type"] as? String else { return nil }
        switch type {
        case "clear":
            return .clear
        case "set":
            guard let raw = dict["items"] as? [[String: Any]], raw.count <= maxItems,
                  let expiresString = dict["expiresAt"] as? String,
                  let expiresAt = parseDate(expiresString) else { return nil }
            var items: [KeyboardItem] = []
            for entry in raw {
                guard let id = entry["id"] as? String, !id.isEmpty,
                      let kind = entry["kind"] as? String,
                      let label = entry["label"] as? String,
                      let text = entry["text"] as? String,
                      text.count <= maxTextLength else { return nil }
                items.append(KeyboardItem(id: id, kind: kind, label: label, text: text))
            }
            guard expiresAt > now else { return nil }
            return .set(items: items, expiresAt: min(expiresAt, now.addingTimeInterval(maxTTL)))
        default:
            return nil
        }
    }

    private static func parseDate(_ string: String) -> Date? {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = formatter.date(from: string) { return date }
        formatter.formatOptions = [.withInternetDateTime]
        return formatter.date(from: string)
    }
}
