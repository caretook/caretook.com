import SwiftUI
import Capacitor

struct CapacitorView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> CaptureHostController {
        CaptureHostController()
    }

    func updateUIViewController(_ vc: CaptureHostController, context: Context) {}
}

/// The app's WebView, with the edge swipes that go back and forward through
/// its history, as a native app's back gesture does, and the app's own plugins.
class CaretookViewController: CAPBridgeViewController {
    let textCapture = TextCapture()

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(PasskeySession())
        bridge?.registerPluginInstance(textCapture)
        bridge?.registerPluginInstance(Dictation())
        bridge?.registerPluginInstance(DisplayPhoto())
        bridge?.registerPluginInstance(PagePrinter())
        bridge?.registerPluginInstance(AgeSignal())
        #if LABEL_CHECK
        bridge?.registerPluginInstance(ModelPicker())
        #endif
        #if LABEL_CHECK
        bridge?.registerPluginInstance(DisplayTry())
        #endif
        #if LABEL_CHECK
        bridge?.registerPluginInstance(DisplaySets())
        #endif
        #if LABEL_CHECK
        bridge?.registerPluginInstance(SheetRead())
        #endif
        #if LABEL_CHECK
        bridge?.registerPluginInstance(LivePhoto())
        #endif
        #if LABEL_CHECK
        bridge?.registerPluginInstance(DocumentRead())
        #endif
        #if LABEL_CHECK
        bridge?.registerPluginInstance(PaperSummary())
        #endif
        #if LABEL_CHECK
        bridge?.registerPluginInstance(SheetScan())
        #endif
        webView?.allowsBackForwardNavigationGestures = true
    }
}
