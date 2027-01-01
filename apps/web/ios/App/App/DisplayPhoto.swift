import Capacitor
import CoreGraphics
import Foundation
import ImageIO
#if IMAGE_MODEL
import FoundationModels
#endif

/// Reads a photo of a health device's screen with the phone's own model, for one job: the page holds one picture
/// here, asks it one of two fixed questions (which kind of device; list the numbers), and lets it go. The picture
/// lives in memory only, from `hold` to `drop`. Nothing is written, nothing is sent, and it never logs.
/// `SystemLanguageModel.default` is the model on the device, and no other is ever named here.
///
/// The asking code compiles only against the iOS 27 kit (IMAGE_MODEL, set by scripts/build/native.mjs from
/// Xcode's version) and runs only on iOS 27 with the model there. Anywhere else `available` says no, and why.
@objc(DisplayPhoto)
class DisplayPhoto: CAPPlugin, CAPBridgedPlugin {
    let identifier = "DisplayPhoto"
    let jsName = "DisplayPhoto"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hold", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "drop", returnType: CAPPluginReturnPromise)
    ]

    /// The one picture held, in memory.
    @MainActor private var held: CGImage?

    /// Whether the model is here: `model`, and with a no its `why`: `system` (an iOS before 27), `build` (an app
    /// built without the iOS 27 kit), `phone` (a phone that can't run the model), `off` (Apple Intelligence
    /// switched off) or `notReady` (the model still being fetched).
    @objc func available(_ call: CAPPluginCall) {
        guard #available(iOS 27, *) else { return call.resolve(["model": false, "why": "system"]) }
        #if IMAGE_MODEL
        Task { @MainActor in call.resolve(Eyes.here) }
        #else
        call.resolve(["model": false, "why": "build"])
        #endif
    }

    /// Holds the page's `picture` (a JPEG, base64, already upright), in place of any held before.
    @objc func hold(_ call: CAPPluginCall) {
        guard let sent = call.getString("picture"), let data = Data(base64Encoded: sent),
            let source = CGImageSourceCreateWithData(data as CFData, nil),
            let picture = CGImageSourceCreateImageAtIndex(source, 0, nil)
        else { return call.resolve(["failed": "photo"]) }
        Task { @MainActor in
            self.held = picture
            call.resolve(["ok": true])
        }
    }

    /// Asks the model about the held picture: `what` is `kind` (which device) or `list` (its numbers). Answers
    /// `text`, or `failed`: `none` (nothing is held), `unavailable`, `timeout` or `failed`.
    @objc func ask(_ call: CAPPluginCall) {
        let what = call.getString("what") ?? ""
        Task { @MainActor in
            guard let picture = self.held else { return call.resolve(["failed": "none"]) }
            #if IMAGE_MODEL && LABEL_CHECK
            // The label check's try of questions that tell more (B-3472): never asked by the app itself.
            if #available(iOS 27, *), what == "kindHint" || what == "listHint" {
                let told = what == "kindHint" ? Eyes.whichKindHinted : Eyes.listHinted(call.getString("kind") ?? "")
                let role = what == "kindHint" ? Eyes.looker : Eyes.reader
                return call.resolve(await Eyes.ask(picture, told, as: role))
            }
            #endif
            #if IMAGE_MODEL
            if #available(iOS 27, *) {
                switch what {
                case "kind": call.resolve(await Eyes.ask(picture, Eyes.whichKind, as: Eyes.looker))
                case "list": call.resolve(await Eyes.ask(picture, Eyes.plainList, as: Eyes.reader))
                default: call.resolve(["failed": "failed"])
                }
                return
            }
            #endif
            _ = (picture, what)
            call.resolve(["failed": "unavailable"])
        }
    }

    /// Lets the held picture go.
    @objc func drop(_ call: CAPPluginCall) {
        Task { @MainActor in
            self.held = nil
            call.resolve()
        }
    }
}

#if IMAGE_MODEL
@available(iOS 27, *)
@MainActor
private enum Eyes {
    /// One answer's time limit: a picture takes the model far longer than a line of text.
    private static let limit: Duration = .seconds(90)

    static var isAvailable: Bool {
        if case .available = SystemLanguageModel.default.availability { return true }
        return false
    }

    /// What `available` answers.
    static var here: [String: Any] {
        switch SystemLanguageModel.default.availability {
        case .available: return ["model": true]
        case .unavailable(.appleIntelligenceNotEnabled): return ["model": false, "why": "off"]
        case .unavailable(.modelNotReady): return ["model": false, "why": "notReady"]
        default: return ["model": false, "why": "phone"]
        }
    }

    static let reader = "You read the digits on the screen of a home health device from a photo of it."
    static let looker = "You answer a question about a photo, briefly, from what the photo shows."
    /// No name is asked and no kind of device told: only what stands on the screen, a number a line.
    static let plainList =
        "List every number on the display in this photo, top to bottom, left to right. Write one number per "
        + "line, each exactly as its digits show it, with its decimal point where one shows, and nothing else. "
        + "If you cannot read a number, write a question mark on its line; never guess."
    static let whichKind =
        "Which kind of device is in this photo? Answer with exactly one of these and nothing else: "
        + "cuff, oximeter, thermometer, scale, glucose meter, bedside monitor, other, can't tell. "
        + "(cuff means a blood pressure monitor; oximeter a fingertip pulse oximeter.)"

    #if LABEL_CHECK
    /// The kind's question with a few words on each kind: what it looks like and what its screen shows.
    static let whichKindHinted =
        "Which kind of device is in this photo? Answer with exactly one of these and nothing else: "
        + "cuff, oximeter, thermometer, scale, glucose meter, bedside monitor, other, can't tell. "
        + "A cuff is a blood pressure monitor: its screen shows SYS, DIA and a pulse. "
        + "An oximeter clips on a fingertip: it shows %SpO2 and a pulse. "
        + "A thermometer shows one number, in °F or °C. "
        + "A scale shows a weight, in lb or kg. "
        + "A glucose meter takes a test strip: it shows mg/dL or mmol/L."

    /// The list's question told the kind: how many numbers and what stands by them. Never an example number.
    static func listHinted(_ kind: String) -> String {
        let told: String
        switch kind {
        case "cuff":
            told =
                "This is a blood pressure monitor. Its reading is three numbers: the upper pressure (SYS), the "
                + "lower pressure (DIA) and the pulse. After each of those three write a space and SYS, DIA or PUL."
        case "oximeter":
            told =
                "This is a fingertip pulse oximeter. Its reading is two numbers: the oxygen level in percent and "
                + "the pulse. Say which is which: after each write a space and SpO2 or PUL."
        case "thermometer":
            told =
                "This is a thermometer. Its reading is one temperature: three digits, or four from one hundred up, "
                + "with a decimal point before the last digit. After it write a space and F or C if the screen "
                + "shows the unit."
        case "scale":
            told =
                "This is a scale. Its reading is one weight, with a decimal point where the screen shows one. "
                + "After it write a space and lb or kg if the screen shows the unit."
        case "glucose":
            told =
                "This is a glucose meter. Its reading is one number, in mg/dL or in mmol/L; in mmol/L it has a "
                + "decimal point."
        default: told = ""
        }
        return told.isEmpty ? plainList : "\(told) \(plainList)"
    }
    #endif

    /// One ask, in a session of its own: the answer's `text`, cut to 600 characters, or `failed`.
    static func ask(_ picture: CGImage, _ question: String, as role: String) async -> [String: Any] {
        guard isAvailable else { return ["failed": "unavailable"] }
        let asking = Task { () throws -> String in
            let session = LanguageModelSession(
                model: SystemLanguageModel.default,
                instructions: role)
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
            return ["text": String(try await asking.value.prefix(600))]
        } catch is CancellationError {
            return ["failed": "timeout"]
        } catch {
            return ["failed": "failed"]
        }
    }
}
#endif
