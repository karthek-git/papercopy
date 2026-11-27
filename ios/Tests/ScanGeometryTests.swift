import XCTest
#if canImport(PaperToPCCore)
@testable import PaperToPCCore
#elseif canImport(PaperToPC)
@testable import PaperToPC
#endif

final class ScanGeometryTests: XCTestCase {
    func testAPortraitPageIsScaledToTheMaxEdge() {
        let size = ScanGeometry.scaledSize(width: 3072, height: 4096, maxEdge: 2000)
        XCTAssertEqual(size.width, 1500)
        XCTAssertEqual(size.height, 2000)
    }

    func testALandscapePageScalesTheWidth() {
        let size = ScanGeometry.scaledSize(width: 4096, height: 3072, maxEdge: 2000)
        XCTAssertEqual(size.width, 2000)
        XCTAssertEqual(size.height, 1500)
    }

    func testASmallerPageIsNeverUpscaled() {
        let size = ScanGeometry.scaledSize(width: 1200, height: 1600, maxEdge: 2000)
        XCTAssertEqual(size.width, 1200)
        XCTAssertEqual(size.height, 1600)
    }

    func testAPageExactlyAtTheLimitIsUnchanged() {
        let size = ScanGeometry.scaledSize(width: 1500, height: 2000, maxEdge: 2000)
        XCTAssertEqual(size.width, 1500)
        XCTAssertEqual(size.height, 2000)
    }

    func testAZeroOrNegativeMaxEdgeMeansUnscaled() {
        for maxEdge in [0, -5] {
            let size = ScanGeometry.scaledSize(width: 3072, height: 4096, maxEdge: maxEdge)
            XCTAssertEqual(size.width, 3072)
            XCTAssertEqual(size.height, 4096)
        }
    }

    func testRoundsToWholePixelsAndNeverReturnsZero() {
        let rounded = ScanGeometry.scaledSize(width: 3000, height: 4001, maxEdge: 2000)
        XCTAssertEqual(rounded.width, 1500)
        XCTAssertEqual(rounded.height, 2000)
        let thin = ScanGeometry.scaledSize(width: 1, height: 10000, maxEdge: 2000)
        XCTAssertEqual(thin.width, 1)
        XCTAssertEqual(thin.height, 2000)
    }
}
