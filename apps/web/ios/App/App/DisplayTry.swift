#if LABEL_CHECK
import Capacitor
import ImageIO
import UIKit
import VisionKit

/// A measure for the label check's own build, in no other: takes ONE still from the camera that is already
/// scanning and reads the part the page framed, several ways (DisplayArms.swift), for the page to show and the
/// person to judge (routes/dev/scan-check/displayTryScreen.tsx). The still lives in memory for that reading and is
/// never written. It never logs, and a failure answers its kind only.
@objc(DisplayTry)
class DisplayTry: CAPPlugin, CAPBridgedPlugin {
    let identifier = "DisplayTry"
    let jsName = "DisplayTry"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "snap", returnType: CAPPluginReturnPromise)
    ]

    /// `box`: the frame the person put the screen in, in the page's points. Answers `arms`, or `failed`.
    @objc func snap(_ call: CAPPluginCall) {
        let asked = call.getObject("box") ?? [:]
        func side(_ name: String) -> CGFloat { CGFloat((asked[name] as? NSNumber)?.doubleValue ?? 0) }
        let box = CGRect(x: side("x"), y: side("y"), width: side("width"), height: side("height"))
        Task { @MainActor in
            guard #available(iOS 17, *) else { return call.resolve(["failed": "unsupported"]) }
            guard let host = self.bridge?.viewController?.parent as? CaptureHostController,
                let scanner = host.scanner, let page = host.web.webView
            else { return call.resolve(["failed": "noCamera"]) }
            let framed = scanner.view.convert(box, from: page)
            let view = scanner.view.bounds.size
            guard let photo = try? await scanner.capturePhoto(), let image = photo.cgImage else {
                return call.resolve(["failed": "photo"])
            }
            let way = Self.way(of: photo.imageOrientation)
            DispatchQueue.global(qos: .userInitiated).async {
                call.resolve(DisplayArms.read(image, way, box: framed, view: view))
            }
        }
    }

    private static func way(of orientation: UIImage.Orientation) -> CGImagePropertyOrientation {
        switch orientation {
        case .up: return .up
        case .down: return .down
        case .left: return .left
        case .right: return .right
        case .upMirrored: return .upMirrored
        case .downMirrored: return .downMirrored
        case .leftMirrored: return .leftMirrored
        case .rightMirrored: return .rightMirrored
        @unknown default: return .up
        }
    }
}
#endif
