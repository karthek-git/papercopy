# Keyboard extension: required settings

Target: **Custom Keyboard Extension** (Xcode: File > New > Target > Custom Keyboard Extension).

`Info.plist` of the extension (inside `NSExtension` and its attributes):

| Key | Value |
|---|---|
| `NSExtensionPointIdentifier` | `com.apple.keyboard-service` |
| `NSExtensionPrincipalClass` | `$(PRODUCT_MODULE_NAME).KeyboardViewController` |
| `NSExtensionAttributes` > `IsASCIICapable` | `NO` |
| `NSExtensionAttributes` > `PrimaryLanguage` | `de-DE` (or `en-US`) |
| `NSExtensionAttributes` > `RequestsOpenAccess` | `NO` (Full Access is not needed; see below) |

## App Group (both the app target and the keyboard target)

1. Signing & Capabilities > **+ Capability** > App Groups on both targets.
2. Use the same id on both, and put the same id in `SharedConfig.appGroupID` (`ios/Shared/SharedStore.swift`).
   The default `group.com.example.paper2pc` must be replaced with your bundle prefix.

## Files each target must compile

- App target: `Shared/SharedStore.swift`, `Shared/BridgeMessage.swift`, `App/*.swift`.
- Keyboard target: `Shared/SharedStore.swift`, `Keyboard/ItemGrouping.swift`, `Keyboard/KeyboardViewController.swift`.

## To verify on a real iPhone (not verified when this was written)

- Keyboard enabled in Settings > General > Keyboard > Keyboards.
- It can read the App Group container **with Full Access off**. If iOS blocks this, set
  `RequestsOpenAccess` to `YES`, tell the user why, and record the finding.
- A tap inserts text in Notes, Mail and a text field in the hospital app.
- After expiry (or "Clear keyboard" in the web app), the chips are gone.
