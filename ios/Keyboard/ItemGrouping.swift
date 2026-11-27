import Foundation

private let kindOrder = ["diagnosis", "medication", "allergy", "followup", "freetext"]

/// Groups items by kind in a fixed order. Unknown kinds go to a final "other" group, never dropped.
func groupItems(_ items: [KeyboardItem]) -> [(kind: String, items: [KeyboardItem])] {
    var groups: [(kind: String, items: [KeyboardItem])] = []
    for kind in kindOrder {
        let matching = items.filter { $0.kind == kind }
        if !matching.isEmpty { groups.append((kind: kind, items: matching)) }
    }
    let others = items.filter { !kindOrder.contains($0.kind) }
    if !others.isEmpty { groups.append((kind: "other", items: others)) }
    return groups
}
