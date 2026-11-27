import XCTest
#if canImport(PaperToPCCore)
@testable import PaperToPCCore
#elseif canImport(PaperToPC)
@testable import PaperToPC
#endif

final class BridgeMessageTests: XCTestCase {
    private let now = Date(timeIntervalSince1970: 1_800_000_000)

    private func iso(_ offset: TimeInterval) -> String {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f.string(from: now.addingTimeInterval(offset))
    }

    private func item(_ id: String = "m1", text: String = "Apixaban 2.5 mg") -> [String: Any] {
        ["id": id, "kind": "medication", "label": "Apixaban", "text": text]
    }

    func testClearParses() {
        XCTAssertEqual(BridgeMessage.parse(["type": "clear"], now: now), .clear)
    }

    func testValidSetParses() {
        let body: [String: Any] = ["type": "set", "items": [item()], "expiresAt": iso(900)]
        guard case let .set(items, expiresAt)? = BridgeMessage.parse(body, now: now) else { return XCTFail("expected set") }
        XCTAssertEqual(items, [KeyboardItem(id: "m1", kind: "medication", label: "Apixaban", text: "Apixaban 2.5 mg")])
        XCTAssertEqual(expiresAt.timeIntervalSince(now), 900, accuracy: 1)
    }

    func testAnExpiryFurtherThanOneHourIsClamped() {
        let body: [String: Any] = ["type": "set", "items": [item()], "expiresAt": iso(86_400)]
        guard case let .set(_, expiresAt)? = BridgeMessage.parse(body, now: now) else { return XCTFail("expected set") }
        XCTAssertEqual(expiresAt.timeIntervalSince(now), 3600, accuracy: 1)
    }

    func testMalformedMessagesAreRejected() {
        XCTAssertNil(BridgeMessage.parse("hello", now: now))
        XCTAssertNil(BridgeMessage.parse(["type": "explode"], now: now))
        XCTAssertNil(BridgeMessage.parse(["type": "set"], now: now))
        XCTAssertNil(BridgeMessage.parse(["type": "set", "items": [["id": "m1"]], "expiresAt": iso(900)], now: now))
        XCTAssertNil(BridgeMessage.parse(["type": "set", "items": [item()], "expiresAt": "tomorrow"], now: now))
    }

    func testAnAlreadyExpiredSetIsRejected() {
        XCTAssertNil(BridgeMessage.parse(["type": "set", "items": [item()], "expiresAt": iso(-1)], now: now))
    }

    func testMoreThan200ItemsAreRejected() {
        let many = (0..<201).map { item("m\($0)") }
        XCTAssertNil(BridgeMessage.parse(["type": "set", "items": many, "expiresAt": iso(900)], now: now))
    }

    func testTextOver2000CharactersIsRejected() {
        let long = String(repeating: "x", count: 2001)
        XCTAssertNil(BridgeMessage.parse(["type": "set", "items": [item(text: long)], "expiresAt": iso(900)], now: now))
    }

    func testEmptyItemListIsAllowed() {
        let body: [String: Any] = ["type": "set", "items": [[String: Any]](), "expiresAt": iso(900)]
        guard case let .set(items, _)? = BridgeMessage.parse(body, now: now) else { return XCTFail("expected set") }
        XCTAssertTrue(items.isEmpty)
    }
}
