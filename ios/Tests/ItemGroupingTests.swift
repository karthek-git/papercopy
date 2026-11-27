import XCTest
#if canImport(PaperToPCCore)
@testable import PaperToPCCore
#elseif canImport(PaperToPC)
@testable import PaperToPC
#endif

final class ItemGroupingTests: XCTestCase {
    private func item(_ id: String, _ kind: String) -> KeyboardItem {
        KeyboardItem(id: id, kind: kind, label: id, text: id)
    }

    func testSectionsComeBackInTheFixedOrder() {
        let groups = groupItems([item("t1", "freetext"), item("m1", "medication"), item("d1", "diagnosis"), item("a1", "allergy"), item("f1", "followup")])
        XCTAssertEqual(groups.map { $0.kind }, ["diagnosis", "medication", "allergy", "followup", "freetext"])
    }

    func testEmptySectionsAreOmitted() {
        let groups = groupItems([item("m1", "medication")])
        XCTAssertEqual(groups.map { $0.kind }, ["medication"])
    }

    func testOrderInsideASectionIsPreserved() {
        let groups = groupItems([item("m2", "medication"), item("d1", "diagnosis"), item("m1", "medication")])
        XCTAssertEqual(groups.first { $0.kind == "medication" }?.items.map { $0.id }, ["m2", "m1"])
    }

    func testAnUnknownKindGoesToAFinalOtherSection() {
        let groups = groupItems([item("x1", "mystery"), item("m1", "medication")])
        XCTAssertEqual(groups.map { $0.kind }, ["medication", "other"])
        XCTAssertEqual(groups.last?.items.map { $0.id }, ["x1"])
    }

    func testNoItemsGivesNoGroups() {
        XCTAssertTrue(groupItems([]).isEmpty)
    }
}
