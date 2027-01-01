#if LABEL_CHECK
import Capacitor
import CoreGraphics
import Foundation
import ImageIO
#if IMAGE_MODEL
import FoundationModels
#endif

/// A measure for the label check's own build, in no other: the phone's own model is shown one photo of a printed
/// sheet filled in by hand, whole or one strip of it, and asked the page's `question` about it (B-3813, a test
/// only). The photo comes from the page and lives in memory for the one ask. Nothing is written, nothing is sent,
/// and it never logs. `SystemLanguageModel.default` is the model on the device, and no other is ever named here.
/// The asking code compiles only against the iOS 27 kit (IMAGE_MODEL); anywhere else `ask` says `unavailable`.
@objc(SheetRead)
class SheetRead: CAPPlugin, CAPBridgedPlugin {
    let identifier = "SheetRead"
    let jsName = "SheetRead"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise)
    ]

    /// The picture upright (its orientation flag applied), its longer side 4032 at most.
    private static func upright(_ data: Data) -> CGImage? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 4032
        ]
        return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
    }

    /// Asks the model the page's `question` about its `picture` (a JPEG or PNG, base64), turned upright, or about
    /// the strip of it from `top` to `bottom` (parts of its height, 0 to 1). Answers `text` with the `width` and
    /// `height` in pixels of what the model was shown, or `failed`: `photo`, `unavailable`, `timeout` (given up
    /// after 30 seconds), `failed`.
    @objc func ask(_ call: CAPPluginCall) {
        let top = call.getDouble("top") ?? 0
        let bottom = call.getDouble("bottom") ?? 1
        guard let sent = call.getString("picture"), let data = Data(base64Encoded: sent),
            let question = call.getString("question"), let whole = Self.upright(data),
            top >= 0, bottom <= 1, bottom > top
        else { return call.resolve(["failed": "photo"]) }
        let height = Double(whole.height)
        let band = CGRect(
            x: 0, y: (height * top).rounded(), width: Double(whole.width),
            height: (height * (bottom - top)).rounded())
        guard let picture = whole.cropping(to: band) else { return call.resolve(["failed": "photo"]) }
        #if IMAGE_MODEL
        if #available(iOS 27, *) {
            Task { @MainActor in
                var answer = await SheetEyes.ask(picture, question)
                answer["width"] = picture.width
                answer["height"] = picture.height
                call.resolve(answer)
            }
            return
        }
        #endif
        _ = (picture, question)
        call.resolve(["failed": "unavailable"])
    }
}

#if IMAGE_MODEL
@available(iOS 27, *)
@MainActor
private enum SheetEyes {
    /// One answer's time limit: the slowest good answer of the first sheets took 5 seconds, and one that runs
    /// on has lost its way.
    private static let limit: Duration = .seconds(30)

    static let reader =
        "You read a photo of a printed sheet that someone filled in by hand, and write down what is written "
        + "and marked on it, exactly, never guessing."

    /// One ask, in a session of its own: the answer's `text`, cut to 6000 characters, or `failed`.
    static func ask(_ picture: CGImage, _ question: String) async -> [String: Any] {
        guard case .available = SystemLanguageModel.default.availability else {
            return ["failed": "unavailable"]
        }
        let asking = Task { () throws -> String in
            let session = LanguageModelSession(
                model: SystemLanguageModel.default,
                instructions: reader)
            let response = try await session.respond {
                question
                Attachment(picture)
            }
            return response.content
        }
        let timer = Task {
            try await Task.sleep(for: limit)
            asking.cancel()
        }
        defer { timer.cancel() }
        do {
            return ["text": String(try await asking.value.prefix(6000))]
        } catch is CancellationError {
            return ["failed": "timeout"]
        } catch {
            return ["failed": "failed"]
        }
    }
}
#endif
#endif
