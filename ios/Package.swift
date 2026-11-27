// swift-tools-version:5.9
// Convenience package so the pure-logic code and its tests run without the Xcode app project:
//   cd ios && swift test
// The Xcode app and keyboard targets compile the same source files directly.
import PackageDescription

let package = Package(
    name: "PaperToPCCore",
    platforms: [.iOS(.v15), .macOS(.v12)],
    products: [.library(name: "PaperToPCCore", targets: ["PaperToPCCore"])],
    targets: [
        .target(
            name: "PaperToPCCore",
            path: ".",
            exclude: [
                "README.md",
                "App",
                "Tests",
                "Keyboard/KeyboardViewController.swift",
                "Keyboard/Info.plist.notes.md",
            ],
            sources: [
                "Shared/SharedStore.swift",
                "Shared/BridgeMessage.swift",
                "Shared/ScanGeometry.swift",
                "Keyboard/ItemGrouping.swift",
            ]
        ),
        .testTarget(name: "PaperToPCCoreTests", dependencies: ["PaperToPCCore"], path: "Tests"),
    ]
)
