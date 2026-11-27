# iOS shell and keyboard (Stage 2)

These Swift files were written on a Linux machine and have **not been compiled or run**. Treat the first
build as the first test. The web app works without any of this (copy per item and the PC page).

## What it is

- **App**: a thin `WKWebView` that loads the Paper-to-PC web app and exposes one message handler,
  `keyboardBridge`. When the doctor taps "Send selected to keyboard", the page posts the selected items;
  the app stores them in an **App Group** container with an expiry (15 minutes by default, never more than
  an hour). The web view keeps no cookies or cache (`nonPersistent` data store).
- **Keyboard extension**: shows those items grouped by type; tapping one inserts its text into the focused
  field of any app. Expired or cleared items disappear.

## Setup (on a Mac)

1. In Xcode create an iOS **App** project named `PaperToPC` inside this `ios/` folder (UIKit, Swift,
   storyboard-less). Delete the template view controller.
2. Add these files to the **app** target: `Shared/SharedStore.swift`, `Shared/BridgeMessage.swift`,
   `Shared/ScanGeometry.swift`, `App/KeyboardBridge.swift`, `App/DocumentScannerBridge.swift`,
   `App/WebViewController.swift`. The scanner uses VisionKit (no extra package needed).
3. In the scene delegate (`scene(_:willConnectTo:options:)`) set
   `window?.rootViewController = WebViewController()`.
4. Add `NSCameraUsageDescription` to the app's Info.plist ("Used to photograph paper documents").
5. Edit `AppConfig.startURL` (`App/WebViewController.swift`) to your server, for example
   `https://<LAN-IP>:3000/phone.html`, and run the server with `PUBLIC_URL=https://<LAN-IP>:3000`.
6. Add a **Custom Keyboard Extension** target and follow `Keyboard/Info.plist.notes.md` (files, App Group,
   plist keys).
7. Replace `com.example` in `SharedConfig.appGroupID` with your bundle prefix, and enable the same App
   Group on both targets.
8. The server uses a self-signed certificate: install and trust it on the iPhone (Settings > General >
   About > Certificate Trust Settings), otherwise the web view will refuse to load the page.

## Native document scanner

The web app shows a "Scan with iPhone scanner" button only inside this shell. It opens Apple's
document scanner (`VNDocumentCameraViewController`: automatic capture, edge detection, perspective
correction, multi-page) through the `documentScanner` message handler and gets the pages back as JPEGs
(max 2000 px, 20 pages). The pages then go through the same background extraction as the web scanner.
Cancelling in the scanner leaves the web page unchanged. Check on a device: the scanner opens, a
multi-page scan returns, and cancel returns to the web page.

## Tests

Pure-logic tests (store, message parsing, grouping) need no app project:

```bash
cd ios && swift test          # any machine with a Swift toolchain
```

Or add `Tests/*.swift` to a unit-test target in Xcode and press Cmd-U. Unit tests do not cover the web
view, the bridge inside a real `WKWebView`, or the keyboard UI: check those on a device (see
`Keyboard/Info.plist.notes.md`).
