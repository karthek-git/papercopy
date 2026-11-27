import Foundation

enum ScanGeometry {
    /// Scales a page so its longest edge is at most `maxEdge`. Keeps the aspect ratio, never upscales,
    /// never returns a zero side, and leaves the size alone for a non-positive `maxEdge`.
    static func scaledSize(width: Int, height: Int, maxEdge: Int) -> (width: Int, height: Int) {
        guard width > 0, height > 0, maxEdge > 0 else { return (width, height) }
        let longest = max(width, height)
        guard longest > maxEdge else { return (width, height) }
        let scale = Double(maxEdge) / Double(longest)
        return (
            max(1, Int((Double(width) * scale).rounded())),
            max(1, Int((Double(height) * scale).rounded()))
        )
    }
}
