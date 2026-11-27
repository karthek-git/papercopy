import Foundation

/// One tappable item for the keyboard. Contains no patient name or date of birth.
struct KeyboardItem: Codable, Equatable {
    let id: String
    let kind: String
    let label: String
    let text: String
}

/// Settings shared by the app and the keyboard extension.
enum SharedConfig {
    /// Replace `com.example` with your bundle prefix (and enable the same App Group on both targets).
    static let appGroupID = "group.com.example.paper2pc"
    static let fileName = "keyboard-items.json"

    static var containerURL: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupID)
    }
}

private struct Envelope: Codable {
    let expiresAt: Date
    let items: [KeyboardItem]
}

/// Holds the items the keyboard may show, in the App Group container, until they expire.
final class SharedStore {
    let fileURL: URL
    private let now: () -> Date

    init(containerURL: URL, now: @escaping () -> Date = Date.init) {
        self.fileURL = containerURL.appendingPathComponent(SharedConfig.fileName)
        self.now = now
    }

    func save(_ items: [KeyboardItem], expiresAt: Date) throws {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        let data = try encoder.encode(Envelope(expiresAt: expiresAt, items: items))
        var options: Data.WritingOptions = [.atomic]
        #if os(iOS)
        options.insert(.completeFileProtection)
        #endif
        try data.write(to: fileURL, options: options)
    }

    /// Returns the items, or `[]` (and deletes the file) when they expired or the file is unreadable.
    func load() -> [KeyboardItem] {
        guard let data = try? Data(contentsOf: fileURL) else { return [] }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        guard let envelope = try? decoder.decode(Envelope.self, from: data) else {
            clear()
            return []
        }
        if now() >= envelope.expiresAt {
            clear()
            return []
        }
        return envelope.items
    }

    func clear() {
        try? FileManager.default.removeItem(at: fileURL)
    }
}
