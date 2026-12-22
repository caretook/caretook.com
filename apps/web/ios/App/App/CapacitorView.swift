import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        CaretookViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// The app's WebView, with the edge swipes that go back and forward through
/// its history, as a native app's back gesture does, and the app's own plugin.
class CaretookViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(PasskeySession())
        webView?.allowsBackForwardNavigationGestures = true
    }
}
