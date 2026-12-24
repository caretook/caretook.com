#if LABEL_CHECK && IMAGE_MODEL
import Capacitor
import CoreGraphics
import Foundation
import FoundationModels
import ImageIO
import UIKit

/// A first look for the label check's own build, in no other, and only where it is built against the iOS 27 kit
/// (IMAGE_MODEL: this Mac's Xcode has no image call, so GitHub builds it; ops/native-apps.md): hands a display
/// photo the person kept (DisplayTry.swift), as it was cut, to the phone's own model with a plain ask for the
/// numbers it shows, and gives the page the model's answer as it came, to show beside the photo. Does it read
/// anything at all? `SystemLanguageModel.default` is the model on the device, and no other is ever named here.
/// It writes nothing and never logs; a failure says its kind only.
@objc(DisplayModel)
class DisplayModel: CAPPlugin, CAPBridgedPlugin {
    let identifier = "DisplayModel"
    let jsName = "DisplayModel"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "kept", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise)
    ]

    /// The folder's photos, by the page's name for it (displayTryNames.ts).
    private static func folder(_ call: CAPPluginCall) -> URL? {
        guard let name = call.getString("folder"),
            name.range(of: "^[a-z-]+(/[a-z-]+)*$", options: .regularExpression) != nil,
            let support = try? FileManager.default.url(
                for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: false)
        else { return nil }
        return support.appendingPathComponent(name, isDirectory: true)
    }

    private static func isId(_ id: String) -> Bool {
        id.range(of: "^[0-9a-f-]{36}$", options: .regularExpression) != nil
    }

    /// The kept photos: each `id`, its `device` from its note, and a small `picture` of it to show (a data URL).
    /// Also whether the model is there (`model`) and the phone's `system`.
    @objc func kept(_ call: CAPPluginCall) {
        let system = ProcessInfo.processInfo.operatingSystemVersion
        let version = "\(system.majorVersion).\(system.minorVersion).\(system.patchVersion)"
        guard let folder = Self.folder(call) else { return call.resolve(["failed": "folder"]) }
        DispatchQueue.global(qos: .userInitiated).async {
            let names = ((try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []).sorted()
            var photos: [[String: Any]] = []
            for name in names where name.hasSuffix(".json") {
                let id = String(name.dropLast(5))
                guard Self.isId(id),
                    let said = try? Data(contentsOf: folder.appendingPathComponent(name)),
                    let note = try? JSONSerialization.jsonObject(with: said) as? [String: Any],
                    let whole = UIImage(contentsOfFile: folder.appendingPathComponent("\(id).jpg").path)
                else { continue }
                let side: CGFloat = 320
                let small = UIGraphicsImageRenderer(size: CGSize(width: side, height: side * whole.size.height / max(1, whole.size.width)))
                    .jpegData(withCompressionQuality: 0.7) { _ in
                        whole.draw(in: CGRect(x: 0, y: 0, width: side, height: side * whole.size.height / max(1, whole.size.width)))
                    }
                photos.append([
                    "id": id, "device": note["device"] as? String ?? "",
                    "picture": "data:image/jpeg;base64,\(small.base64EncodedString())"
                ])
            }
            var model = false
            if #available(iOS 27, *) { model = Eyes.isAvailable }
            call.resolve(["photos": photos, "model": model, "system": version])
        }
    }

    /// Asks the model about the kept photo `id`. Answers `text` (the model's answer as it came) and `seconds`, or
    /// `failed` with the kind.
    @objc func ask(_ call: CAPPluginCall) {
        guard let folder = Self.folder(call), let id = call.getString("id"), Self.isId(id) else {
            return call.resolve(["failed": "name"])
        }
        guard #available(iOS 27, *) else { return call.resolve(["failed": "unavailable"]) }
        guard let source = CGImageSourceCreateWithURL(folder.appendingPathComponent("\(id).jpg") as CFURL, nil),
            let picture = CGImageSourceCreateImageAtIndex(source, 0, nil)
        else { return call.resolve(["failed": "photo"]) }
        Task { @MainActor in call.resolve(await Eyes.ask(picture)) }
    }
}

@available(iOS 27, *)
@MainActor
private enum Eyes {
    /// One answer's time limit: a picture takes the model far longer than a line of text.
    private static let limit: Duration = .seconds(90)

    static var isAvailable: Bool {
        if case .available = SystemLanguageModel.default.availability { return true }
        return false
    }

    static func ask(_ picture: CGImage) async -> [String: Any] {
        guard isAvailable else { return ["failed": "unavailable"] }
        let started = ContinuousClock.now
        let asking = Task { () throws -> String in
            let session = LanguageModelSession(
                model: SystemLanguageModel.default,
                instructions: "You read the digits on the screen of a home health device from a photo of it.")
            let response = try await session.respond {
                "What numbers does this device's screen show? List each number exactly as its digits show it, and say what each is if the screen says so. If you cannot read a number, say so; never guess."
                Attachment(picture)
            }
            return response.content
        }
        let timer = Task {
            try await Task.sleep(for: limit)
            asking.cancel()
        }
        defer { timer.cancel() }
        let seconds: () -> Double = {
            let took = ContinuousClock.now - started
            return Double(took.components.seconds) + Double(took.components.attoseconds) / 1e18
        }
        do {
            return ["text": String(try await asking.value.prefix(600)), "seconds": seconds()]
        } catch {
            return ["failed": kind(of: error), "seconds": seconds()]
        }
    }

    /// What went wrong, as the phone names it, for the screen alone (this first look is to see what happens).
    private static func kind(of error: Error) -> String {
        if error is CancellationError { return "timeout" }
        return String(String(describing: error).prefix(240))
    }
}
#endif
