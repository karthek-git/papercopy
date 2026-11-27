import UIKit

/// Custom keyboard: shows the items the doctor sent from the web app; a tap inserts the text
/// into whatever field is focused in any app.
final class KeyboardViewController: UIInputViewController {
    private let sectionControl = UISegmentedControl()
    private let globeButton = UIButton(type: .system)
    private let scrollView = UIScrollView()
    private let stack = UIStackView()
    private let emptyLabel = UILabel()

    private var groups: [(kind: String, items: [KeyboardItem])] = []

    private static let titles = [
        "diagnosis": "Diagnoses", "medication": "Medications", "allergy": "Allergies",
        "followup": "Follow-ups", "freetext": "Other", "other": "Other",
    ]

    override func viewDidLoad() {
        super.viewDidLoad()
        buildLayout()
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        reload()
    }

    override func viewWillLayoutSubviews() {
        globeButton.isHidden = !needsInputModeSwitchKey
        super.viewWillLayoutSubviews()
    }

    // MARK: - Layout

    private func buildLayout() {
        view.heightAnchor.constraint(equalToConstant: 260).isActive = true

        sectionControl.addTarget(self, action: #selector(sectionChanged), for: .valueChanged)
        globeButton.setImage(UIImage(systemName: "globe"), for: .normal)
        globeButton.addTarget(self, action: #selector(handleInputModeList(from:with:)), for: .allTouchEvents)

        let topBar = UIStackView(arrangedSubviews: [globeButton, sectionControl])
        topBar.axis = .horizontal
        topBar.spacing = 8
        topBar.translatesAutoresizingMaskIntoConstraints = false

        stack.axis = .vertical
        stack.spacing = 6
        stack.translatesAutoresizingMaskIntoConstraints = false
        scrollView.translatesAutoresizingMaskIntoConstraints = false
        scrollView.addSubview(stack)

        emptyLabel.text = "No items. Open Paper-to-PC and tap Send to keyboard."
        emptyLabel.textAlignment = .center
        emptyLabel.numberOfLines = 0
        emptyLabel.textColor = .secondaryLabel
        emptyLabel.translatesAutoresizingMaskIntoConstraints = false

        view.addSubview(topBar)
        view.addSubview(scrollView)
        view.addSubview(emptyLabel)

        NSLayoutConstraint.activate([
            topBar.topAnchor.constraint(equalTo: view.topAnchor, constant: 6),
            topBar.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 8),
            topBar.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -8),
            scrollView.topAnchor.constraint(equalTo: topBar.bottomAnchor, constant: 6),
            scrollView.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 8),
            scrollView.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -8),
            scrollView.bottomAnchor.constraint(equalTo: view.bottomAnchor, constant: -6),
            stack.topAnchor.constraint(equalTo: scrollView.contentLayoutGuide.topAnchor),
            stack.bottomAnchor.constraint(equalTo: scrollView.contentLayoutGuide.bottomAnchor),
            stack.leadingAnchor.constraint(equalTo: scrollView.frameLayoutGuide.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: scrollView.frameLayoutGuide.trailingAnchor),
            emptyLabel.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            emptyLabel.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            emptyLabel.leadingAnchor.constraint(greaterThanOrEqualTo: view.leadingAnchor, constant: 24),
            emptyLabel.trailingAnchor.constraint(lessThanOrEqualTo: view.trailingAnchor, constant: -24),
        ])
    }

    // MARK: - Data

    private func reload() {
        let items: [KeyboardItem]
        if let container = SharedConfig.containerURL {
            items = SharedStore(containerURL: container).load()
        } else {
            items = []
        }
        groups = groupItems(items)

        sectionControl.removeAllSegments()
        for (index, group) in groups.enumerated() {
            sectionControl.insertSegment(withTitle: Self.titles[group.kind] ?? "Other", at: index, animated: false)
        }
        let hasItems = !groups.isEmpty
        sectionControl.isHidden = !hasItems
        scrollView.isHidden = !hasItems
        emptyLabel.isHidden = hasItems
        if hasItems {
            sectionControl.selectedSegmentIndex = 0
            showSection(0)
        }
    }

    @objc private func sectionChanged() {
        showSection(sectionControl.selectedSegmentIndex)
    }

    private func showSection(_ index: Int) {
        stack.arrangedSubviews.forEach { $0.removeFromSuperview() }
        guard groups.indices.contains(index) else { return }
        for item in groups[index].items {
            var configuration = UIButton.Configuration.filled()
            configuration.title = item.label
            configuration.baseBackgroundColor = .systemBackground
            configuration.baseForegroundColor = .label
            let button = UIButton(configuration: configuration, primaryAction: UIAction { [weak self] _ in
                self?.textDocumentProxy.insertText(item.text)
            })
            button.contentHorizontalAlignment = .leading
            stack.addArrangedSubview(button)
        }
    }
}
