#if LABEL_CHECK
import Capacitor
import Foundation
import UIKit

/// A measure for the label check's own build, in no other: one still taken from the app's own live camera view, as
/// every scan's photo is (TextCapture's `shoot`), to see how large and sharp a photo taken inside the app is beside
/// one from the phone's own camera screen (B-3803). The photo is kept as `<id>.jpg` in a folder the phone has
/// confirmed is out of its backups (DisplayTry.guarded), for the Mac to fetch. Nothing is sent, and it never logs.
@objc(LivePhoto)
class LivePhoto: CAPPlugin, CAPBridgedPlugin {
    let identifier = "LivePhoto"
    let jsName = "LivePhoto"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "take", returnType: CAPPluginReturnPromise)
    ]

    /// Takes the still and keeps it under the page's `id` in its `folder`. Answers `ok` with the photo's `width`
    /// and `height` in pixels and its `bytes`, or `failed`: `name`, `noPhoto` (no live view running, or a camera
    /// that gave none), `backup` or `write`.
    @objc func take(_ call: CAPPluginCall) {
        let name = call.getString("folder") ?? ""
        let id = call.getString("id") ?? ""
        Task { @MainActor in
            guard id.range(of: "^live-[0-9]{1,15}$", options: .regularExpression) != nil else {
                return call.resolve(["failed": "name"])
            }
            guard let capture = self.bridge?.plugin(withName: "TextCapture") as? TextCapture,
                let photo = await capture.shoot().photo, let pixels = photo.cgImage,
                let data = photo.jpegData(compressionQuality: 0.9)
            else { return call.resolve(["failed": "noPhoto"]) }
            guard let folder = DisplayTry.guarded(name) else { return call.resolve(["failed": "backup"]) }
            do {
                try data.write(
                    to: folder.appendingPathComponent("\(id).jpg"),
                    options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
                call.resolve(["ok": true, "width": pixels.width, "height": pixels.height, "bytes": data.count])
            } catch {
                call.resolve(["failed": "write"])
            }
        }
    }
}
#endif
