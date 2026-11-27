import XCTest
#if canImport(PaperToPCCore)
@testable import PaperToPCCore
#elseif canImport(PaperToPC)
@testable import PaperToPC
#endif

final class SharedStoreTests: XCTestCase {
    private var dir: URL!
    private var clock: Date!

    override func setUpWithError() throws {
        dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        clock = Date(timeIntervalSince1970: 1_800_000_000)
    }

    override func tearDownWithError() throws {
        try? FileManager.default.removeItem(at: dir)
    }

    private func makeStore() -> SharedStore {
        SharedStore(containerURL: dir, now: { self.clock })
    }

    private let items = [
        KeyboardItem(id: "m1", kind: "medication", label: "Apixaban", text: "Apixaban 2.5 mg, 1-0-1-0 (changed: 5 mg -> 2.5 mg)"),
        KeyboardItem(id: "a1", kind: "allergy", label: "Kontrastmittel", text: "Allergy: Jodhaltiges Kontrastmittel"),
    ]

    func testSaveThenLoadReturnsTheSameItems() throws {
        let store = makeStore()
        try store.save(items, expiresAt: clock.addingTimeInterval(900))
        XCTAssertEqual(store.load(), items)
    }

    func testLoadAfterExpiryReturnsEmptyAndDeletesTheFile() throws {
        let store = makeStore()
        try store.save(items, expiresAt: clock.addingTimeInterval(900))
        clock = clock.addingTimeInterval(901)
        XCTAssertEqual(store.load(), [])
        XCTAssertFalse(FileManager.default.fileExists(atPath: store.fileURL.path))
    }

    func testTheExactExpiryInstantCountsAsExpired() throws {
        let store = makeStore()
        let expiry = clock.addingTimeInterval(900)
        try store.save(items, expiresAt: expiry)
        clock = expiry
        XCTAssertEqual(store.load(), [])
    }

    func testLoadOfACorruptedFileReturnsEmpty() throws {
        let store = makeStore()
        try Data("not json".utf8).write(to: store.fileURL)
        XCTAssertEqual(store.load(), [])
        XCTAssertFalse(FileManager.default.fileExists(atPath: store.fileURL.path))
    }

    func testLoadWithNoFileReturnsEmpty() {
        XCTAssertEqual(makeStore().load(), [])
    }

    func testClearRemovesTheFile() throws {
        let store = makeStore()
        try store.save(items, expiresAt: clock.addingTimeInterval(900))
        store.clear()
        XCTAssertFalse(FileManager.default.fileExists(atPath: store.fileURL.path))
        XCTAssertEqual(store.load(), [])
    }

    func testSaveReplacesEarlierItems() throws {
        let store = makeStore()
        try store.save(items, expiresAt: clock.addingTimeInterval(900))
        try store.save([items[0]], expiresAt: clock.addingTimeInterval(900))
        XCTAssertEqual(store.load(), [items[0]])
    }
}
